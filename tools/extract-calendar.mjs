#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const WEEKDAY = /^(Mo|Di|Mi|Do|Fr|Sa|So)$/;
const TIME_RANGE = /^(\d{1,2})[:.](\d{2})\s*[-–]\s*(\d{1,2})[:.](\d{2})$/;
const MAGAZINE = 'Bürger-Magazin „Meine Gemeinde“';
const TYPE_ORDER = ['rest', 'bio', 'gelb', 'papier', 'gruengut', 'sondermuell', 'hinweis'];
const TYPE_NAMES = {
  rest: 'Restmüll',
  bio: 'Bio',
  gelb: 'Gelb',
  papier: 'Altpapier',
  gruengut: 'Grüngut',
  sondermuell: 'Sondermüll',
  hinweis: 'Hinweise',
};
const HOLIDAYS = new Map([
  ['Neujahr', 'Neujahr'],
  ['Rosenmontag', 'Rosenmontag'],
  ['Karfreitag', 'Karfreitag'],
  ['Ostersonntag', 'Ostersonntag'],
  ['Ostermontag', 'Ostermontag'],
  ['Maifeiertag', 'Maifeiertag'],
  ['Tag der Arbeit', 'Tag der Arbeit'],
  ['Chr. Himmelfahrt', 'Christi Himmelfahrt'],
  ['Christi Himmelfahrt', 'Christi Himmelfahrt'],
  ['Pfingstsonntag', 'Pfingstsonntag'],
  ['Pfingstmontag', 'Pfingstmontag'],
  ['Fronleichnam', 'Fronleichnam'],
  ['Tag d. Dt. Einheit', 'Tag der Deutschen Einheit'],
  ['Tag der Deutschen Einheit', 'Tag der Deutschen Einheit'],
  ['Allerheiligen', 'Allerheiligen'],
  ['Heiligabend', 'Heiligabend'],
  ['1. Weihnachtstag', '1. Weihnachtstag'],
  ['2. Weihnachtstag', '2. Weihnachtstag'],
  ['Silvester', 'Silvester'],
]);
const NOTES = [
  { pattern: /^(Öffnung|Schließung) Grüngutstelle$/, topic: 'gruengut' },
  { pattern: /^(Beginn|Ende) Saisonbio$/, topic: 'bio' },
];

const USAGE = `Aufruf: npm run extract -- <PDF-Datei oder URL> [Optionen]

Liest den Abfuhrkalender aus dem Bürger-Magazin „Meine Gemeinde“ der Gemeinde Blankenheim
und schreibt die Datendatei der App (Standard: data/kalender.js).

Optionen:
  --out <Datei>         Zieldatei (Standard: data/kalender.js)
  --source-url <URL>    Quell-Link für die App (Standard: die übergebene URL)
  --dry-run             Nur auswerten und Zusammenfassung ausgeben, nichts schreiben
  -h, --help            Diese Hilfe`;

class ExtractionError extends Error {}

