# PROJEKT-WISSENSBASIS

**Erstellt:** 2026-12-02
**Commit/Branch:** – (das Verzeichnis ist kein Git-Repository)

## ÜBERBLICK

Statische, mobilfreundliche Web-App für den Abfuhrkalender der Gemeinde Blankenheim (HTML, CSS, Vanilla-JS als
ES-Module, kein Build) plus Node-Skript mit pdf.js, das die Daten jährlich aus dem PDF des Bürger-Magazins
„Meine Gemeinde“ extrahiert.

## STRUKTUR

```
trashcal/
├── index.html, styles.css, app.js   # die komplette App, eine Seite
├── data/kalender.js                 # GENERIERT: export const calendar (aktuelles Jahr)
├── tools/extract-calendar.mjs       # PDF -> data/kalender.js, setzt CACHE in sw.js
├── sw.js                            # Service Worker, stale-while-revalidate
├── manifest.webmanifest, icons/     # PWA (Homescreen)
└── DESIGN.md                        # Farbrollen, Typo-Leiter, Brief, Layout, Zustandstabelle
```

## WO SUCHEN

| Aufgabe | Ort | Hinweis |
|---|---|---|
| Termine, Feiertage, Bezirke aktualisieren | `npm run extract -- <PDF>` | nie von Hand in `data/kalender.js` |
| Kontakte, AWZ-Öffnungszeiten | `data/kalender.js` → `contacts` | einziger handgepflegter Block, wird übernommen |
| Neuer Feiertag oder Hinweistext im PDF | `tools/extract-calendar.mjs` → `HOLIDAYS`, `NOTES` | sonst bricht das Skript ab |
| PDF-Layout hat sich geändert | `readGrid`, `readCells`, `readPaperDistricts`, `readStationary` | siehe Notizen zu Koordinaten |
| Beschriftung der Abfallarten | `app.js` → `LABELS`, `CHIP_LABELS`, `detailOf` | |
| Infotexte (Grüngut, Sondermüll, Kontakt) | `app.js` → `renderInfo` | Grüngut-Regeln sind feste Prosa |
| Bereitstellung bis 6:00 Uhr | `index.html` (Aufklapper) und `renderNext` in `app.js` | feste Prosa |
| Farben, Abstände, Radien | `styles.css` `:root`, dokumentiert in `DESIGN.md` | Werte nur über Custom Properties |
| Offline-Verhalten | `sw.js` | |

## SCHLÜSSELFUNKTIONEN

| Symbol | Ort | Rolle |
|---|---|---|
| `isRelevant` | app.js | filtert Termine auf gewählten Restmüll-/Altpapier-Bezirk |
| `detailOf`, `shiftNote` | app.js | Zusatzzeile; Grund für `*` = Werktags-Feiertag derselben ISO-Woche |
| `renderNext`, `renderTypes`, `renderAgenda` | app.js | Hero, „Je Abfallart“, Terminliste |
| `buildIcs`, `foldIcsLine` | app.js | `.ics` nach RFC 5545, CRLF, 75-Byte-Faltung |
| `loadState`, `saveState` | app.js | `localStorage`-Schlüssel `abfuhrkalender-blankenheim`, validiert beim Laden |
| `toItems` | tools/ | normalisiert pdf.js-Text auf Leserichtung (x) und Zeile (y nach oben) |
| `readGrid`, `readCells`, `classifyCell` | tools/ | Raster, Zellen, Einträge; prüft Wochentage gegen das Jahr |
| `readRestLegend`, `readPaperDistricts` | tools/ | Ortschaft -> Bezirk aus Legende und Infotabelle |
| `serialize`, `updateServiceWorker` | tools/ | schreibt die Datendatei deterministisch, setzt `CACHE` auf Inhalts-Hash |

## KONVENTIONEN

- Kein Build, keine Laufzeit-Abhängigkeiten, kein Framework. `pdfjs-dist` ist nur Dev-Abhängigkeit des Skripts.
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
- Neue Abfallart nur in den Daten ergänzen: braucht `TYPES`, `LABELS`, `CHIP_LABELS`, eine `--c-*`-Farbe mit
  `[data-type]`-Regel in `styles.css` und eine Regel in `classifyCell`.
- Farbige Seitenbalken oder Akzent-Outlines an Karten, Emoji-Icons, Glas- und Blur-Flächen (siehe `DESIGN.md`).
- `node_modules/`, `package.json` oder `tools/` auf den Webspace laden – nötig sind nur die App-Dateien.

## BEFEHLE

```bash
npm install                                   # pdf.js für das Skript
npm run serve                                 # http://localhost:8000
npm run extract -- "<URL oder Pfad>"          # schreibt data/kalender.js und CACHE in sw.js
npm run extract -- "<URL oder Pfad>" --dry-run
node --input-type=module --check < app.js     # Syntaxprüfung (ebenso sw.js, tools/*.mjs)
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

- Skript: `--dry-run` gegen das Dezember-2026-PDF muss liefern: 166 Termine, 16 Feiertage, 19 Ortschaften,
  363 von 365 Tagen, Warnungen zu Ahrmühle, Feriendorf Ahrdorf und „ungerade KW“.
- App: `?datum=` vor, während und nach dem Jahr; Ahrmühle (fehlender Bezirk); alle Filter aus; 320 px ohne
  seitliches Scrollen; Hell- und Dunkelmodus; `.ics` mit CRLF und Zeilen ≤ 75 Byte.
