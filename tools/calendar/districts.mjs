import { ExtractionError } from './extraction-error.mjs';
import { isoWeek } from './dates.mjs';

export const splitList = (text) =>
  text
    .split(/\s*,\s*|\s+und\s+/)
    .map((part) => part.trim())
    .filter(Boolean);

export function readRestLegend(grid) {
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

export function buildVillages(restLegend, paperDistricts, warnings) {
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

export function checkRhythm(restLegend, pickups, warnings) {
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