const isoDate = (year, month, day) => `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
const utcDate = (iso) => new Date(`${iso}T00:00:00Z`);
const nearestIndex = (values, target) =>
  values.reduce((best, value, index) => (Math.abs(value - target) < Math.abs(values[best] - target) ? index : best), 0);
const splitList = (text) =>
  text
    .split(/\s*,\s*|\s+und\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
const normalizePhrase = (text) => text.replace(/Sonder-?\s*müll-?/g, 'Sondermüll').replace(/\s+/g, ' ').trim();
const clock = (hours, minutes) => `${hours.padStart(2, '0')}:${minutes}`;

function isoWeek(iso) {
  const thursday = utcDate(iso);
  thursday.setUTCDate(thursday.getUTCDate() + 3 - ((thursday.getUTCDay() + 6) % 7));
  const yearStart = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  return Math.ceil(((thursday - yearStart) / 86_400_000 + 1) / 7);
}

async function loadPdf(input) {
  if (/^https?:\/\//.test(input)) {
    const response = await fetch(input);
    if (!response.ok) throw new ExtractionError(`Download fehlgeschlagen: HTTP ${response.status} für ${input}`);
    return new Uint8Array(await response.arrayBuffer());
  }
  return new Uint8Array(await readFile(input));
}

function toItems(textContent) {
  return textContent.items
    .filter((item) => item.str.trim())
    .map((item) => {
      const [a, b, , , e, f] = item.transform;
      const size = Math.hypot(a, b);
      const dx = a / size;
      const dy = b / size;
      return {
        text: item.str.trim(),
        x: e * dx + f * dy,
        y: f * dx - e * dy,
        width: item.width,
        size,
        orientation: `${Math.round(dx)},${Math.round(dy)}`,
      };
    });
}

async function readPages(data) {
  const doc = await getDocument({ data, verbosity: 0, isEvalSupported: false }).promise;
  const pages = [];
  for (let number = 1; number <= doc.numPages; number++) {
    const page = await doc.getPage(number);
    const items = toItems(await page.getTextContent());
    pages.push({ number, items, text: items.map((item) => item.text).join(' ') });
  }
  return { pages, pageCount: doc.numPages };
}

function lineText(items) {
  const lines = [];
  for (const item of [...items].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const line = lines.find((candidate) => Math.abs(candidate.y - item.y) < 1.5);
    if (line) line.items.push(item);
    else lines.push({ y: item.y, items: [item] });
  }
  return lines.map((line) => line.items.sort((a, b) => a.x - b.x).map((item) => item.text).join(' ')).join('\n');
}

function findCalendarPage(pages) {
  const best = pages
    .map((page) => ({ page, weekdays: page.items.filter((item) => WEEKDAY.test(item.text)).length }))
    .sort((a, b) => b.weekdays - a.weekdays)[0];
  if (!best || best.weekdays < 300) {
    throw new ExtractionError('Keine Kalenderseite gefunden: erwartet wird eine Seite mit Wochentag und Tag für das ganze Jahr.');
  }
  return best.page;
}

function readGrid(page, year) {
  const weekdayItems = page.items.filter((item) => WEEKDAY.test(item.text));
  const counts = new Map();
  for (const item of weekdayItems) counts.set(item.orientation, (counts.get(item.orientation) ?? 0) + 1);
  const orientation = [...counts].sort((a, b) => b[1] - a[1])[0][0];
  const items = page.items.filter((item) => item.orientation === orientation);
  const numbers = items.filter((item) => /^\d{1,2}$/.test(item.text));

  const pairs = [];
  for (const weekday of items.filter((item) => WEEKDAY.test(item.text))) {
    const number = numbers
      .filter((candidate) => Math.abs(candidate.y - weekday.y) < 0.75 && candidate.x > weekday.x && candidate.x - weekday.x < 30)
      .sort((a, b) => a.x - b.x)[0];
    if (number) pairs.push({ weekday, number, day: Number(number.text) });
  }

  const monthX = pairs.filter((pair) => pair.day === 1).map((pair) => pair.weekday.x).sort((a, b) => a - b);
  if (monthX.length !== 12) throw new ExtractionError(`Erwartet 12 Monatsspalten, gefunden ${monthX.length}.`);

  const rowY = [];
  for (let day = 1; day <= 31; day++) {
    const ys = pairs.filter((pair) => pair.day === day).map((pair) => pair.weekday.y);
    if (ys.length === 0) throw new ExtractionError(`Zeile für den ${day}. Tag nicht gefunden.`);
    rowY[day] = ys.reduce((sum, y) => sum + y, 0) / ys.length;
    if (day > 1 && !(rowY[day] < rowY[day - 1])) throw new ExtractionError('Die Tageszeilen laufen nicht von oben nach unten.');
  }

  const mismatches = [];
  for (const pair of pairs) {
    const month = nearestIndex(monthX, pair.weekday.x);
    const date = new Date(Date.UTC(year, month, pair.day));
    if (date.getUTCMonth() !== month || WEEKDAYS[date.getUTCDay()] !== pair.weekday.text) {
      mismatches.push(`${pair.day}. ${MONTHS[month]} steht als ${pair.weekday.text}`);
    }
  }
  if (mismatches.length > 0) {
    throw new ExtractionError(`Wochentage passen nicht zum Jahr ${year}: ${mismatches.slice(0, 5).join('; ')}`);
  }

  return {
    items,
    used: new Set(pairs.flatMap((pair) => [pair.weekday, pair.number])),
    monthX,
    rowY,
    rowStep: (rowY[1] - rowY[31]) / 30,
    pairCount: pairs.length,
  };
}

function readCells(grid, year) {
  const top = grid.rowY[1] + grid.rowStep / 2;
  const bottom = grid.rowY[31] - grid.rowStep / 2;
  const cells = new Map();
  for (const item of grid.items) {
    const centerX = item.x + item.width / 2;
    if (grid.used.has(item) || item.y > top || item.y < bottom || centerX < grid.monthX[0]) continue;
    const month = grid.monthX.findLastIndex((x) => x <= centerX);
    const day = nearestIndex(grid.rowY.slice(1), item.y) + 1;
    if (new Date(Date.UTC(year, month, day)).getUTCMonth() !== month) {
      throw new ExtractionError(`„${item.text}“ steht in einer Zelle ohne gültiges Datum (${day}. ${MONTHS[month]}).`);
    }
    const date = isoDate(year, month, day);
    cells.set(date, [...(cells.get(date) ?? []), item]);
  }
  return cells;
}

function classifyCell(date, cellItems) {
  const pickups = [];
  const holidays = [];
  const unknown = [];
  let phrase = [];
  let mobile = false;

  const texts = [...cellItems]
    .sort((a, b) => b.y - a.y || a.x - b.x)
    .map((item) => item.text.replace(/\s+(Mo|Di|Mi|Do|Fr|Sa|So)$/, ''))
    .filter((text) => !/^\d{1,2}$/.test(text));

  for (const text of texts) {
    let match;
    if ((match = text.match(/^Rest\s*(\d+)\s*(\*)?$/))) {
      pickups.push({ date, type: 'rest', district: Number(match[1]), shifted: Boolean(match[2]) });
    } else if ((match = text.match(/^Bio\s*(\*)?$/))) {
      pickups.push({ date, type: 'bio', shifted: Boolean(match[1]) });
    } else if ((match = text.match(/^Gelb\s*(\*)?$/))) {
      pickups.push({ date, type: 'gelb', shifted: Boolean(match[1]) });
    } else if (/^[A-Z](\s*,\s*[A-Z])*$/.test(text)) {
      pickups.push({ date, type: 'papier', districts: text.split(/\s*,\s*/) });
    } else if (text === 'Grüngut') {
      pickups.push({ date, type: 'gruengut' });
    } else {
      phrase.push(text);
      const candidate = normalizePhrase(phrase.join(' '));
      const note = NOTES.find(({ pattern }) => pattern.test(candidate));
      if ((match = candidate.match(/^Sondermüll( Mobil)?$/))) {
        pickups.push({ date, type: 'sondermuell', mobile: Boolean(match[1]) });
      } else if (candidate === 'Mobil') {
        mobile = true;
      } else if (note) {
        pickups.push({ date, type: 'hinweis', topic: note.topic, text: candidate });
      } else if (HOLIDAYS.has(candidate)) {
        holidays.push({ date, name: HOLIDAYS.get(candidate) });
      } else {
        continue;
      }
      phrase = [];
    }
  }

  const hazardous = pickups.filter((pickup) => pickup.type === 'sondermuell');
  if (mobile) {
    if (hazardous.length === 0) unknown.push('Mobil');
    for (const pickup of hazardous) pickup.mobile = true;
  }
  if (phrase.length > 0) unknown.push(normalizePhrase(phrase.join(' ')));
  return { pickups, holidays, unknown };
}

function readRestLegend(grid) {
  const below = grid.rowY[31] - grid.rowStep / 2;
  const legend = new Map();
  for (const label of grid.items.filter((item) => item.y < below && /^Rest\s*\d*$/.test(item.text))) {
    const line = grid.items.filter((item) => item !== label && Math.abs(item.y - label.y) < 1.5 && item.x > label.x).sort((a, b) => a.x - b.x);
    const district = Number(label.text.match(/\d+/)?.[0] ?? line[0]?.text);
    const villages = line.filter((item) => item.text.includes(',')).sort((a, b) => b.text.length - a.text.length)[0];
    const rhythm = line.find((item) => /(un)?gerade KW/.test(item.text))?.text.match(/(un)?gerade/)?.[0] ?? null;
    if (Number.isInteger(district) && villages) legend.set(district, { villages: splitList(villages.text), rhythm });
  }
  return legend;
}

function findInfoPage(pages) {
  const page = pages.find((candidate) => candidate.text.includes('Bezirkseinteilung Papiersammlung'));
  if (!page) return null;
  const heading = page.items.find((item) => item.text.startsWith('Bezirkseinteilung Papiersammlung'));
  const items = page.items.filter((item) => item.orientation === heading.orientation);
  return { number: page.number, items, text: lineText(items) };
}

function readPaperDistricts(info) {
  const labels = info.items.filter((item) => /^Bezirk [A-Z]$/.test(item.text));
  const districts = new Map();
  for (const label of labels) {
    const nextLabelX = Math.min(
      Infinity,
      ...labels.filter((other) => Math.abs(other.y - label.y) < 1.5 && other.x > label.x).map((other) => other.x),
    );
    const inColumn = (item) => item.x > label.x && item.x < nextLabelX && !labels.includes(item);
    const anchor = info.items.filter((item) => inColumn(item) && Math.abs(item.y - label.y) < 1.5).sort((a, b) => a.x - b.x)[0];
    if (!anchor) continue;
    const lines = [anchor];
    const neighbour = (from, direction) =>
      info.items.find(
        (item) =>
          !lines.includes(item) &&
          Math.abs(item.x - from.x) < 1 &&
          direction * (item.y - from.y) > 0 &&
          Math.abs(item.y - from.y) < 1.6 * from.size,
      );
    for (let above = neighbour(lines[0], 1); above?.text.endsWith(','); above = neighbour(lines[0], 1)) lines.unshift(above);
    for (let below = neighbour(lines.at(-1), -1); lines.at(-1).text.endsWith(',') && below; below = neighbour(lines.at(-1), -1)) lines.push(below);
    districts.set(label.text.slice(-1), splitList(lines.map((line) => line.text).join(' ')));
  }
  return districts;
}

function readMobileStops(info) {
  return info.items
    .filter((item) => TIME_RANGE.test(item.text))
    .sort((a, b) => b.y - a.y)
    .map((timeItem) => {
      const [, fromHours, fromMinutes, toHours, toMinutes] = timeItem.text.match(TIME_RANGE);
      const place = info.items
        .filter((item) => item !== timeItem && Math.abs(item.y - timeItem.y) < 1.5 && !TIME_RANGE.test(item.text))
        .sort((a, b) => Math.abs(a.x - timeItem.x) - Math.abs(b.x - timeItem.x))[0];
      return { time: `${clock(fromHours, fromMinutes)}–${clock(toHours, toMinutes)}`, place: place?.text ?? null };
    });
}

function readStationary(info) {
  const match = info.text.match(
    /Sondermüllsammlung auf dem ([^\n]+?)\s+im (Gewerbegebiet [^\n]+?) jeweils von (\d{1,2})[.:](\d{2}) Uhr bis (\d{1,2})[.:](\d{2}) Uhr\s+am ([^\n]+)/,
  );
  if (!match) return null;
  const [, area, estate, fromHours, fromMinutes, toHours, toMinutes, dateLine] = match;
  const withRanges = (text) => text.replace(/(\d)-(\d)/g, '$1–$2');
  const dates = [...dateLine.matchAll(new RegExp(`(\\d{1,2})\\. (${MONTHS.join('|')}) (\\d{4})`, 'g'))].map(([, day, month, year]) =>
    isoDate(Number(year), MONTHS.indexOf(month), Number(day)),
  );
  return {
    place: withRanges(`${area}, ${estate}`),
    shortPlace: withRanges(estate.replace(/^Gewerbegebiet\s+/, '')),
    time: `${clock(fromHours, fromMinutes)}–${clock(toHours, toMinutes)} Uhr`,
    dates,
  };
}

function buildVillages(restLegend, paperDistricts, warnings) {
  const villages = new Map();
  for (const [district, { villages: names }] of restLegend) {
    for (const name of names) villages.set(name, { name, rest: district, papier: null });
  }
  for (const [letter, names] of paperDistricts) {
    for (const name of names) {
      const village = villages.get(name) ?? { name, rest: null, papier: null };
      if (village.papier && village.papier !== letter) {
        throw new ExtractionError(`${name} steht in zwei Altpapier-Bezirken (${village.papier} und ${letter}).`);
      }
      village.papier = letter;
      villages.set(name, village);
    }
  }
  for (const village of villages.values()) {
    if (village.rest === null) warnings.push(`${village.name}: kein Restmüll-Bezirk im Kalender, die App fragt ihn ab.`);
    if (village.papier === null) warnings.push(`${village.name}: kein Altpapier-Bezirk im Kalender, die App fragt ihn ab.`);
  }
  return [...villages.values()].sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

function checkRhythm(restLegend, pickups, warnings) {
  for (const [district, { rhythm }] of restLegend) {
    const weeks = pickups.filter((p) => p.type === 'rest' && p.district === district && !p.shifted).map((p) => isoWeek(p.date));
    if (!rhythm || weeks.length === 0) continue;
    const odd = weeks.filter((week) => week % 2 === 1).length;
    const actual = odd > weeks.length / 2 ? 'ungerade' : 'gerade';
    if (actual !== rhythm) {
      warnings.push(`Legende Restmüll ${district} sagt „${rhythm} KW“, die Termine liegen aber in ${actual}n KW. Die App folgt den Terminen.`);
    }
  }
}

const quote = (value) => `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

