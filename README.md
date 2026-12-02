# Abfuhrkalender – Gemeinde Blankenheim

Mobilfreundliche Ansicht des Abfuhrkalenders der Gemeinde Blankenheim: Ort wählen, dann stehen der nächste
Abholtermin, der nächste Termin je Abfallart und alle Termine des eigenen Bezirks auf einer Seite. Termine lassen
sich als `.ics`-Datei in die Kalender-App übernehmen (Erinnerung am Vorabend um 18 Uhr). Nach dem ersten Aufruf
funktioniert die Seite auch offline und lässt sich auf dem Handy zum Homescreen hinzufügen.

Die Daten kommen aus dem Bürger-Magazin „Meine Gemeinde“, das den Kalender jedes Jahr in der Dezember-Ausgabe
abdruckt. Ein Skript liest sie aus dem PDF und schreibt `data/kalender.js`.

## Starten

Die App ist eine statische Seite ohne Build-Schritt. Sie braucht einen Webserver, weil sie ES-Module lädt
(ein Doppelklick auf `index.html` reicht nicht):

```sh
npm run serve        # entspricht: python3 -m http.server 8000
```

Dann <http://localhost:8000> öffnen. Mit `?datum=2027-03-15` lässt sich ein anderes „heute“ simulieren.

## Testen

```sh
npm test             # braucht Bun: App im Headless-Browser, Skript gegen einen PDF-Ausschnitt in tests/fixtures/
```

## Veröffentlichen

Den Ordner auf einen statischen Hoster legen (GitHub Pages, Netlify, eigener Webspace). Nötig sind nur
`index.html`, `app.js`, `js/`, `css/`, `sw.js`, `manifest.webmanifest`, `data/` und `icons/`.
Offline-Modus und „Zum Homescreen hinzufügen“ funktionieren nur über HTTPS.

## Neuer Kalender (einmal im Jahr)

Voraussetzung: Node.js 18 oder neuer (oder Bun).

```sh
npm install                                   # einmalig, installiert pdf.js
npm run extract -- "<URL oder Pfad zum PDF>"  # z. B. die Dezember-Ausgabe von „Meine Gemeinde“
```

Das Skript findet die Kalenderseite selbst, prüft jeden Wochentag gegen das Jahr, schreibt `data/kalender.js`
und erhöht die Cache-Version in `sw.js`, damit installierte Apps die neuen Daten laden. Danach:

1. **Hinweise am Ende der Ausgabe lesen.** Punkte mit „PRÜFEN“ brauchen einen Blick ins PDF.
2. **Kontakte prüfen.** Telefonnummern und AWZ-Öffnungszeiten stehen zu unregelmäßig im PDF; das Skript übernimmt
   sie aus der bisherigen `data/kalender.js`. Abweichungen dort von Hand ändern (nur im Block `contacts`).
3. **Feste Texte prüfen**, die nicht aus dem PDF kommen: Bereitstellung bis 6:00 Uhr (`index.html`,
   `js/render-schedule.js`) und die Grüngut-Regeln samt Entsorger in `renderInfo` (`js/render-info.js`).
4. **Ansehen:** `npm run serve`, dann z. B. `http://localhost:8000/?datum=2028-01-10` und ein paar Orte durchklicken.
5. Hochladen.

Optionen: `--dry-run` wertet nur aus und schreibt nichts, `--source-url <URL>` setzt den Quell-Link, wenn eine
lokale Datei übergeben wird, `--out <Datei>` ändert das Ziel.

### Was das Skript liest

| Aus dem PDF | Quelle |
|---|---|
| Alle Termine (Restmüll, Bio, Gelb, Altpapier, Grüngut, Sondermüll), Verschiebungen (`*`), Hinweise wie „Beginn Saisonbio“ | Kalenderseite |
| Feiertage (für „verschoben wegen …“) | Kalenderseite |
| Ortschaften je Restmüll-Bezirk | Legende unter dem Kalender |
| Ortschaften je Altpapier-Bezirk, Bezirk mit Blauer Tonne | Tabelle „Bezirkseinteilung Papiersammlung“ |
| Haltestellen und Zeiten des Schadstoffmobils, Ort und Zeit der stationären Sondermüllsammlung | Infoseite |
| Kontakte und AWZ-Öffnungszeiten | **nicht** – aus der bisherigen Datei übernommen |

### Wenn das Skript abbricht

Das Skript schreibt nichts, solange etwas nicht eindeutig ist, und nennt den Grund:

- **„Unbekannte Einträge im Kalender“** – ein neuer Feiertag oder Hinweistext. Den Text in
  `tools/calendar/cell-entries.mjs` unter `HOLIDAYS` (Feiertag) oder `NOTES` (Hinweis mit Abfallart) ergänzen.
- **„Erwartet 12 Monatsspalten“ / „Wochentage passen nicht zum Jahr“** – das Layout hat sich grundlegend geändert.
  Dann `readGrid` und `readCells` in `tools/calendar/grid.mjs` anpassen.
- **Download fehlgeschlagen** – PDF im Browser herunterladen und den Dateipfad übergeben (mit `--source-url`).

## Daten

`data/kalender.js` exportiert `calendar` mit `year`, `source`, `blueBin` (Altpapier-Bezirk mit Blauer Tonne),
`villages` (Ortschaft → `rest`/`papier`, `null` wenn der Kalender keinen Bezirk nennt), `pickups`, `holidays`,
`hazardousWaste` und `contacts`. `shifted: true` entspricht dem `*` im gedruckten Kalender.

Auffälligkeiten im Kalender 2027 (das Skript meldet solche Fälle automatisch):

- Für **Ahrmühle** und **Feriendorf Ahrdorf** nennt der Kalender keinen Restmüll-Bezirk; die App fragt ihn ab.
- Die Legende sagt „Abfuhr ungerade KW“, die eingetragenen Restmüll-Termine liegen aber in geraden Kalenderwochen.
  Die App folgt den eingetragenen Terminen.

## Dateien

| Datei | Inhalt |
|---|---|
| `index.html`, `app.js` | Seite und Verdrahtung |
| `js/` | App-Logik: Datumswerte, Zustand, Terminauswahl, Darstellung, `.ics`-Export |
| `css/` | Styles, in der Reihenfolge der Links in `index.html` |
| `data/kalender.js` | Erzeugte Daten des aktuellen Jahres |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline-Modus und Homescreen |
| `tools/extract-calendar.mjs`, `tools/calendar/` | Extraktionsskript und seine Module |
| `tests/` | Tests für App und Skript, PDF-Ausschnitt als Fixture |
| `DESIGN.md` | Farben, Typografie, Layout und Zustände der Oberfläche |
| `AGENTS.md` | Hinweise für Coding-Agenten |
