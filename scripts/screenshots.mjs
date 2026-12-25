// Screenshots (hell/dunkel, Handy/Desktop) und PDF-Muster mit erfundenen Daten nach screenshots/.
// Vorher: npm run build
import { chromium, devices } from '@playwright/test';
import { preview } from 'vite';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';

mkdirSync('screenshots', { recursive: true });
const server = await preview({ preview: { port: 4180, strictPort: true } });
const url = 'http://localhost:4180/MedPlaner/';
const browser = await chromium.launch({ args: ['--lang=de-AT'], env: { ...process.env, LANG: 'de_AT.UTF-8', LANGUAGE: 'de_AT' } });

const stamp = '2026-05-01T08:00:00.000Z';
const med = (id, name, strength, unit, substance, form) => ({ id, name, substance, strength, unit, form, photo: null, barcode: '', note: '', archived: false, createdAt: stamp, updatedAt: stamp });
const entry = (id, medicationId, scheme, extra = {}) => ({ id, medicationId, kind: 'scheme', scheme, rhythm: { type: 'daily' }, endDate: null, asNeededText: '', fasting: false, withFood: false, hintText: '', intervalMinutes: null, manualTimes: {}, ...extra });
const backup = {
  app: 'medplaner', version: 1, exportedAt: stamp, scope: 'all',
  profiles: [{ id: 'demo', name: 'Erika Mustermann', createdAt: stamp, updatedAt: stamp }],
  medications: [
    med('a', 'Frühmorgen-Testin', '50', 'µg', 'Beispielin', 'Tablette'),
    med('b', 'Übungsprazol Müller', '20', 'mg', 'Musterazol', 'Kapsel'),
    med('c', 'Beispielsaft Süß', '10', 'ml', 'Demostoff', 'Saft'),
    med('d', 'Schmerzfrei-Muster', '500', 'mg', 'Testamol', 'Filmtablette'),
  ],
  plans: [{
    id: 'plan', profileId: 'demo', personName: 'Erika Mustermann', name: 'Dauermedikation',
    wake: { mode: 'perDay', time: '06:30', days: ['06:30', '06:30', '06:30', '06:30', '06:30', '08:00', '08:00'] },
    intervalMinutes: null,
    entries: [
      entry('1', 'a', '1', { fasting: true }),
      entry('2', 'b', '1-0-1', { withFood: true }),
      entry('3', 'c', '1-1-2-1', { hintText: 'vor Gebrauch schütteln' }),
      entry('4', 'd', '½', { rhythm: { type: 'weekdays', days: [0, 2, 4] }, manualTimes: { 0: '12:00' } }),
      entry('5', 'd', '', { kind: 'asNeeded', asNeededText: 'Bei Kopfschmerzen 1 Tablette, höchstens 3 am Tag' }),
    ],
    rules: [{ id: 'r', type: 'before', a: 'a', b: 'b', minutes: 60 }],
    createdAt: stamp, updatedAt: stamp,
  }],
};

const sizes = { handy: devices['iPhone 13'], desktop: { viewport: { width: 1360, height: 900 } } };
for (const [size, device] of Object.entries(sizes)) {
  for (const scheme of ['light', 'dark']) {
    const { defaultBrowserType: _, ...options } = device;
    const context = await browser.newContext({ ...options, colorScheme: scheme, locale: 'de-AT', deviceScaleFactor: size === 'handy' ? 2 : 1 });
    const page = await context.newPage();
    // NUR_SICHTBAR=1: nur der sichtbare Ausschnitt (zum Herzeigen).
    const shot = (name) => page.screenshot({ path: `screenshots/${size}-${scheme}-${name}.png`, fullPage: !process.env.NUR_SICHTBAR });
    await page.goto(url);
    await shot('leer');
    await page.goto(`${url}#/sicherung`);
    await page.locator('input[type=file]').setInputFiles({ name: 'demo.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
    await page.getByRole('button', { name: 'Ersetzen' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Ersetzen' }).click();
    await page.getByText('Import abgeschlossen.').waitFor();
    await page.getByRole('button', { name: 'Schließen' }).click();
    await shot('sicherung');
    await page.goto(`${url}#/plan/plan`);
    await page.getByLabel('Startdatum').fill('2026-06-01');
    await shot('plan');
    await page.goto(`${url}#/plan/plan/eintrag/3`);
    await shot('eintrag');
    await page.goto(`${url}#/plan/plan`);
    await page.getByLabel('Startdatum').fill('2026-06-01');
    await page.getByRole('button', { name: /Generieren/ }).click();
    await page.locator('.intakes').first().waitFor();
    await shot('tagesplan');
    await page.getByRole('button', { name: 'Wochenplan' }).click();
    await shot('wochenplan');
    if (size === 'desktop' && scheme === 'light') {
      for (const [button, file] of [['PDF: Wochenplan', 'woche'], [null, 'tage']]) {
        if (!button) await page.getByRole('button', { name: 'Tagesplan' }).click();
        const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button ?? 'PDF: alle Tagespläne' }).click()]);
        writeFileSync(`screenshots/${file}.pdf`, readFileSync(await download.path()));
      }
    }
    await page.goto(`${url}#/medikamente`);
    await shot('medikamente');
    await page.goto(`${url}#/medikament/a`);
    await shot('medikament');
    await context.close();
  }
}
await browser.close();
await new Promise((r) => server.httpServer.close(r));
process.exit(0);
