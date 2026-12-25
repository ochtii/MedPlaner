import pdfMake from 'pdfmake/build/pdfmake';
import regular from '../assets/fonts/IBMPlexSans-Regular.woff?url';
import semibold from '../assets/fonts/IBMPlexSans-SemiBold.woff?url';
import type { Generated } from '../domain/generated';
import type { Plan } from '../domain/types';
import { buildPdf, type PdfKind } from './pdf-doc';

async function base64(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Schrift fehlt');
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

let fonts: Promise<void> | null = null;

function loadFonts(): Promise<void> {
  fonts ??= (async () => {
    pdfMake.addVirtualFileSystem({ 'regular.woff': await base64(regular), 'semibold.woff': await base64(semibold) });
    pdfMake.addFonts({
      Plex: { normal: 'regular.woff', bold: 'semibold.woff', italics: 'regular.woff', bolditalics: 'semibold.woff' },
    });
    // Das PDF darf nichts aus dem Netz nachladen.
    pdfMake.setUrlAccessPolicy(() => false);
  })().catch((error) => {
    fonts = null;
    throw error;
  });
  return fonts;
}

export async function createPdf(g: Generated, plan: Plan, kind: PdfKind): Promise<Blob> {
  await loadFonts();
  return pdfMake.createPdf(buildPdf(g, plan, kind)).getBlob();
}
