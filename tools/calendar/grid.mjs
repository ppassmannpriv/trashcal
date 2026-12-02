import { ExtractionError } from './extraction-error.mjs';
import { MONTHS, WEEKDAYS, isoDate } from './dates.mjs';

const WEEKDAY = /^(Mo|Di|Mi|Do|Fr|Sa|So)$/;

const nearestIndex = (values, target) =>
  values.reduce((best, value, index) => (Math.abs(value - target) < Math.abs(values[best] - target) ? index : best), 0);

export function findCalendarPage(pages) {
  const best = pages
    .map((page) => ({ page, weekdays: page.items.filter((item) => WEEKDAY.test(item.text)).length }))
    .sort((a, b) => b.weekdays - a.weekdays)[0];
  if (!best || best.weekdays < 300) {
    throw new ExtractionError('Keine Kalenderseite gefunden: erwartet wird eine Seite mit Wochentag und Tag für das ganze Jahr.');
  }
  return best.page;
}

export function readGrid(page, year) {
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

export function readCells(grid, year) {
  const top = grid.rowY[1] + grid.rowStep / 2;
  const bottom = grid.rowY[31] - grid.rowStep / 2;
  const cells = new Map();
  const rowDays = grid.rowY.slice(1);
  for (const item of grid.items) {
    const centerX = item.x + item.width / 2;
    if (grid.used.has(item) || item.y > top || item.y < bottom || centerX < grid.monthX[0]) continue;
    const month = grid.monthX.findLastIndex((x) => x <= centerX);
    const day = nearestIndex(rowDays, item.y) + 1;
    if (new Date(Date.UTC(year, month, day)).getUTCMonth() !== month) {
      throw new ExtractionError(`„${item.text}“ steht in einer Zelle ohne gültiges Datum (${day}. ${MONTHS[month]}).`);
    }
    const date = isoDate(year, month, day);
    cells.set(date, [...(cells.get(date) ?? []), item]);
  }
  return cells;
}
