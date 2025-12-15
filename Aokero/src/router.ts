import { BenchmarkResult, CapabilityProfile, ContentProfile, ModelEntry, RouterDecision } from './types';
import { productPresets } from './config';

interface RouterParams {
  content: ContentProfile;
  capability: CapabilityProfile;
  benchmark: BenchmarkResult;
  registry: ModelEntry[];
  mode: 'auto' | 'ultra' | 'essential';
  requestedScale: 'auto' | 2 | 4;
  priority: 'quality' | 'balanced' | 'fast';
  image: { width: number; height: number };
}

function memoryRisk(image: { width: number; height: number }, tile: number, scale: number, cap: CapabilityProfile): 'low' | 'medium' | 'high' {
  const pixels = tile * tile * scale * scale * 4;
  const bytes = pixels * 4;
  const total = bytes / (1024 * 1024);
  if (total > cap.estimatedMemoryMB * 0.2) return 'high';
  if (total > cap.estimatedMemoryMB * 0.1) return 'medium';
  return 'low';
}

export function chooseModel(registry: ModelEntry[], content: ContentProfile, backend: string, scale: 2 | 4, priority: 'quality' | 'balanced' | 'fast'): ModelEntry {
  const candidates = registry.filter((m) => m.backend_supported.includes(backend as any) && m.scale_options.includes(scale));
  const weighted = candidates.map((m) => {
    let score = m.quality_rank * (priority === 'quality' ? 1.2 : priority === 'fast' ? 0.8 : 1);
    if (m.content_type === content.dominant) score += 1;
    score -= m.compute_cost * (priority === 'fast' ? 0.5 : 0.2);
    return { model: m, score };
  });
  return (weighted.sort((a,b)=>b.score-a.score)[0] || { model: registry[0] }).model;
}

export function route(params: RouterParams): RouterDecision {
  const { capability, mode, benchmark, registry, content, requestedScale, priority, image } = params;
  const product = mode === 'auto' ? (capability.webgpu ? 'ultra' : 'essential') : mode;
  const preset = productPresets[product];
  let scale: 2 | 4 = requestedScale === 'auto' ? (preset.allowX4 ? 4 : 2) : requestedScale;
  if (scale === 4 && !preset.allowX4) scale = 2;
  if (Math.max(image.width, image.height) >= 6000 && scale === 4) scale = 2;
  const backend = capability.webgpu && product === 'ultra' ? 'webgpu' : 'wasm';
  const tile_size = preset.defaultTile;
  const overlap = preset.defaultOverlap;
  const feather = preset.defaultFeather;
  const memory_risk = memoryRisk(image, tile_size, scale, capability);
  const warnings: string[] = [];
  if (memory_risk === 'high') {
    warnings.push('Memory risk high, forcing smaller tile and scale');
    scale = 2;
  }
  const steps = product === 'ultra' ? ['denoise_low', 'sr', 'sharpen_light', 'color_guard'] : ['sr'];
  const model = chooseModel(registry, content, backend, scale, priority);
  const estimateSeconds = (image.width * image.height / (tile_size * tile_size)) / Math.max(1, benchmark.tiles_per_sec_estimate);
  const fallback = backend === 'webgpu' ? { model_id: 'cpu_ultralite_x2', backend: 'wasm', scale: 2, reason: 'WebGPU failure' } : null;
  return {
    product,
    backend: backend as any,
    model_id: model.model_id,
    scale,
    tiling: { tile_size, overlap, feather },
    steps,
    warnings,
    estimate: { seconds: estimateSeconds, memory_risk },
    fallback
  };
}
