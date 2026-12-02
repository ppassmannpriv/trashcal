#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { ExtractionError } from './calendar/extraction-error.mjs';
import { loadPdf, readPages } from './calendar/pdf-text.mjs';
import { findCalendarPage, readGrid } from './calendar/grid.mjs';
import { TYPE_ORDER, readEntries } from './calendar/cell-entries.mjs';
import { readRestLegend, buildVillages, checkRhythm } from './calendar/districts.mjs';
import { findInfoPage, readPaperDistricts, readHazardousWaste } from './calendar/info-page.mjs';
import { serialize, loadPrevious } from './calendar/data-file.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const MAGAZINE = 'Bürger-Magazin „Meine Gemeinde“';

const TYPE_NAMES = {
  rest: 'Restmüll',
  bio: 'Bio',
  gelb: 'Gelb',
  papier: 'Altpapier',
  gruengut: 'Grüngut',
  sondermuell: 'Sondermüll',
  hinweis: 'Hinweise',
};

const USAGE = `Aufruf: npm run extract -- <PDF-Datei oder URL> [Optionen]

Liest den Abfuhrkalender aus dem Bürger-Magazin „Meine Gemeinde“ der Gemeinde Blankenheim
und schreibt die Datendatei der App (Standard: data/kalender.js).

Optionen:
  --out <Datei>         Zieldatei (Standard: data/kalender.js)
  --source-url <URL>    Quell-Link für die App (Standard: die übergebene URL)
  --dry-run             Nur auswerten und Zusammenfassung ausgeben, nichts schreiben
  -h, --help            Diese Hilfe`;

async function updateServiceWorker(output, year) {
  const swPath = resolve(ROOT, 'sw.js');
  const source = await readFile(swPath, 'utf8');
  const version = `abfuhrkalender-${year}-${createHash('sha256').update(output).digest('hex').slice(0, 10)}`;
  const updated = source.replace(/const CACHE = '[^']*';/, `const CACHE = '${version}';`);
  if (updated === source) return null;
  await writeFile(swPath, updated);
  return version;
}

function readDistricts(grid, info, pickups, previous, warnings) {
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

  let paperDistricts = info ? readPaperDistricts(info) : new Map();
  if (paperDistricts.size === 0) {
    if (!previous) throw new ExtractionError('Tabelle „Bezirkseinteilung Papiersammlung“ nicht gefunden.');
    warnings.push('PRÜFEN: Altpapier-Tabelle nicht gefunden, Bezirke aus der bisherigen Datei übernommen.');
    for (const village of previous.villages.filter((v) => v.papier !== null)) {
      paperDistricts.set(village.papier, [...(paperDistricts.get(village.papier) ?? []), village.name]);
    }
  }
  const villages = buildVillages(restLegend, paperDistricts, warnings);
  const blueBinMatch = info?.text.match(/\(Bezirk ([A-Z]) = Blaue Tonne\)/);
  const blueBin = blueBinMatch?.[1] ?? previous?.blueBin ?? null;
  if (!blueBinMatch) {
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
  return { restLegend, paperDistricts, villages, blueBin };
}

function sourceOf({ pages, info, calendarPage, year, input, sourceUrlOption, previous, warnings }) {
  const edition = pages.map((page) => page.text.match(/Ausgabe ([A-ZÄÖÜ][a-zäöü]+ \d{4})/)?.[1]).find(Boolean);
  const pageNumbers = [...new Set([info?.number, calendarPage.number].filter(Boolean))].sort((a, b) => a - b);
  const pageLabel =
    pageNumbers.length === 1
      ? `Seite ${pageNumbers[0]}`
      : pageNumbers[1] === pageNumbers[0] + 1
        ? `Seiten ${pageNumbers[0]}–${pageNumbers[1]}`
        : `Seiten ${pageNumbers.join(' und ')}`;
  const sourceUrl = sourceUrlOption ?? (/^https?:\/\//.test(input) ? input : previous?.source.url);
  if (!sourceUrlOption && !/^https?:\/\//.test(input)) {
    warnings.push(`PRÜFEN: Lokale Datei übergeben, Quell-Link ${sourceUrl ? 'aus der bisherigen Datei übernommen' : 'fehlt'}. Mit --source-url setzen.`);
  }
  return { title: edition ? `${MAGAZINE}, Ausgabe ${edition}, ${pageLabel}` : `Abfuhrkalender ${year}, ${pageLabel}`, url: sourceUrl ?? '' };
}

function printSummary({
  year,
  calendarPage,
  info,
  pageCount,
  grid,
  daysInYear,
  pickups,
  holidays,
  villages,
  restLegend,
  paperDistricts,
  blueBin,
  stationaryDates,
  mobileDates,
  mobileStops,
}) {
  const counts = TYPE_ORDER.map((type) => `${TYPE_NAMES[type]} ${pickups.filter((p) => p.type === type).length}`).join(', ');
  console.log(`Abfuhrkalender ${year} gelesen: Kalender auf Seite ${calendarPage.number}, Infoseite ${info?.number ?? 'nicht gefunden'} (PDF mit ${pageCount} Seiten).`);
  console.log(`  Tage im Raster: ${grid.pairCount} von ${daysInYear} erkannt`);
  console.log(`  Termine: ${pickups.length} (${counts})`);
  console.log(`  Feiertage: ${holidays.length}`);
  console.log(`  Ortschaften: ${villages.length}, Restmüll-Bezirke ${[...restLegend.keys()].join(', ')}, Altpapier-Bezirke ${[...paperDistricts.keys()].sort().join(', ')}, Blaue Tonne: ${blueBin ?? '–'}`);
  console.log(`  Sondermüll: ${stationaryDates.length} stationär, ${mobileDates.length} mobil mit ${mobileStops.length} Haltestellen`);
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
  const { pickups, holidays } = readEntries(grid, year);

  const info = findInfoPage(pages);
  const { restLegend, paperDistricts, villages, blueBin } = readDistricts(grid, info, pickups, previous, warnings);
  const { stationary, mobileStops, stationaryDates, mobileDates } = readHazardousWaste(info, pickups, previous, warnings);

  const contacts = previous?.contacts ?? [];
  warnings.push(
    previous
      ? `PRÜFEN: Kontakte und AWZ-Öffnungszeiten aus ${relative(process.cwd(), outPath)} übernommen. Bitte mit Seite ${info?.number ?? '?'} des PDFs abgleichen.`
      : 'PRÜFEN: Keine bisherige Datei gefunden, Kontakte sind leer. Bitte in der Datendatei ergänzen.',
  );

  const source = sourceOf({ pages, info, calendarPage, year, input, sourceUrlOption: values['source-url'], previous, warnings });

  const calendar = {
    year,
    source,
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
  printSummary({
    year,
    calendarPage,
    info,
    pageCount,
    grid,
    daysInYear,
    pickups,
    holidays,
    villages,
    restLegend,
    paperDistricts,
    blueBin,
    stationaryDates,
    mobileDates,
    mobileStops,
  });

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
