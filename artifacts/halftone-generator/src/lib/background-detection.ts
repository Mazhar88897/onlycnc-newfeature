import type { BackgroundMask } from './background-mask';

export interface DetectionProgress {
  message: string;
  percent?: number;
}

/** Inference runs off the UI thread. Image pixels never leave the browser. */
export function detectBackground(
  pixels: ImageData,
  onProgress: (progress: DetectionProgress) => void,
  signal: AbortSignal,
): Promise<BackgroundMask> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(new DOMException('Cancelled', 'AbortError')); return; }
    const worker = new Worker(new URL('../workers/background-removal.worker.ts', import.meta.url), { type: 'module' });
    const cleanup = () => { worker.terminate(); signal.removeEventListener('abort', abort); };
    const abort = () => { cleanup(); reject(new DOMException('Cancelled', 'AbortError')); };
    signal.addEventListener('abort', abort, { once: true });
    worker.onerror = () => {
      cleanup();
      reject(new Error('Automatic detection could not start. Try again, or select the background manually using the Remove brush.'));
    };
    worker.onmessage = (event) => {
      const message = event.data;
      if (message.type === 'progress') onProgress(message.progress);
      if (message.type === 'result') {
        cleanup();
        resolve({ width: message.width, height: message.height, data: new Uint8ClampedArray(message.data) });
      }
      if (message.type === 'error') { cleanup(); reject(new Error(message.error)); }
    };
    onProgress({ message: 'Loading background detector. The first use downloads a model; your photo stays on this device.' });
    // Copy rather than detach the editor's pixels.
    const data = pixels.data.slice();
    worker.postMessage({ width: pixels.width, height: pixels.height, data: data.buffer }, [data.buffer]);
  });
}
