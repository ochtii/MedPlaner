import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  // Alles muss von der Seite selbst kommen.
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (url.protocol.startsWith('http') && url.hostname !== 'localhost') errors.push(`Fremde Anfrage: ${r.url()}`);
  });
  await page.goto('./');
});

test.afterEach(() => expect(errors).toEqual([]));

const noSideScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

async function newMedication(page: Page, name: string, strength: string) {
  await page.getByRole('link', { name: 'Neu anlegen' }).click();
  await page.getByLabel('Name (Pflicht)').fill(name);
  await page.getByLabel('Stärke').fill(strength);
  await page.getByRole('button', { name: 'Speichern und in den Plan' }).click();
}

async function createPlan(page: Page) {
  await page.getByRole('button', { name: 'Neuer Plan' }).click();
  await page.getByLabel('Aufstehen um').fill('06:30');
  await page.getByRole('link', { name: 'Medikament hinzufügen' }).click();
  await newMedication(page, 'Übungsmittel A', '5');
  await page.getByLabel('Einnahmeschema').fill('1-1-2-1');
  await expect(page.getByText('00:30')).toBeVisible();
  await expect(page.getByText('Folgetag')).toBeVisible();
  await page.getByRole('link', { name: 'Fertig' }).click();
  await page.getByRole('link', { name: 'Medikament hinzufügen' }).click();
  await newMedication(page, 'Testmittel B', '100');
  await page.getByLabel('Einnahmeschema').fill('1-0-1');
  await page.getByRole('link', { name: 'Fertig' }).click();

  await page.getByText('Abstände zwischen Medikamenten').click();
  await page.getByRole('button', { name: 'Regel hinzufügen' }).click();
  await expect(page.getByText('Übungsmittel A mindestens 1 Std. vor Testmittel B.')).toBeVisible();
}

test('Plan anlegen, generieren, anzeigen und exportieren', async ({ page }) => {
  await createPlan(page);
  await noSideScroll(page);
  await page.getByLabel('Startdatum').fill('2026-06-01');
  await page.getByRole('button', { name: 'Generieren' }).click();

  await expect(page.getByRole('heading', { name: 'Montag, 01.06.2026' })).toBeVisible();
  const day = page.locator('.intakes').first();
  await expect(day.locator('.time')).toHaveText(['06:30', '07:30', '12:30', '18:30', '22:30', '00:30']);
  await expect(day.getByText('Verschoben von 06:30')).toBeVisible();
  await expect(page.getByText('Berechnet aus deinen Angaben.')).toBeVisible();
  await noSideScroll(page);

  await page.getByRole('button', { name: 'Wochenplan' }).click();
  await expect(page.locator('.week-day')).toHaveCount(7);
  await noSideScroll(page);

  const download = async (name: string | RegExp) => {
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name }).click()]);
    return { name: file.suggestedFilename(), content: readFileSync(await file.path()) };
  };
  // Am Handy geht der Export über das Teilen-Menü, falls der Browser es anbietet: hier ausschalten.
  await page.evaluate(() => Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true }));
  const week = await download('PDF: Wochenplan');
  expect(week.content.subarray(0, 5).toString()).toBe('%PDF-');
  const csv = await download('CSV (Tabelle)');
  expect(csv.content.toString('utf8')).toContain('Übungsmittel A');
  const ics = await download('ICS (Kalender)');
  expect(ics.content.toString()).toContain('DTSTART;TZID=Europe/Vienna:20260601T063000');
  await page.getByRole('button', { name: 'Tagesplan' }).click();
  expect((await download('PDF: alle Tagespläne')).content.subarray(0, 5).toString()).toBe('%PDF-');

  // Änderung macht den Plan veraltet.
  await page.getByRole('link', { name: 'Plan bearbeiten' }).click();
  await page.getByLabel('Aufstehen um').fill('07:00');
  await expect(page.getByText('Der angezeigte Plan ist nicht mehr aktuell.')).toBeVisible();
  await page.getByRole('link', { name: 'Anzeigen' }).click();
  await expect(page.getByText('Dieser Plan ist nicht mehr aktuell.')).toBeVisible();
  await page.getByRole('button', { name: 'Neu generieren' }).click();
  await expect(page.getByText('Dieser Plan ist nicht mehr aktuell.')).toBeHidden();

  // Direkter Link und Neuladen
  await page.reload();
  await expect(page.locator('.intakes .time').first()).toHaveText('07:00');
});

test('Sicherung speichern, ersetzen, Fehler behalten den Stand', async ({ page }) => {
  await createPlan(page);
  await page.getByRole('link', { name: 'Sicherung' }).click();
  await expect(page.getByText('Noch nie gesichert.')).toBeVisible();
  await page.evaluate(() => Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true }));
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Sicherung speichern' }).click()]);
  const path = await file.path();
  await expect(page.getByText('Letzte Sicherung:')).toBeVisible();

  const input = page.locator('input[type=file]');
  await input.setInputFiles({ name: 'kaputt.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"medplaner"') });
  await expect(page.getByText('Das ist keine gültige JSON-Datei.')).toBeVisible();
  await input.setInputFiles(path);
  await expect(page.getByText('schon vorhanden 2')).toBeVisible();
  await page.getByRole('button', { name: 'Ersetzen' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Ersetzen' }).click();
  await expect(page.getByText('Import abgeschlossen.')).toBeVisible();
  await page.getByRole('link', { name: 'Pläne' }).click();
  await expect(page.getByText('Ich · 2 Einträge')).toBeVisible();
});