function pickupLiteral(pickup) {
  const parts = [`date: ${quote(pickup.date)}`, `type: ${quote(pickup.type)}`];
  if (pickup.type === 'rest') parts.push(`district: ${pickup.district}`);
  if (pickup.type === 'papier') parts.push(`districts: [${pickup.districts.map(quote).join(', ')}]`);
  if (pickup.type === 'sondermuell') parts.push(`mobile: ${pickup.mobile}`);
  if (pickup.type === 'hinweis') parts.push(`topic: ${quote(pickup.topic)}`, `text: ${quote(pickup.text)}`);
  if (pickup.shifted) parts.push('shifted: true');
  return `    { ${parts.join(', ')} },`;
}

function contactLiteral(contact) {
  if (!contact.note) return `    { label: ${quote(contact.label)}, phone: ${quote(contact.phone)} },`;
  return [
    '    {',
    `      label: ${quote(contact.label)},`,
    `      phone: ${quote(contact.phone)},`,
    `      note: ${quote(contact.note)},`,
    '    },',
  ].join('\n');
}

function serialize(calendar) {
  const { stationary, mobileStops } = calendar.hazardousWaste;
  return `// Erzeugt mit \`npm run extract\`. Termine, Feiertage und Bezirke nicht von Hand ändern, sondern neu extrahieren.
// Kontakte werden beim nächsten Lauf aus dieser Datei übernommen und dürfen von Hand gepflegt werden.
export const calendar = {
  year: ${calendar.year},
  source: {
    title: ${quote(calendar.source.title)},
    url: ${quote(calendar.source.url)},
  },
  blueBin: ${calendar.blueBin === null ? 'null' : quote(calendar.blueBin)},
  villages: [
${calendar.villages.map((v) => `    { name: ${quote(v.name)}, rest: ${v.rest}, papier: ${v.papier === null ? 'null' : quote(v.papier)} },`).join('\n')}
  ],
  pickups: [
${calendar.pickups.map(pickupLiteral).join('\n')}
  ],
  holidays: [
${calendar.holidays.map((h) => `    { date: ${quote(h.date)}, name: ${quote(h.name)} },`).join('\n')}
  ],
  hazardousWaste: {
    stationary: ${
      stationary
        ? `{
      place: ${quote(stationary.place)},
      shortPlace: ${quote(stationary.shortPlace)},
      time: ${quote(stationary.time)},
    }`
        : 'null'
    },
    mobileStops: [
${mobileStops.map((stop) => `      { time: ${quote(stop.time)}, place: ${quote(stop.place)} },`).join('\n')}
    ],
  },
  contacts: [
${calendar.contacts.map(contactLiteral).join('\n')}
  ],
};
`;
}

