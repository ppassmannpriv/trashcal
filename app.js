import { calendar } from './data/kalender.js';

const STORAGE_KEY = 'abfuhrkalender-blankenheim';
const TYPES = ['rest', 'bio', 'gelb', 'papier', 'gruengut', 'sondermuell'];
const BIN_TYPES = new Set(['rest', 'bio', 'gelb', 'papier']);
const LABELS = {
  rest: 'Restmüll',
  bio: 'Biotonne',
  gelb: 'Gelbe Tonne/Sack',
  papier: 'Altpapier',
  gruengut: 'Grüngut',
  sondermuell: 'Sondermüll',
};
const CHIP_LABELS = {
  rest: 'Restmüll',
  bio: 'Bio',
  gelb: 'Gelb',
  papier: 'Papier',
  gruengut: 'Grüngut',
  sondermuell: 'Sondermüll',
};
const DAY_MS = 86_400_000;

const dateFormat = (options) => new Intl.DateTimeFormat('de-DE', { timeZone: 'UTC', ...options });
const fmtLong = dateFormat({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const fmtLongNoYear = dateFormat({ weekday: 'long', day: 'numeric', month: 'long' });
const fmtShort = dateFormat({ weekday: 'short', day: 'numeric', month: 'short' });
const fmtWeekday = dateFormat({ weekday: 'short' });
const fmtMonth = dateFormat({ month: 'long', year: 'numeric' });

const $ = (selector) => document.querySelector(selector);
const toDate = (iso) => new Date(`${iso}T00:00:00Z`);
const toIso = (date) => date.toISOString().slice(0, 10);
const daysBetween = (from, to) => Math.round((toDate(to) - toDate(from)) / DAY_MS);
const capitalize = (text) => text[0].toUpperCase() + text.slice(1);

function mondayOf(iso) {
  const date = toDate(iso);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return toIso(date);
}

const weekdayHolidaysByWeek = new Map();
for (const holiday of calendar.holidays) {
  const weekday = toDate(holiday.date).getUTCDay();
  if (weekday === 0 || weekday === 6) continue;
  const week = mondayOf(holiday.date);
  weekdayHolidaysByWeek.set(week, [...(weekdayHolidaysByWeek.get(week) ?? []), holiday.name]);
}

let storageAvailable = true;
const state = loadState();

function loadState() {
  const defaults = { village: '', rest: null, papier: null, types: [...TYPES], showPast: false };
  let stored = {};
  try {
    stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
  } catch {
    storageAvailable = false;
  }
  const loaded = { ...defaults, ...stored, showPast: false };
  if (!calendar.villages.some((village) => village.name === loaded.village)) loaded.village = '';
  if (![1, 2].includes(loaded.rest)) loaded.rest = null;
  if (!calendar.villages.some((village) => village.papier === loaded.papier)) loaded.papier = null;
  loaded.types = Array.isArray(loaded.types) ? TYPES.filter((type) => loaded.types.includes(type)) : [...TYPES];
  return loaded;
}

function saveState() {
  const { village, rest, papier, types } = state;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ village, rest, papier, types }));
  } catch {
    storageAvailable = false;
  }
}

function today() {
  const override = new URLSearchParams(location.search).get('datum');
  if (override && /^\d{4}-\d{2}-\d{2}$/.test(override)) return override;
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part, index) => String(part).padStart(index === 0 ? 4 : 2, '0'))
    .join('-');
}

function relativeDay(days) {
  if (days === 0) return 'heute';
  if (days === 1) return 'morgen';
  if (days === 2) return 'übermorgen';
  if (days === -1) return 'gestern';
  return days > 0 ? `in ${days} Tagen` : `vor ${-days} Tagen`;
}

const hasPlace = () => state.village !== '' || state.rest !== null || state.papier !== null;
const topicOf = (entry) => (entry.type === 'hinweis' ? entry.topic : entry.type);
const villageNames = (key, value) =>
  calendar.villages.filter((village) => village[key] === value).map((village) => village.name).join(', ');

function isRelevant(entry) {
  if (entry.type === 'rest') return entry.district === state.rest;
  if (entry.type === 'papier') return entry.districts.includes(state.papier);
  return true;
}

