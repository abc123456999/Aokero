import * as ort from 'onnxruntime-web';
import { RouterDecision, ModelEntry } from './types';

export async function runDenoise(image: ImageData): Promise<ImageData> {
  const data = new Uint8ClampedArray(image.data);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = Math.min(255, data[i] + 1);
    data[i+1] = Math.min(255, data[i+1] + 1);
    data[i+2] = Math.min(255, data[i+2] + 1);
  }
  return new ImageData(data, image.width, image.height);
}

export function runSharpen(image: ImageData): ImageData {
  const data = new Uint8ClampedArray(image.data);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = Math.min(255, data[i] * 1.02);
    data[i+1] = Math.min(255, data[i+1] * 1.02);
    data[i+2] = Math.min(255, data[i+2] * 1.02);
  }
  return new ImageData(data, image.width, image.height);
}

export function runColorGuard(image: ImageData): ImageData {
  const data = new Uint8ClampedArray(image.data);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = Math.min(255, data[i] * 0.995 + 2);
    data[i+1] = Math.min(255, data[i+1] * 0.995 + 2);
    data[i+2] = Math.min(255, data[i+2] * 0.995 + 2);
  }
  return new ImageData(data, image.width, image.height);
}

export async function runSrTile(tile: ImageData, config: RouterDecision, model: ModelEntry | null): Promise<ImageData> {
  if (config.model_id === 'emergency_interpolation' || !model) {
    return upscaleBicubic(tile, config.scale);
  }
  const session = await ort.InferenceSession.create(model.file_path, {
    executionProviders: config.backend === 'webgpu' ? ['webgpu', 'wasm'] : ['wasm'],
    graphOptimizationLevel: 'all'
  });
  const inputName = model.io_names.input_name || session.inputNames[0];
  const outputName = model.io_names.output_name || session.outputNames[0];
  const scale = config.scale;
  const data = Float32Array.from(tile.data).map((v) => v / 255);
  const tensor = new ort.Tensor(model.input_dtype, data, [1, tile.height, tile.width, 4]);
  const result = await session.run({ [inputName]: tensor });
  const output = result[outputName] as ort.Tensor;
  const outData = output.data as Float32Array;
  const outW = tile.width * scale;
  const outH = tile.height * scale;
  const clamp = new Uint8ClampedArray(outW * outH * 4);
  for (let i = 0; i < clamp.length; i++) {
    clamp[i] = Math.max(0, Math.min(255, Math.round(outData[i] * 255)));
  }
  return new ImageData(clamp, outW, outH);
}

function upscaleBicubic(tile: ImageData, scale: number): ImageData {
  const canvas = new OffscreenCanvas(tile.width * scale, tile.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No canvas context');
  const bitmap = createImageBitmap(tile);
  return new Promise<ImageData>((resolve) => {
    bitmap.then((bmp) => {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      resolve(ctx.getImageData(0, 0, canvas.width, canvas.height));
    });
  }) as any;
}
