# MedPlaner

Statische Web-App (Deutsch) für GitHub Pages: Medikamente verwalten, den vom Arzt oder Apotheker
vorgegebenen Einnahmeplan eintragen, Tages- und Wochenplan anzeigen und exportieren (PDF, CSV, ICS),
Sicherung als JSON. Live: https://ochtii.github.io/MedPlaner/

## Nicht einbauen
- Erinnerungen, Benachrichtigungen, Abhaken von Einnahmen
- Aktiv/Inaktiv-Status für Pläne
- Schlafenszeit, Zeiten zusammenlegen, „heute später aufgestanden“
- Konto, Login, Server, Cloud-Abgleich, Tracking
- Dosierungsempfehlungen oder automatische Wechselwirkungs-Prüfung

## Cloud-Umgebung
- Frischer Klon: `npm ci && npm run build && npm test`
- Die Umgebung kann jederzeit neu aufgesetzt werden: oft committen und pushen.
- Netzwerk evtl. eingeschränkt: Pakete nur über npm. Chromium ist vorinstalliert
  (`playwright install` nicht ausführen). WebKit gibt es dort nicht, es läuft in GitHub Actions.
- Der Nutzer arbeitet meist am Handy und hat keinen Zugriff auf localhost. Zwischenstände als Screenshots.

## Befehle
| Zweck | Befehl |
|---|---|
| Installieren | `npm ci` |
| Entwickeln | `npm run dev` |
| Typprüfung und Build | `npm run build` |
| Unit-Tests | `npm test` |
| Browser-Tests (nach Build) | `npm run test:e2e` (`E2E_WEBKIT=1` zusätzlich WebKit) |
| Screenshots und PDF-Muster | `npm run screenshots` (nach `screenshots/`) |

## Veröffentlichung
Push auf `main` startet `.github/workflows/deploy.yml`: Tests, Build, Browser-Tests (Chromium und
WebKit), dann GitHub Pages. Bei Fehlern wird nicht veröffentlicht. In GitHub muss einmalig
Settings → Pages → Source = „GitHub Actions“ gesetzt sein. Nie von Hand veröffentlichen.
Nach jeder Veröffentlichung den Actions-Lauf prüfen und den Live-Link nennen.

## Architektur
React + TypeScript + Vite, IndexedDB (`idb`), eigener Hash-Router (direkte Links ohne Server),
eigener Service Worker. Keine CDNs oder APIs: Schrift, WASM und OCR-Daten liegen im Build.

```
src/domain/  reine Berechnung ohne Oberfläche (Datum, Zeitzone, Schema, Rhythmus, Plan, Abstände)
src/data/    IndexedDB, Sicherung/Import
src/export/  PDF, CSV, ICS
src/scan/    Barcode, Texterkennung, Fotos
src/ui/      Bausteine, Router, Designsystem (styles.css)
src/views/   Seiten
tests/unit/  Vitest      tests/e2e/  Playwright
scripts/     Assets, Service-Worker-Vorlage, Icons, Screenshots
```
`scripts/sw-template.js` wird beim Build zu `dist/sw.js`. `public/vendor/` wird erzeugt.

## Datenmodell und Migrationen
Typen in `src/domain/types.ts`. Stores: `medications`, `profiles`, `plans` (Einträge und Regeln
im Plan), `generated` (erzeugter Plan je Plan, ableitbar), `meta`.
- Schema ändern: `DB_VERSION` in `src/data/db.ts` erhöhen und im `upgrade` eine Stufe ergänzen.
  Bestehende Daten nie verwerfen.
- Sicherungsformat ändern: `BACKUP_VERSION` erhöhen, ältere Versionen in `src/data/backup.ts`
  weiterhin lesen, Rundlauf-Test ergänzen.

## Zeit- und Abstandsregeln (verbindlich)
- Lokale Uhrzeiten in Europe/Vienna, eigene Sommerzeit-Rechnung (`src/domain/time.ts`),
  nie die Zeitzone des Rechners benutzen.
- Abstand = 24 h / Anzahl der Stellen im Schema, Beginn bei der Aufstehzeit. Eine 0 belegt ihre
  Zeit, es gibt dort aber keine Einnahme. Halbe Mengen (0,5 und ½) erlaubt.
- Bei Aufstehzeit 06:30: `1-1` → 06:30, 18:30; `1-0-1` → 06:30, 22:30; `1-1-1` → 06:30, 14:30,
  22:30; `1-1-2-1` → 06:30, 12:30, 18:30 (2 Stück), 00:30 am Folgetag.
- Einnahmen nach Mitternacht gehören zum Plantag, an dem sie begonnen haben (dort am Ende, als
  Folgetag markiert). CSV und ICS verwenden das echte Datum.
- Abstand (pro Plan und pro Eintrag) und einzelne Uhrzeiten sind von Hand änderbar, werden
  gekennzeichnet und sind zurücksetzbar. Manuelle Zeiten nie automatisch verschieben.
- Regeln: „A mind. X min vor B“ (B rückt), „A mind. X min nach B“ (A rückt), „Mindestabstand X
  zwischen A und B“ (das zweitgenannte rückt). Nur die betroffene Einnahme rückt.
  Beispiel: A 60 min vor B, beide 06:30 → A 06:30, B 07:30.
- Dieselbe Einnahmegelegenheit bei Vor/Nach-Regeln: falsche Reihenfolge bis max(X, 120 min).
- Kreise erkennen, keine Endlosschleifen, nie über die nächste Aufstehzeit hinaus verschieben.
  Nicht Einhaltbares deutlich anzeigen (Medikamente, Tag, Abstand).
- Hinweis, wenn verschiedene Aufstehzeiten, Zeitumstellung oder Verschiebungen zwei Einnahmen
  desselben Eintrags enger zusammenbringen als sein Abstand.
- Nie Mengen ändern, Einnahmen weglassen oder zusammenlegen. Jede Verschiebung anzeigen.

## Designregeln
Ruhig, sachlich, wie ein Werkzeug aus der Apotheke. Uhrzeiten sind das wichtigste Element.
Werte nur aus den Variablen in `src/ui/styles.css`. IBM Plex Sans, gleich breite Ziffern.
Listen und feine Linien statt Karten. Hell und dunkel. Eine gedeckte Akzentfarbe, Warnfarben nur
für Warnungen, Warnungen immer mit Text/Icon. Tippflächen ≥ 44 px. Nur Lucide-Icons.
Verboten: Verläufe, Glas, Leuchten, Emojis als Icons, große Rundungen, Schatten überall,
Werbesprüche, Deko-Statistiken, Hero-Bereich, sinnlose Animationen. Eine Hauptaktion pro Ansicht.
Unterstützt: iPhone X (iOS 16 Safari), iOS 26, Android, Desktop. Kein CSS-Nesting, kein `color-mix`.

## Datenschutz
Daten bleiben nur im Browser. Nie echte Gesundheitsdaten ins Repo, nur erfundene Testdaten.

## Arbeitsweise
Berechnung getrennt von der Oberfläche halten. Tests bei jeder Regeländerung. Kleine Commits,
nach jedem Abschnitt pushen. Nach jeder Veröffentlichung den Live-Link nennen.

## Aktueller Stand und offene Punkte
- Alle geplanten Funktionen sind gebaut; Unit- und Browser-Tests laufen (Chromium lokal, WebKit in Actions).
- Nur auf echten Geräten prüfbar: Kamera-Scan, Teilen/Speichern der Dateien am iPhone, Home-Bildschirm,
  Offline-Texterkennung in Safari, ICS-Import, Ausdruck.
