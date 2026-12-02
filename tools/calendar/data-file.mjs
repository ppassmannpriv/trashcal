import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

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

export function serialize(calendar) {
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

export async function loadPrevious(outPath) {
  if (!existsSync(outPath)) return null;
  const module = await import(`${pathToFileURL(outPath).href}?v=${Date.now()}`);
  return module.calendar ?? null;
}