async function loadPrevious(outPath) {
  if (!existsSync(outPath)) return null;
  const module = await import(`${pathToFileURL(outPath).href}?v=${Date.now()}`);
  return module.calendar ?? null;
}

async function updateServiceWorker(output, year) {
  const swPath = resolve(ROOT, 'sw.js');
  const source = await readFile(swPath, 'utf8');
  const version = `abfuhrkalender-${year}-${createHash('sha256').update(output).digest('hex').slice(0, 10)}`;
  const updated = source.replace(/const CACHE = '[^']*';/, `const CACHE = '${version}';`);
  if (updated === source && !source.includes(`'${version}'`)) return null;
  await writeFile(swPath, updated);
  return version;
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string', default: 'data/kalender.js' },
      'source-url': { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (values.help || positionals.length !== 1) {
    console.log(USAGE);
    return values.help ? 0 : 2;
  }

  const [input] = positionals;
  const outPath = resolve(process.cwd(), values.out);
  const warnings = [];
  const previous = await loadPrevious(outPath);
  const { pages, pageCount } = await readPages(await loadPdf(input));

  const calendarPage = findCalendarPage(pages);
  const year = Number(calendarPage.text.match(/Abfuhrkalender\s+(\d{4})/)?.[1]);
  if (!year) throw new ExtractionError(`Auf Seite ${calendarPage.number} steht kein „Abfuhrkalender <Jahr>“.`);

  const grid = readGrid(calendarPage, year);
  const pickups = [];
  const holidays = [];
  const unknown = [];
  for (const [date, cellItems] of readCells(grid, year)) {
    const cell = classifyCell(date, cellItems);
    pickups.push(...cell.pickups);
    holidays.push(...cell.holidays);
    unknown.push(...cell.unknown.map((text) => `${date}: „${text}“`));
  }
  if (unknown.length > 0) {
    throw new ExtractionError(
      `Unbekannte Einträge im Kalender. Bitte Muster in tools/extract-calendar.mjs ergänzen (HOLIDAYS oder NOTES):\n  ${unknown.join('\n  ')}`,
    );
  }
  pickups.sort(
    (a, b) => a.date.localeCompare(b.date) || TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) || (a.district ?? 0) - (b.district ?? 0),
  );
  holidays.sort((a, b) => a.date.localeCompare(b.date));

  let restLegend = readRestLegend(grid);
  if (restLegend.size === 0) {
    if (!previous) throw new ExtractionError('Legende „Rest 1/2 … Ortschaften“ nicht gefunden.');
    warnings.push('PRÜFEN: Restmüll-Legende nicht gefunden, Bezirke der Ortschaften aus der bisherigen Datei übernommen.');
    restLegend = new Map();
    for (const village of previous.villages.filter((v) => v.rest !== null)) {
      const entry = restLegend.get(village.rest) ?? { villages: [], rhythm: null };
      entry.villages.push(village.name);
      restLegend.set(village.rest, entry);
    }
  }
  checkRhythm(restLegend, pickups, warnings);

  const info = findInfoPage(pages);
  let paperDistricts = info ? readPaperDistricts(info) : new Map();
  if (paperDistricts.size === 0) {
    if (!previous) throw new ExtractionError('Tabelle „Bezirkseinteilung Papiersammlung“ nicht gefunden.');
    warnings.push('PRÜFEN: Altpapier-Tabelle nicht gefunden, Bezirke aus der bisherigen Datei übernommen.');
    for (const village of previous.villages.filter((v) => v.papier !== null)) {
      paperDistricts.set(village.papier, [...(paperDistricts.get(village.papier) ?? []), village.name]);
    }
  }
  const villages = buildVillages(restLegend, paperDistricts, warnings);
  const blueBin = info?.text.match(/\(Bezirk ([A-Z]) = Blaue Tonne\)/)?.[1] ?? previous?.blueBin ?? null;
  if (!info?.text.match(/\(Bezirk ([A-Z]) = Blaue Tonne\)/)) {
    warnings.push(`PRÜFEN: Hinweis „Bezirk X = Blaue Tonne“ nicht gefunden, verwendet: ${blueBin ?? 'keiner'}.`);
  }

  const restDistricts = new Set(pickups.filter((p) => p.type === 'rest').map((p) => p.district));
  for (const district of restDistricts) {
    if (!restLegend.has(district)) warnings.push(`Restmüll-Bezirk ${district} hat Termine, aber keine Ortschaften in der Legende.`);
  }
  const paperLetters = new Set(pickups.filter((p) => p.type === 'papier').flatMap((p) => p.districts));
  for (const letter of paperLetters) {
    if (!paperDistricts.has(letter)) warnings.push(`Altpapier-Bezirk ${letter} hat Termine, aber keine Ortschaften in der Tabelle.`);
  }

  const hazardous = pickups.filter((p) => p.type === 'sondermuell');
  const mobileStops = info ? readMobileStops(info) : [];
  if (mobileStops.some((stop) => stop.place === null)) throw new ExtractionError('Eine Haltestelle des Schadstoffmobils hat keinen Ort.');
  const mobileDate = info?.text.match(/mobile Sondermüllsammlung am (\d{1,2})\.(\d{1,2})\.(\d{4})/);
  const mobileDates = hazardous.filter((p) => p.mobile).map((p) => p.date);
  if (mobileDates.length > 0 && mobileStops.length === 0) warnings.push('PRÜFEN: Haltestellen des Schadstoffmobils nicht gefunden.');
  if (mobileDate) {
    const textDate = isoDate(Number(mobileDate[3]), Number(mobileDate[2]) - 1, Number(mobileDate[1]));
    if (!mobileDates.includes(textDate)) warnings.push(`Schadstoffmobil laut Text am ${textDate}, im Kalender am ${mobileDates.join(', ') || 'nie'}.`);
  }

  let stationary = info ? readStationary(info) : null;
  const stationaryDates = hazardous.filter((p) => !p.mobile).map((p) => p.date);
  if (stationary) {
    if (stationary.dates.join() !== stationaryDates.join()) {
      warnings.push(`Sondermüll stationär laut Text: ${stationary.dates.join(', ')}; im Kalender: ${stationaryDates.join(', ')}.`);
    }
    delete stationary.dates;
  } else if (stationaryDates.length > 0) {
    stationary = previous?.hazardousWaste?.stationary ?? null;
    warnings.push('PRÜFEN: Ort und Uhrzeit der stationären Sondermüllsammlung nicht gefunden, aus der bisherigen Datei übernommen.');
  }

  const contacts = previous?.contacts ?? [];
  warnings.push(
    previous
      ? `PRÜFEN: Kontakte und AWZ-Öffnungszeiten aus ${relative(process.cwd(), outPath)} übernommen. Bitte mit Seite ${info?.number ?? '?'} des PDFs abgleichen.`
      : 'PRÜFEN: Keine bisherige Datei gefunden, Kontakte sind leer. Bitte in der Datendatei ergänzen.',
  );

  const edition = pages.map((page) => page.text.match(/Ausgabe ([A-ZÄÖÜ][a-zäöü]+ \d{4})/)?.[1]).find(Boolean);
  const pageNumbers = [...new Set([info?.number, calendarPage.number].filter(Boolean))].sort((a, b) => a - b);
  const pageLabel =
    pageNumbers.length === 1
      ? `Seite ${pageNumbers[0]}`
      : pageNumbers[1] === pageNumbers[0] + 1
        ? `Seiten ${pageNumbers[0]}–${pageNumbers[1]}`
        : `Seiten ${pageNumbers.join(' und ')}`;
  const sourceUrl = values['source-url'] ?? (/^https?:\/\//.test(input) ? input : previous?.source.url);
  if (!values['source-url'] && !/^https?:\/\//.test(input)) {
    warnings.push(`PRÜFEN: Lokale Datei übergeben, Quell-Link ${sourceUrl ? 'aus der bisherigen Datei übernommen' : 'fehlt'}. Mit --source-url setzen.`);
  }

  const calendar = {
    year,
    source: { title: edition ? `${MAGAZINE}, Ausgabe ${edition}, ${pageLabel}` : `Abfuhrkalender ${year}, ${pageLabel}`, url: sourceUrl ?? '' },
    blueBin,
    villages,
    pickups,
    holidays,
    hazardousWaste: { stationary, mobileStops },
    contacts,
  };
  const output = serialize(calendar);

  const daysInYear = new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1 ? 366 : 365;
  if (grid.pairCount < daysInYear - 10) {
    warnings.push(`PRÜFEN: Nur ${grid.pairCount} von ${daysInYear} Tageszellen erkannt, das Raster sieht anders aus als erwartet.`);
  }
  const counts = TYPE_ORDER.map((type) => `${TYPE_NAMES[type]} ${pickups.filter((p) => p.type === type).length}`).join(', ');
  console.log(`Abfuhrkalender ${year} gelesen: Kalender auf Seite ${calendarPage.number}, Infoseite ${info?.number ?? 'nicht gefunden'} (PDF mit ${pageCount} Seiten).`);
  console.log(`  Tage im Raster: ${grid.pairCount} von ${daysInYear} erkannt`);
  console.log(`  Termine: ${pickups.length} (${counts})`);
  console.log(`  Feiertage: ${holidays.length}`);
  console.log(`  Ortschaften: ${villages.length}, Restmüll-Bezirke ${[...restLegend.keys()].join(', ')}, Altpapier-Bezirke ${[...paperDistricts.keys()].sort().join(', ')}, Blaue Tonne: ${blueBin ?? '–'}`);
  console.log(`  Sondermüll: ${stationaryDates.length} stationär, ${mobileDates.length} mobil mit ${mobileStops.length} Haltestellen`);

  if (values['dry-run']) {
    console.log('Probelauf: nichts geschrieben.');
  } else {
    await writeFile(outPath, output);
    const version = await updateServiceWorker(output, year);
    console.log(`Geschrieben: ${relative(process.cwd(), outPath)}`);
    if (version) console.log(`Cache-Version in sw.js: ${version}`);
    else warnings.push('PRÜFEN: Cache-Version in sw.js nicht gefunden, bitte von Hand erhöhen.');
  }

  if (warnings.length > 0) console.log(`\nHinweise:\n  - ${warnings.join('\n  - ')}`);
  return 0;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(error instanceof ExtractionError ? `Fehler: ${error.message}` : error);
    process.exit(1);
  },
);
