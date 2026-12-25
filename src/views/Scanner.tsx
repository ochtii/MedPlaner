/** Barcode per Kamera oder aus einem Foto. Ohne Kamera-Freigabe bleibt alles von Hand eingebbar. */
import { useEffect, useRef, useState } from 'react';
import { Camera, ImageUp } from 'lucide-react';
import { ErrorText, Modal } from '../ui/components';
import { imageData, loadImage, toCanvas } from '../scan/image';

export function Scanner({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [status, setStatus] = useState('Kamera wird gestartet …');
  const found = useRef(false);

  const report = (code: string | null) => {
    if (code === null) {
      setMessage('Der Code enthält keine erkennbare Produktnummer. Es wird nichts gespeichert, bitte von Hand eingeben.');
      return;
    }
    if (found.current) return;
    found.current = true;
    onCode(code);
  };

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer = 0;
    let closed = false;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('unsupported');
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        if (closed) return stream.getTracks().forEach((t) => t.stop());
        const element = video.current!;
        element.srcObject = stream;
        await element.play();
        const { decode } = await import('../scan/barcode');
        setStatus('Barcode vor die Kamera halten.');
        const tick = async () => {
          if (closed || found.current) return;
          try {
            if (element.videoWidth) {
              const result = await decode(imageData(toCanvas(element, element.videoWidth, element.videoHeight, 1280)));
              if (!closed && result.found) report(result.code);
            }
          } catch {
            setMessage('Die Barcode-Erkennung ließ sich nicht starten.');
            return;
          }
          timer = window.setTimeout(tick, 250);
        };
        void tick();
      } catch {
        setStatus('');
        setMessage('Keine Kamera verfügbar oder nicht freigegeben. Du kannst ein Foto wählen oder den Code eintippen.');
      }
    })();
    return () => {
      closed = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const fromFile = async (file: File) => {
    setMessage(null);
    try {
      const { decode } = await import('../scan/barcode');
      const img = await loadImage(file);
      // Erst verkleinert (schnell, robust), dann in voller Größe.
      for (const max of [1600, 3200]) {
        const result = await decode(imageData(toCanvas(img, img.naturalWidth, img.naturalHeight, max)));
        if (result.found) return report(result.code);
      }
      setMessage('Auf dem Foto wurde kein Barcode gefunden. Näher heran und gerade fotografieren hilft.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Das Foto ließ sich nicht lesen.');
    }
  };

  return (
    <Modal label="Barcode scannen" onClose={onClose}>
      <div className="stack">
        <h2>
          <Camera size={20} aria-hidden /> Barcode scannen
        </h2>
        <video ref={video} playsInline muted aria-label="Kamerabild" />
        <p className="muted small" aria-live="polite">
          {status}
        </p>
        {message && <ErrorText>{message}</ErrorText>}
        <div className="row between">
          <label className="btn">
            <ImageUp size={18} aria-hidden /> Aus Foto lesen
            <input
              className="sr-only"
              type="file"
              accept="image/*"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void fromFile(file);
              }}
            />
          </label>
          <button type="button" className="btn quiet" onClick={onClose}>
            Abbrechen
          </button>
        </div>
      </div>
    </Modal>
  );
}