function detailOf(entry) {
  switch (entry.type) {
    case 'papier':
      return state.papier === calendar.blueBin ? 'Blaue Tonne' : `Papiersammlung Bezirk ${state.papier}`;
    case 'gruengut':
      return 'nur nach Anmeldung';
    case 'sondermuell':
      return entry.mobile
        ? 'Schadstoffmobil, Haltestellen unter „Gut zu wissen“'
        : `${calendar.hazardousWaste.stationary.shortPlace}, ${calendar.hazardousWaste.stationary.time}`;
    default:
      return '';
  }
}

function shiftNote(entry) {
  if (!entry.shifted) return '';
  const holidays = weekdayHolidaysByWeek.get(mondayOf(entry.date));
  return holidays ? `verschoben wegen ${holidays.join(' und ')}` : 'verschoben';
}

function itemHtml(entry) {
  if (entry.type === 'hinweis') {
    return `<li class="item item--note" data-type="${entry.topic}"><span class="dot" aria-hidden="true"></span><span class="item-text"><span class="item-label">${entry.text}</span></span></li>`;
  }
  const meta = [detailOf(entry), shiftNote(entry)].filter(Boolean).join(' · ');
  return `<li class="item" data-type="${entry.type}"><span class="dot" aria-hidden="true"></span><span class="item-text"><span class="item-label">${LABELS[entry.type]}</span>${meta ? `<span class="item-meta">${meta}</span>` : ''}</span></li>`;
}

function renderSelectOptions() {
  $('#village').insertAdjacentHTML(
    'beforeend',
    calendar.villages.map((village) => `<option value="${village.name}">${village.name}</option>`).join(''),
  );
  $('#rest-district').innerHTML =
    '<option value="">nicht gewählt</option>' +
    [1, 2].map((district) => `<option value="${district}">Bezirk ${district} – ${villageNames('rest', district)}</option>`).join('');
  const letters = [...new Set(calendar.villages.map((village) => village.papier))].sort();
  $('#papier-district').innerHTML =
    '<option value="">nicht gewählt</option>' +
    letters
      .map((letter) => `<option value="${letter}">Bezirk ${letter}${letter === calendar.blueBin ? ' (Blaue Tonne)' : ''} – ${villageNames('papier', letter)}</option>`)
      .join('');
}

function renderFilters() {
  $('#filters').innerHTML = TYPES.map(
    (type) =>
      `<button type="button" class="chip" data-type="${type}" aria-pressed="false"><span class="dot" aria-hidden="true"></span>${CHIP_LABELS[type]}</button>`,
  ).join('');
}

