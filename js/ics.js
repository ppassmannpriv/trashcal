import { calendar } from '../data/kalender.js';
import { BIN_TYPES, LABELS } from './waste-types.js';
import { toDate, toIso } from './dates.js';
import { state } from './state.js';
import { isRelevant, detailOf, shiftNote } from './schedule.js';

const textEncoder = new TextEncoder();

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
  const parts = [];
  let current = '';
  let currentBytes = 0;
  for (const char of line) {
    const bytes = textEncoder.encode(char).length;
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

export function downloadIcs() {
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
