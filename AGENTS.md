# PROJEKT-WISSENSBASIS

**Erstellt:** 2026-12-02
**Commit/Branch:** `main`, Basis `6fc3670` („Started trashcal“)

## ÜBERBLICK

Statische, mobilfreundliche Web-App für den Abfuhrkalender der Gemeinde Blankenheim (HTML, CSS, Vanilla-JS als
ES-Module, kein Build) plus Node-Skript mit pdf.js, das die Daten jährlich aus dem PDF des Bürger-Magazins
„Meine Gemeinde“ extrahiert.

## STRUKTUR

```
trashcal/
├── index.html, app.js               # Seite und Verdrahtung (Ereignisse, Start)
├── js/                              # App-Module: dates, state, schedule, render-*, ics, waste-types, dom
├── css/                             # tokens → base → controls → overview → agenda → info (= Kaskade)
├── data/kalender.js                 # GENERIERT: export const calendar (aktuelles Jahr)
├── tools/extract-calendar.mjs       # CLI: PDF -> data/kalender.js, setzt CACHE in sw.js
├── tools/calendar/                  # Skript-Module: pdf-text, grid, cell-entries, districts, info-page, data-file
├── tests/                           # bun test: App im Headless-Browser, Skript gegen PDF-Fixture
├── sw.js                            # Service Worker, stale-while-revalidate
├── manifest.webmanifest, icons/     # PWA (Homescreen)
└── DESIGN.md                        # Farbrollen, Typo-Leiter, Brief, Layout, Zustandstabelle
```

## WO SUCHEN

| Aufgabe | Ort | Hinweis |
|---|---|---|
| Termine, Feiertage, Bezirke aktualisieren | `npm run extract -- <PDF>` | nie von Hand in `data/kalender.js` |
| Kontakte, AWZ-Öffnungszeiten | `data/kalender.js` → `contacts` | einziger handgepflegter Block, wird übernommen |
| Neuer Feiertag oder Hinweistext im PDF | `tools/calendar/cell-entries.mjs` → `HOLIDAYS`, `NOTES` | sonst bricht das Skript ab |
| PDF-Layout hat sich geändert | `tools/calendar/grid.mjs`, `info-page.mjs` | siehe Notizen zu Koordinaten |
| Beschriftung der Abfallarten | `js/waste-types.js` → `LABELS`, `CHIP_LABELS`; `js/schedule.js` → `detailOf` | |
| Infotexte (Grüngut, Sondermüll, Kontakt) | `js/render-info.js` → `renderInfo` | Grüngut-Regeln sind feste Prosa |
| Bereitstellung bis 6:00 Uhr | `index.html` (Aufklapper) und `renderNext` in `js/render-schedule.js` | feste Prosa |
| Farben, Abstände, Radien | `css/tokens.css` `:root`, dokumentiert in `DESIGN.md` | Werte nur über Custom Properties |
| Offline-Verhalten | `sw.js` | neue JS-/CSS-Datei in `ASSETS` eintragen |

## SCHLÜSSELFUNKTIONEN

| Symbol | Ort | Rolle |
|---|---|---|
| `isRelevant` | js/schedule.js | filtert Termine auf gewählten Restmüll-/Altpapier-Bezirk |
| `detailOf`, `shiftNote` | js/schedule.js | Zusatzzeile; Grund für `*` = Werktags-Feiertag derselben ISO-Woche |
| `renderNext`, `renderTypes`, `renderAgenda` | js/render-schedule.js | Hero, „Je Abfallart“, Terminliste |
| `buildIcs`, `foldIcsLine` | js/ics.js | `.ics` nach RFC 5545, CRLF, 75-Byte-Faltung |
| `loadState`, `saveState` | js/state.js | `localStorage`-Schlüssel `abfuhrkalender-blankenheim`, validiert beim Laden |
| `toItems` | tools/calendar/pdf-text.mjs | normalisiert pdf.js-Text auf Leserichtung (x) und Zeile (y nach oben) |
| `readGrid`, `readCells` | tools/calendar/grid.mjs | Raster und Zellen; prüft Wochentage gegen das Jahr |
| `classifyCell`, `readEntries` | tools/calendar/cell-entries.mjs | Zelltext → Termine, Feiertage, Hinweise |
| `readRestLegend`, `readPaperDistricts` | tools/calendar/districts.mjs, info-page.mjs | Ortschaft -> Bezirk aus Legende und Infotabelle |
| `serialize` | tools/calendar/data-file.mjs | schreibt die Datendatei deterministisch |
| `main`, `updateServiceWorker` | tools/extract-calendar.mjs | Ablauf der CLI, setzt `CACHE` auf Inhalts-Hash |

## KONVENTIONEN

