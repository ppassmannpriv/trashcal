# DESIGN.md – Abfuhrkalender Blankenheim

Kleine, statische Bürger-App. Stilroute: neutrale Gebrauchsoberfläche, Systemschrift, keine Atmosphäre.
Die Recherche-Strecken des Greenfield-Prozesses (Lazyweb, StyleGallery, Bildentwürfe) wurden bewusst
ausgelassen: eine Seite, ein Zweck, Nutzer kennen die Abfallfarben aus dem Original-Kalender.

## 1. Farbrollen

| Rolle | Hell | Dunkel |
|---|---|---|
| `--bg` | `#f7f6f2` | `#131312` |
| `--surface` | `#ffffff` | `#1c1b19` |
| `--surface-2` | `#efede7` | `#272622` |
| `--ink` | `#1c1b19` | `#f1efe9` |
| `--ink-2` | `#57534b` | `#aba79d` |
| `--line` | `#e3e0d8` | `#34322d` |
| `--accent` (Links, Fokus, Primärknopf) | `#1d5a86` | `#86bce6` |
| `--on-accent` | `#ffffff` | `#0f1a22` |

Abfallarten (Punktfarbe angelehnt an das Original, Text bleibt immer `--ink`, Farbe nie allein bedeutungstragend):

| Art | Hell | Dunkel |
|---|---|---|
| Restmüll `--c-rest` | `#6e6e6e` | `#a3a3a3` |
| Biotonne `--c-bio` | `#8a4b16` | `#c98a52` |
| Gelbe Tonne/Sack `--c-gelb` | `#e8b800` | `#f4cd3a` |
| Altpapier `--c-papier` | `#2b62c4` | `#6f9cf0` |
| Grüngut `--c-gruengut` | `#3a8a3a` | `#6fbe6a` |
| Sondermüll `--c-sondermuell` | `#d02a20` | `#f0645a` |

## 2. Typografie

Systemschrift (`system-ui`). Leiter: Hero 44px / h1 32px / h2 25px / h3 20px / Text 16px / klein 14px (Größe plus Farbe `--ink-2`).
Ziffern überall, wo Daten stehen: `tabular-nums`.

## 3. Abstände und Formen

Skala 4 · 8 · 12 · 16 · 24 · 32 · 48 · 64 px. Radius: Flächen 14px, Steuerelemente 10px, Filter-Chips rund.
Gruppen werden durch Abstand getrennt, Zeilen durch 1px-Linien in `--line`. Keine Schatten außer `0 1px 2px` auf dem Hero.

## 4. Layout

Layout: mobil eine Spalte [Kopf → Ortswahl → Nächste Abholung → Je Abfallart → Alle Termine → Gut zu wissen];
ab 900px zwei Spalten (5fr / 7fr, max. 1120px): links [Ortswahl, Nächste Abholung, Je Abfallart, Gut zu wissen],
rechts [Alle Termine]; nichts klebt (sticky), die Seite scrollt als Ganzes; bei 320px kein seitliches Scrollen.

## 5. Bildschirm „Kalender“

- **Primäre Aktion:** Ort wählen (einzige prominente Fläche beim ersten Besuch). Danach ist die Seite zum Lesen da;
  „Zum Kalender hinzufügen (.ics)“ ist sekundär.
- **Prioritäten:** 1. Wann ist die nächste Abholung und was wird abgeholt. 2. Nächster Termin je Abfallart.
  3. Vollständige Terminliste, filterbar.
- **Bewusst weggelassen:** Monatsraster wie im Original (auf dem Handy unlesbar), Statistik-Kacheln, Feiertage als
  eigene Zeilen (sie erscheinen nur als Grund bei verschobenen Terminen), Kennzeichnung gerader/ungerader KW.
- **Pflichtinhalte:** alle Termine des Jahres je Bezirk; Ortschaft → Restmüll-/Altpapier-Bezirk; Verschiebungen (* im
  Original); Hinweise Saisonbio und Grüngutstelle; Sondermüll stationär und mobil mit Haltestellen und Zeiten;
  Grüngut-Anmeldung; Bereitstellung bis 6:00 Uhr; Kontakte; Quelle.
- **Bausteine:** Auswahlfeld, Bezirks-Aufklapper (`details`), Hero-Fläche, Zeilenliste, Filter-Chip (Umschalter mit
  `aria-pressed`), sekundärer Knopf, Text-Knopf, Aufklapper „Gut zu wissen“.

### Zustände

| Zustand | Entscheidet | Sichtbar | Nächste Aktion |
|---|---|---|---|
| Kein Ort gewählt | kein gespeicherter Ort | Hero fordert Ortswahl; Restmüll/Altpapier zeigen „Ort wählen“; Liste zeigt nur ortsunabhängige Termine | Ort wählen |
| Ort ohne Restmüll- oder Altpapier-Bezirk (2027: Ahrmühle, Feriendorf Ahrdorf) | Daten `rest: null` / `papier: null` | Bezirks-Aufklapper offen mit Hinweis; fehlende Abfallart ausgeblendet | Bezirk wählen |
| Vor dem Kalenderjahr | heute < erster Termin | Hero zeigt ersten Termin mit „In N Tagen“ | – |
| Laufendes Jahr | Termine ≥ heute vorhanden | Hero, Liste ab heute, nächster Tag hervorgehoben | Filtern, frühere einblenden |
| Jahr vorbei | keine Termine ≥ heute | Hero: „Alle Abfuhrtermine <Jahr> liegen zurück“; Liste leer mit Knopf „Frühere Termine einblenden“ | frühere einblenden |
| Alle Filter aus | keine Art aktiv | Liste: „Keine Abfallart ausgewählt“ | Filter einschalten |
| Ohne Speicher (privater Modus) | `localStorage` wirft | Hinweis unter der Ortswahl; App funktioniert, merkt sich nichts | – |
| Offline | Service Worker im Cache | identisch zu online | – |
| Ohne JavaScript | `noscript` | Hinweis mit Link zur Gemeinde-Website | Website öffnen |
