# Personal-TV (`v1.7.10`)

Dein persönliches **14-Tage TV-Programm** (heute + die kommenden 14 Tage) + **ARD & ZDF Mediathek** als schnelle, installierbare Web-App (PWA) für iPhone & Desktop.

## Enthalten
- **Klassisches deutsches Free-TV:** Das Erste, ZDF, RTL, SAT.1, ProSieben, VOX, Kabel Eins, RTLZWEI, ARTE, 3sat, ZDFneo, ONE, NITRO, ProSieben MAXX, DMAX, SPORT1, Eurosport 1, WDR, NDR, BR, n-tv.
- **ARD & ZDF Mediathek (v1.7.0):** Vollständige, von Netflix & lokalen Sendern unabhängige Mediathek mit Live-Suche über >200.000 Sendungen (Das Erste, ARD-Dritte, ZDF, ZDFneo, ZDFinfo, ARTE, 3sat, KiKA, PHOENIX), Profi-Filtern (Anbieter, Einzelsender, Suchbereich, Laufzeit, Zeitraum, Sortierung), Themen-Welten, Karten-/Listenansicht & eingebautem HD-Player.
- **Sky Bundesliga & DAZN:** Komplettes Live-EPG + alle 1. Bundesliga-Spiele der nächsten 14 Tage mit Vereinswappen & Sender-Badge.
- **Champions League & Amazon Prime (nur Fußball):** Alle UEFA Champions League Spiele der nächsten 14 Tage inkl. Hervorhebung des exklusiven **Amazon Prime Video Dienstags-Topspiels**.
- **Netflix Deutschland:** Offizielle Top 10 Filme & Top 10 Serien für Deutschland (Netflix Tudum Feed) mit Direktlink & Merkliste.
- **Variante 3 Kurator-Features:** 14-Tage-Stichwort-Radar (Themen-Abos), 15-Tage-Volltextsuche, Karten-/Zeitlisten-Ansicht, Lieblingssender-Konfigurator, Merkliste mit `.ics`-Kalenderexport, Dark/Light Mode.

## Lokal starten
```bash
npm run fetch-data   # Live-Daten aktualisieren (Free-TV EPG, OpenLigaDB Fußball, Netflix DE)
npm run build        # Build & Versionsnummer prüfen
npm run serve        # Lokalen Server auf http://localhost:4173 starten
```

## Automatisches tägliches Update (GitHub Pages)
Der Workflow `.github/workflows/update-epg.yml` aktualisiert die Daten in `data/` täglich automatisch um 05:00 Uhr MEZ (04:00 UTC) und pusht sie ins Repository.
