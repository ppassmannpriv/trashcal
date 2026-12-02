import { ExtractionError } from './extraction-error.mjs';
import { MONTHS, isoDate } from './dates.mjs';
import { lineText } from './pdf-text.mjs';
import { splitList } from './districts.mjs';

const TIME_RANGE = /^(\d{1,2})[:.](\d{2})\s*[-–]\s*(\d{1,2})[:.](\d{2})$/;

const clock = (hours, minutes) => `${hours.padStart(2, '0')}:${minutes}`;

export function findInfoPage(pages) {
  const page = pages.find((candidate) => candidate.text.includes('Bezirkseinteilung Papiersammlung'));
  if (!page) return null;
  const heading = page.items.find((item) => item.text.startsWith('Bezirkseinteilung Papiersammlung'));
  const items = page.items.filter((item) => item.orientation === heading.orientation);
  return { number: page.number, items, text: lineText(items) };
}

export function readPaperDistricts(info) {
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

export function readHazardousWaste(info, pickups, previous, warnings) {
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
  return { stationary, mobileStops, stationaryDates, mobileDates };
}
