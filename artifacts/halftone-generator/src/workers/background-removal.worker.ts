import { env, pipeline, RawImage } from '@huggingface/transformers';

// Single-threaded WASM works in the proxied preview without cross-origin isolation.
env.allowLocalModels = false;

self.onmessage = async (event: MessageEvent<{ width: number; height: number; data: ArrayBuffer }>) => {
  try {
    const wasm = env.backends.onnx.wasm;
    if (!wasm) throw new Error('WebAssembly inference is not supported in this browser.');
    wasm.numThreads = 1;
    wasm.proxy = false;
    const remover = await pipeline('background-removal', 'onnx-community/ormbg-ONNX', {
      device: 'wasm',
      dtype: 'uint8',
      progress_callback: (progress) => {
        if (progress.status === 'progress') {
          self.postMessage({ type: 'progress', progress: {
            message: 'Downloading background detector. Your photo stays on this device.',
            percent: Math.round(progress.progress),
          } });
        } else if (progress.status === 'ready') {
          self.postMessage({ type: 'progress', progress: { message: 'Finding the subject and background…' } });
        }
      },
    });
    self.postMessage({ type: 'progress', progress: { message: 'Finding the subject and background…' } });
    const { width, height, data } = event.data;
    const input = new RawImage(new Uint8ClampedArray(data), width, height, 4);
    const [output] = await remover([input]);
    if (!output || output.channels !== 4 || output.width !== width || output.height !== height) {
      throw new Error('The background detector returned an invalid selection.');
    }
    const mask = new Uint8ClampedArray(width * height);
    for (let i = 0; i < mask.length; i++) mask[i] = 255 - output.data[i * 4 + 3]!;
    self.postMessage({ type: 'result', width, height, data: mask.buffer }, { transfer: [mask.buffer] });
    await remover.dispose();
  } catch {
    self.postMessage({
      type: 'error',
      error: 'Automatic detection failed. Check your connection and try again, or use the Remove and Restore brushes to select the background manually.',
    });
  }
};
