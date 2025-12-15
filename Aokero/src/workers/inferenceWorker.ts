import { runSrTile, runDenoise, runSharpen, runColorGuard } from '../pipeline';
import { RouterDecision, ModelEntry } from '../types';

self.onmessage = async (ev: MessageEvent) => {
  const { id, tile, config, model } = ev.data as { id: string; tile: ImageData; config: RouterDecision; model: ModelEntry | null };
  let result = tile;
  if (config.steps.includes('denoise_low')) {
    result = await runDenoise(result);
  }
  result = await runSrTile(result, config, model);
  if (config.steps.includes('sharpen_light')) {
    result = runSharpen(result);
  }
  if (config.steps.includes('color_guard')) {
    result = runColorGuard(result);
  }
  (self as any).postMessage({ id, tile: result }, [result.data.buffer]);
};
