# MedPlaner

Medikamentenplan-Generator als statische Webseite: Medikamente verwalten, den vom Arzt oder
Apotheker vorgegebenen Einnahmeplan eintragen, Tages- und Wochenplan anzeigen und als PDF, CSV oder
ICS exportieren. Alle Daten bleiben im Browser. Nach dem ersten Laden auch offline nutzbar.

**Live:** https://ochtii.github.io/MedPlaner/

## Entwickeln

```sh
npm ci
npm run build
npm test
npm run test:e2e   # nach dem Build
```

Veröffentlicht wird ausschließlich über GitHub Actions (Push auf `main`).
Voraussetzung einmalig: Settings → Pages → Source → „GitHub Actions“.

Mehr zu Regeln und Aufbau: [CLAUDE.md](CLAUDE.md).

Die Schrift IBM Plex Sans steht unter der [SIL Open Font License](src/assets/fonts/LICENSE-IBM-Plex.txt).
