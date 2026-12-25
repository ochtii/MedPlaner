/** Datei anbieten: am Handy über das Teilen-Menü (zuverlässig auch vom Home-Bildschirm), sonst Download. */
export async function deliver(blob: Blob, filename: string): Promise<void> {
  const file = new File([blob], filename, { type: blob.type });
  const touch = window.matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') throw error;
      // Teilen nicht erlaubt: normaler Download.
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export const fileName = (...parts: string[]): string =>
  parts
    .join('_')
    .replace(/[^\p{L}\p{N}._-]+/gu, '-')
    .slice(0, 80);