- Kein Build, keine Laufzeit-Abhängigkeiten, kein Framework. `pdfjs-dist` ist nur Dev-Abhängigkeit des Skripts, Bun nur
  für die Tests.
- Module nach Zuständigkeit benannt, je Datei höchstens 250 Zeilen Code; keine Sammeldateien wie `utils` oder `helpers`.
- Datendatei ist ein ES-Modul mit festem Pfad `data/kalender.js`, damit die App ohne `fetch` auskommt.
- Datumswerte überall als ISO-String `YYYY-MM-DD`, verglichen per String, formatiert mit
  `Intl.DateTimeFormat('de-DE', { timeZone: 'UTC' })`.
- Typ-Schlüssel: `rest`, `bio`, `gelb`, `papier`, `gruengut`, `sondermuell`, `hinweis` (`topic` = Filter-Typ).
- Jahr und Blaue-Tonne-Bezirk nie hartkodieren: `calendar.year`, `calendar.blueBin`.
- `?datum=YYYY-MM-DD` überschreibt „heute“ – für Tests und Screenshots.
- UI-Texte auf Deutsch, Anrede „Sie“, sachlich ohne Werbesprache.
- Keine Code-Kommentare; einzige Ausnahme ist der Generiert-Kopf in `data/kalender.js`.

## ANTI-PATTERNS

- `pickups`, `holidays`, `villages` in `data/kalender.js` von Hand ändern – beim nächsten Extract weg.
- Den Rhythmus aus der Legende („ungerade KW“) übernehmen: maßgeblich sind die eingetragenen Termine
  (2027 widerspricht die Legende; das Skript warnt).
- Neue Abfallart nur in den Daten ergänzen: braucht `TYPES`, `LABELS`, `CHIP_LABELS` (`js/waste-types.js`), eine
  `--c-*`-Farbe (`css/tokens.css`) mit `[data-type]`-Regel (`css/controls.css`) und eine Regel in `classifyCell`.
- Farbige Seitenbalken oder Akzent-Outlines an Karten, Emoji-Icons, Glas- und Blur-Flächen (siehe `DESIGN.md`).
- `node_modules/`, `package.json`, `tools/` oder `tests/` auf den Webspace laden – nötig sind nur die App-Dateien.

## BEFEHLE

```bash
npm install                                   # pdf.js für das Skript
npm run serve                                 # http://localhost:8000
npm run extract -- "<URL oder Pfad>"          # schreibt data/kalender.js und CACHE in sw.js
npm run extract -- "<URL oder Pfad>" --dry-run
npm test                                      # bun test: App im Headless-Browser, Skript gegen PDF-Fixture
node --input-type=module --check < app.js     # Syntaxprüfung (ebenso sw.js, js/*.js, tools/**/*.mjs)
```

## NOTIZEN

- ES-Module brauchen HTTP; `file://` funktioniert nicht.
- Der Service Worker liefert aus dem Cache und aktualisiert im Hintergrund. Beim Entwickeln Cache umgehen
  (DevTools „Bypass for network“ oder Server mit `cache-control: no-store`). Nach Code-Änderungen `CACHE` in
  `sw.js` von Hand erhöhen; für Datenänderungen macht das das Skript.
- Die Kalenderseite ist im PDF um 90° gedreht, die Infoseite in die Gegenrichtung. `toItems` macht beide
  gleich: Monate laufen in x, Tage in y abwärts. Monat = Spalte der Tag-1-Wochentage, Tag = nächste Zeile.
- 1–2 Tageszellen pro Jahr werden nicht als Paar erkannt (Wochentag an Nachbartext geklebt, z. B.
  „Ende Saisonbio Do“). Harmlos; das Skript warnt erst unter Jahrestage − 10.
- Das Skript liest die bisherige `data/kalender.js` für Kontakte: im Repo-Wurzelverzeichnis aufrufen oder `--out` setzen.
- Auf dieser Maschine scheitern `curl` und `uv` an TLS (Firmen-Proxy); `fetch` in Node/Bun funktioniert.
- Headless-Tests: `innerText` in geschlossenen `<details>` ist leer, dort `textContent` lesen.

## PRÜFEN NACH ÄNDERUNGEN

- `npm test` muss grün sein (13 Tests).
- Skript: `--dry-run` gegen das Dezember-2026-PDF muss liefern: 166 Termine, 16 Feiertage, 19 Ortschaften,
  363 von 365 Tagen, Warnungen zu Ahrmühle, Feriendorf Ahrdorf und „ungerade KW“.
- App: `?datum=` vor, während und nach dem Jahr; Ahrmühle (fehlender Bezirk); alle Filter aus; 320 px ohne
  seitliches Scrollen; Hell- und Dunkelmodus; `.ics` mit CRLF und Zeilen ≤ 75 Byte.
