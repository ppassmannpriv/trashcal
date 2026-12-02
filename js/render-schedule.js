import { calendar } from '../data/kalender.js';
import { TYPES, BIN_TYPES, LABELS, CHIP_LABELS } from './waste-types.js';
import { fmtLong, fmtShort, fmtWeekday, fmtMonth, toDate, daysBetween, today, relativeDay } from './dates.js';
import { $ } from './dom.js';
import { state, hasPlace } from './state.js';
import { topicOf, isRelevant, detailOf, shiftNote } from './schedule.js';
import { renderPlace } from './render-place.js';

function itemHtml(entry) {
  if (entry.type === 'hinweis') {
    return `<li class="item item--note" data-type="${entry.topic}"><span class="dot" aria-hidden="true"></span><span class="item-text"><span class="item-label">${entry.text}</span></span></li>`;
  }
  const meta = [detailOf(entry), shiftNote(entry)].filter(Boolean).join(' · ');
  return `<li class="item" data-type="${entry.type}"><span class="dot" aria-hidden="true"></span><span class="item-text"><span class="item-label">${LABELS[entry.type]}</span>${meta ? `<span class="item-meta">${meta}</span>` : ''}</span></li>`;
}

export function renderFilters() {
  $('#filters').innerHTML = TYPES.map(
    (type) =>
      `<button type="button" class="chip" data-type="${type}" aria-pressed="false"><span class="dot" aria-hidden="true"></span>${CHIP_LABELS[type]}</button>`,
  ).join('');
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
  const rel = relativeDay(days);
  $('#next').innerHTML = `
    ${heading}<span class="next-rel">${rel[0].toUpperCase() + rel.slice(1)}</span></h2>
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

export function render() {
  const day = today();
  renderPlace();
  renderNext(day);
  renderTypes(day);
  renderAgenda(day);
  $('#ics').disabled = !hasPlace() || state.types.length === 0;
}