function renderInfo() {
  const { stationary, mobileStops } = calendar.hazardousWaste;
  const stationaryDates = calendar.pickups.filter((entry) => entry.type === 'sondermuell' && !entry.mobile);
  const mobileDates = calendar.pickups.filter((entry) => entry.type === 'sondermuell' && entry.mobile);
  const longDates = (entries) => entries.map((entry) => fmtLong.format(toDate(entry.date))).join(' und ');
  $('#info-sondermuell').innerHTML = [
    stationary && stationaryDates.length > 0
      ? `<p>Annahme auf dem ${stationary.place}, jeweils ${stationary.time}:</p>
    <ul class="plain">${stationaryDates.map((entry) => `<li>${fmtLong.format(toDate(entry.date))}</li>`).join('')}</ul>`
      : '',
    mobileDates.length > 0
      ? `<p>Schadstoffmobil am ${longDates(mobileDates)}:</p>
    <table class="stops">
      <thead><tr><th scope="col">Uhrzeit</th><th scope="col">Haltestelle</th></tr></thead>
      <tbody>${mobileStops.map((stop) => `<tr><td>${stop.time}</td><td>${stop.place}</td></tr>`).join('')}</tbody>
    </table>`
      : '',
  ].join('');

  const gruengut = calendar.pickups.filter((entry) => entry.type === 'gruengut');
  const station = calendar.pickups.filter((entry) => entry.type === 'hinweis' && entry.topic === 'gruengut');
  const times = ['', 'einmal', 'zweimal', 'dreimal', 'viermal'][gruengut.length] ?? `${gruengut.length}-mal`;
  $('#info-gruengut').innerHTML = `
    <p>Die mobile Grüngutabfuhr kommt ${times} im Jahr: ${gruengut.map((entry) => fmtLongNoYear.format(toDate(entry.date))).join(' und ')}.
      Abgeholt wird nur nach Anmeldung bei Schönmackers; die Anmeldung muss mindestens 5 Werktage vor dem Termin vorliegen.
      Anmelden können Sie sich online über den QR-Code von Schönmackers oder die BlankenheimAPP.</p>
    <p>Rasenschnitt getrennt vom Heckenschnitt bereitstellen. Ast- und Strauchwerk mit Kordel bündeln, Astdurchmesser höchstens 10 cm. Bitte keine Plastiksäcke.</p>
    <p>${station.map((entry) => `${entry.text}: ${fmtLongNoYear.format(toDate(entry.date))}`).join('<br>')}</p>`;

  const telHref = (phone) => `tel:+49${phone.replace(/\D/g, '').slice(1)}`;
  $('#info-kontakt').innerHTML = `<dl class="contacts">${calendar.contacts
    .map(
      (contact) =>
        `<div><dt>${contact.label}</dt><dd><a href="${telHref(contact.phone)}">${contact.phone}</a>${contact.note ? `<span class="contact-note">${contact.note}</span>` : ''}</dd></div>`,
    )
    .join('')}</dl>`;

  $('#footer').innerHTML = `<p>Quelle: <a href="${calendar.source.url}">${calendar.source.title} (PDF)</a>. Alle Angaben ohne Gewähr; maßgeblich ist der Abfuhrkalender der Gemeinde Blankenheim.</p>`;
}

function renderPlace() {
  $('#village').value = state.village;
  $('#rest-district').value = state.rest ?? '';
  $('#papier-district').value = state.papier ?? '';

  const rest = state.rest ? `Restmüll Bezirk ${state.rest}` : 'Restmüll-Bezirk fehlt';
  const papier = state.papier ? `Altpapier Bezirk ${state.papier}` : 'Altpapier-Bezirk fehlt';
  $('#district-summary').textContent = `${rest} · ${papier}`;
  $('#district-summary').hidden = !hasPlace();
  $('#district-action').textContent = hasPlace() ? 'ändern' : 'Bezirke direkt wählen';

  const missing = [state.rest === null && 'Restmüll-Bezirk', state.papier === null && 'Altpapier-Bezirk'].filter(Boolean);
  const missingForVillage = state.village !== '' && missing.length > 0;
  $('#district-note').hidden = !missingForVillage;
  if (missingForVillage) {
    const hotline = calendar.contacts.find((contact) => contact.label.startsWith('Abfall-Telefon'))?.phone;
    $('#district-note').textContent =
      `Für ${state.village} nennt der Abfuhrkalender keinen ${missing.join(' und keinen ')}. ` +
      `Bitte wählen Sie ${missing.length > 1 ? 'sie' : 'ihn'} oben aus${hotline ? `; im Zweifel hilft das Abfall-Telefon (${hotline})` : ''}.`;
  }
  $('#storage-note').hidden = storageAvailable;
}

function renderNext(day) {
  const heading = '<h2 class="next-heading"><span class="next-label">Nächste Abholung</span>';
  if (!hasPlace()) {
    $('#next').innerHTML = `${heading}</h2><p class="next-empty">Wählen Sie oben Ihren Ort, dann steht hier Ihr nächster Abfuhrtermin.</p>`;
    return;
  }
  const upcoming = calendar.pickups.filter((entry) => BIN_TYPES.has(entry.type) && isRelevant(entry) && entry.date >= day);
  if (upcoming.length === 0) {
    $('#next').innerHTML = `${heading}</h2><p class="next-empty">Alle Abfuhrtermine ${calendar.year} liegen zurück.</p>`;
    return;
  }
  const { date } = upcoming[0];
  const days = daysBetween(day, date);
  $('#next').innerHTML = `
    ${heading}<span class="next-rel">${capitalize(relativeDay(days))}</span></h2>
    <p class="next-date">${fmtLong.format(toDate(date))}</p>
    <ul class="next-items">${upcoming.filter((entry) => entry.date === date).map(itemHtml).join('')}</ul>
    ${days <= 1 ? '<p class="next-hint">Bis 6:00 Uhr am Abfuhrtag gut sichtbar an den Straßenrand stellen.</p>' : ''}`;
}

