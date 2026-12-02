import { ExtractionError } from './extraction-error.mjs';
import { readCells } from './grid.mjs';

export const TYPE_ORDER = ['rest', 'bio', 'gelb', 'papier', 'gruengut', 'sondermuell', 'hinweis'];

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

const normalizePhrase = (text) => text.replace(/Sonder-?\s*müll-?/g, 'Sondermüll').replace(/\s+/g, ' ').trim();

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

export function readEntries(grid, year) {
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
      `Unbekannte Einträge im Kalender. Bitte Muster in tools/calendar/cell-entries.mjs ergänzen (HOLIDAYS oder NOTES):\n  ${unknown.join('\n  ')}`,
    );
  }
  pickups.sort(
    (a, b) => a.date.localeCompare(b.date) || TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) || (a.district ?? 0) - (b.district ?? 0),
  );
  holidays.sort((a, b) => a.date.localeCompare(b.date));
  return { pickups, holidays };
}
