/** Fotos laden und verkleinern. Über <img>, damit die EXIF-Drehung berücksichtigt wird. */
export function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Dieses Bild kann nicht geöffnet werden. Bitte ein JPEG oder PNG wählen.'));
    };
    img.src = url;
  });
}

export function toCanvas(source: CanvasImageSource, width: number, height: number, max: number): HTMLCanvasElement {
  const scale = Math.min(1, max / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export const imageData = (canvas: HTMLCanvasElement): ImageData =>
  canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);

export async function shrinkPhoto(file: Blob): Promise<string> {
  const img = await loadImage(file);
  return toCanvas(img, img.naturalWidth, img.naturalHeight, 640).toDataURL('image/jpeg', 0.8);
}