function renderTypes(day) {
  $('#type-list').innerHTML = TYPES.map((type) => {
    const missingDistrict = (type === 'rest' && state.rest === null) || (type === 'papier' && state.papier === null);
    const next = missingDistrict ? null : calendar.pickups.find((entry) => entry.type === type && isRelevant(entry) && entry.date >= day);
    let when;
    if (missingDistrict) {
      when = `<span class="when-missing">${hasPlace() ? 'Bezirk wählen' : 'Ort wählen'}</span>`;
    } else if (next) {
      when = `<span class="when-date">${fmtShort.format(toDate(next.date))}</span><span class="when-rel">${relativeDay(daysBetween(day, next.date))}</span>`;
    } else {
      when = '<span class="when-missing">keine Termine mehr</span>';
    }
    const sub = next ? [detailOf(next), shiftNote(next)].filter(Boolean).join(' · ') : '';
    return `<li class="type-row" data-type="${type}"><span class="dot" aria-hidden="true"></span><span class="type-name">${LABELS[type]}${sub ? `<span class="type-sub">${sub}</span>` : ''}</span><span class="when">${when}</span></li>`;
  }).join('');
}

function dayHtml(date, entries, day, nextDate) {
  const classes = ['day', date === nextDate && 'is-next', date < day && 'is-past'].filter(Boolean).join(' ');
  const flag = date === nextDate ? `<p class="day-flag">Nächster Termin, ${relativeDay(daysBetween(day, date))}</p>` : '';
  return `<li class="${classes}">
    <time class="day-date" datetime="${date}"><span class="day-wd">${fmtWeekday.format(toDate(date)).replace('.', '')}</span><span class="day-num">${toDate(date).getUTCDate()}</span></time>
    <div class="day-body"><ul class="day-items">${entries.map(itemHtml).join('')}</ul>${flag}</div>
  </li>`;
}

function renderAgenda(day) {
  for (const chip of document.querySelectorAll('.chip')) {
    chip.setAttribute('aria-pressed', String(state.types.includes(chip.dataset.type)));
  }
  $('#agenda-note').hidden = hasPlace();

  const entries = calendar.pickups.filter((entry) => isRelevant(entry) && state.types.includes(topicOf(entry)));
  const togglePast = $('#toggle-past');
  togglePast.hidden = !entries.some((entry) => entry.date < day);
  togglePast.textContent = state.showPast ? 'Frühere Termine ausblenden' : 'Frühere Termine einblenden';

  const list = $('#agenda-list');
  if (state.types.length === 0) {
    list.innerHTML = '<p class="empty">Keine Abfallart ausgewählt. Tippen Sie oben auf eine Abfallart, um ihre Termine zu sehen.</p>';
    return;
  }
  const shown = state.showPast ? entries : entries.filter((entry) => entry.date >= day);
  if (shown.length === 0) {
    list.innerHTML = `<p class="empty">Keine weiteren Termine in ${calendar.year}.</p>`;
    return;
  }

  const nextDate = shown.find((entry) => entry.date >= day && entry.type !== 'hinweis')?.date;
  const months = new Map();
  for (const entry of shown) {
    const month = entry.date.slice(0, 7);
    const days = months.get(month) ?? new Map();
    days.set(entry.date, [...(days.get(entry.date) ?? []), entry]);
    months.set(month, days);
  }
  list.innerHTML = [...months]
    .map(
      ([month, days]) => `<div class="month">
        <h3 class="month-title">${fmtMonth.format(toDate(`${month}-01`))}</h3>
        <ol class="days">${[...days].map(([date, dayEntries]) => dayHtml(date, dayEntries, day, nextDate)).join('')}</ol>
      </div>`,
    )
    .join('');
}

function render() {
  const day = today();
  renderPlace();
  renderNext(day);
  renderTypes(day);
  renderAgenda(day);
  $('#ics').disabled = !hasPlace() || state.types.length === 0;
}

function update() {
  saveState();
  render();
}