test('Medikamente: Warnung beim Löschen nennt Pläne, Profile trennen Pläne', async ({ page }) => {
  await createPlan(page);
  await page.getByRole('link', { name: 'Medikamente' }).click();
  await page.getByRole('link', { name: /Testmittel B/ }).click();
  await page.getByText('Weitere Optionen').click();
  await page.getByRole('button', { name: 'Löschen' }).click();
  await expect(page.getByRole('dialog')).toContainText('Mein Plan (Ich)');
  await page.getByRole('dialog').getByRole('button', { name: 'Abbrechen' }).click();

  await page.getByRole('link', { name: 'Profile verwalten' }).click();
  await page.getByLabel('Neues Profil').fill('Erika Muster');
  await page.getByRole('button', { name: 'Profil anlegen' }).click();
  await page.getByRole('link', { name: 'Pläne' }).first().click();
  await expect(page.getByText('Lege mit „Neuer Plan“')).toBeVisible();
});

test('Entfernten Eintrag wiederherstellen, spätere Änderungen bleiben', async ({ page }) => {
  await createPlan(page);
  await page.getByRole('link', { name: /Testmittel B/ }).click();
  await page.getByRole('button', { name: 'Aus Plan entfernen' }).click();
  await page.getByLabel('Planname').fill('Umbenannt');
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByRole('link', { name: /Testmittel B/ })).toBeVisible();
  await expect(page.getByLabel('Planname')).toHaveValue('Umbenannt');
});

test('Barcode aus Foto: bekannter Code öffnet das Medikament, unbekannter füllt ein neues Formular', async ({ page }) => {
  await page.getByRole('link', { name: 'Medikamente' }).click();
  const scan = async (fixture: string) => {
    await page.getByRole('link', { name: 'Barcode scannen' }).click();
    await page.getByRole('dialog').locator('input[type=file]').setInputFiles(`tests/fixtures/${fixture}.png`);
    await expect(page.getByRole('dialog')).toBeHidden();
  };
  for (const [fixture, code] of [
    ['code39', 'TEST-123'],
    ['code128', 'MED4711'],
    ['datamatrix', '9001234567896'],
  ]) {
    await scan(fixture!);
    await expect(page.getByLabel('Barcode')).toHaveValue(code!);
    await expect(page.getByLabel('Name (Pflicht)')).toHaveValue('');
    await page.getByRole('link', { name: 'Medikamente' }).first().click();
  }
  await scan('datamatrix');
  await page.getByLabel('Name (Pflicht)').fill('Scanmittel');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await scan('ean13');
  await expect(page.getByText('Bekannter Barcode: Scanmittel')).toBeVisible();
  await expect(page.getByLabel('Name (Pflicht)')).toHaveValue('Scanmittel');
});

test('Texterkennung schlägt vor und übernimmt erst nach Antippen', async ({ page }) => {
  await page.getByRole('link', { name: 'Medikamente' }).click();
  await page.getByRole('link', { name: 'Neu', exact: true }).click();
  await page.locator('input[type=file]').setInputFiles('tests/fixtures/packung.png');
  await page.getByRole('button', { name: 'Text erkennen' }).click();
  await expect(page.getByRole('button', { name: 'Name: Testamol' })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByLabel('Name (Pflicht)')).toHaveValue('');
  await page.getByRole('button', { name: 'Name: Testamol' }).click();
  await page.getByRole('button', { name: 'Stärke: 500 mg' }).click();
  await expect(page.getByLabel('Name (Pflicht)')).toHaveValue('Testamol');
  await expect(page.getByLabel('Stärke')).toHaveValue('500');
});

test('offline nutzbar nach dem ersten Laden', async ({ page, context, browserName }) => {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller)
      await new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }));
  });
  // Playwright-WebKit kann offline nicht zuverlässig mit Service Worker nachstellen.
  test.skip(browserName === 'webkit', 'Offline nur in Chromium prüfbar');
  await context.setOffline(true);
  await page.reload();
  await createPlan(page);
  await page.getByRole('button', { name: 'Generieren' }).click();
  await page.evaluate(() => Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true }));
  await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'PDF: alle Tagespläne' }).click()]);
  await page.getByRole('link', { name: 'Medikamente' }).click();
  await page.getByRole('link', { name: 'Neu', exact: true }).click();
  await page.locator('input[type=file]').setInputFiles('tests/fixtures/packung.png');
  await page.getByRole('button', { name: 'Text erkennen' }).click();
  await expect(page.getByRole('button', { name: 'Name: Testamol' })).toBeVisible({ timeout: 60_000 });
});