const placeLabel = () =>
  state.village ||
  [state.rest && `Restmüll ${state.rest}`, state.papier && `Altpapier ${state.papier}`].filter(Boolean).join(', ');

const slugify = (text) =>
  text
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const icsText = (text) => text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');

function foldIcsLine(line) {
  const encoder = new TextEncoder();
  const parts = [];
  let current = '';
  let currentBytes = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (currentBytes + bytes > 75) {
      parts.push(current);
      current = ' ';
      currentBytes = 1;
    }
    current += char;
    currentBytes += bytes;
  }
  parts.push(current);
  return parts.join('\r\n');
}

function icsDescription(entry) {
  if (entry.type === 'sondermuell' && entry.mobile) {
    return ['Sondermüll – Schadstoffmobil:', ...calendar.hazardousWaste.mobileStops.map((stop) => `${stop.time} Uhr: ${stop.place}`)].join('\n');
  }
  return [LABELS[entry.type], detailOf(entry), shiftNote(entry)].filter(Boolean).join(' – ');
}

function buildIcs() {
  const byDate = new Map();
  for (const entry of calendar.pickups) {
    if (entry.type === 'hinweis' || !isRelevant(entry) || !state.types.includes(entry.type)) continue;
    byDate.set(entry.date, [...(byDate.get(entry.date) ?? []), entry]);
  }
  const place = placeLabel();
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Abfuhrkalender Blankenheim//DE',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsText(`Abfuhr ${place}`)}`,
  ];
  for (const [date, entries] of byDate) {
    const summary = entries.map((entry) => LABELS[entry.type]).join(', ');
    const putOut = entries.some((entry) => BIN_TYPES.has(entry.type) || entry.type === 'gruengut');
    const description = [...entries.map(icsDescription), putOut ? 'Bis 6:00 Uhr am Straßenrand bereitstellen.' : ''].filter(Boolean).join('\n');
    const end = toDate(date);
    end.setUTCDate(end.getUTCDate() + 1);
    lines.push(
      'BEGIN:VEVENT',
      `UID:${date}-${slugify(place)}@abfuhrkalender-blankenheim`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${date.replaceAll('-', '')}`,
      `DTEND;VALUE=DATE:${toIso(end).replaceAll('-', '')}`,
      `SUMMARY:${icsText(summary)}`,
      `DESCRIPTION:${icsText(description)}`,
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${icsText(`Morgen: ${summary}`)}`,
      'TRIGGER:-PT6H',
      'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}

function downloadIcs() {
  const url = URL.createObjectURL(new Blob([buildIcs()], { type: 'text/calendar;charset=utf-8' }));
  const link = Object.assign(document.createElement('a'), {
    href: url,
    download: `abfuhrkalender-${calendar.year}-${slugify(placeLabel())}.ics`,
  });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

$('#village').addEventListener('change', (event) => {
  const village = calendar.villages.find((candidate) => candidate.name === event.target.value);
  state.village = village?.name ?? '';
  state.rest = village?.rest ?? null;
  state.papier = village?.papier ?? null;
  $('#districts').open = Boolean(village && (village.rest === null || village.papier === null));
  update();
});

$('#rest-district').addEventListener('change', (event) => {
  state.rest = event.target.value ? Number(event.target.value) : null;
  update();
});

$('#papier-district').addEventListener('change', (event) => {
  state.papier = event.target.value || null;
  update();
});

$('#filters').addEventListener('click', (event) => {
  const chip = event.target.closest('.chip');
  if (!chip) return;
  const { type } = chip.dataset;
  state.types = state.types.includes(type)
    ? state.types.filter((candidate) => candidate !== type)
    : TYPES.filter((candidate) => candidate === type || state.types.includes(candidate));
  update();
});

$('#toggle-past').addEventListener('click', () => {
  state.showPast = !state.showPast;
  render();
});

$('#ics').addEventListener('click', downloadIcs);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') render();
});

document.title = `Abfuhrkalender ${calendar.year} – Gemeinde Blankenheim`;
$('#year').textContent = calendar.year;
renderSelectOptions();
renderFilters();
renderInfo();
render();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch((error) => {
    console.warn('Offline-Modus nicht verfügbar:', error);
  });
}
