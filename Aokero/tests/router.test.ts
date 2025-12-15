import { route } from '../src/router';
import { ModelEntry, CapabilityProfile, ContentProfile, BenchmarkResult } from '../src/types';

const registry: ModelEntry[] = [
  { model_id: 'cpu_ultralite_x2', name: '', version: '1', content_type: 'photo', quality_rank: 2, compute_cost: 1, backend_supported: ['wasm'], scale_options: [2], recommended_tile_sizes: [128], overlap_default: 8, overlap_minmax: [4,16], feather_default: 8, input_layout: 'NCHW', input_dtype: 'float32', normalization: '', color_space: 'sRGB', expected_input_range: '0-1', io_names: {input_name:'', output_name:''}, output_layout: 'NCHW', sha256: 'N/A', file_path: 'builtin', file_size_mb: 1, license_note: '', notes: ''},
  { model_id: 'photo_best_transformer_webgpu_x4', name: '', version: '1', content_type: 'photo', quality_rank: 5, compute_cost: 5, backend_supported: ['webgpu','wasm'], scale_options: [4], recommended_tile_sizes: [256], overlap_default: 16, overlap_minmax: [8,32], feather_default: 12, input_layout: 'NCHW', input_dtype: 'float16', normalization: '', color_space: 'sRGB', expected_input_range: '0-1', io_names: {input_name:'', output_name:''}, output_layout: 'NCHW', sha256: 'x', file_path: '/models/photo_best_transformer_webgpu_x4.onnx', file_size_mb: 200, license_note: '', notes: ''},
  { model_id: 'text_ui_preserve_x2', name: '', version: '1', content_type: 'text-ui', quality_rank: 4, compute_cost: 2, backend_supported: ['wasm','webgpu'], scale_options: [2], recommended_tile_sizes: [128], overlap_default: 12, overlap_minmax: [8,16], feather_default: 10, input_layout: 'NCHW', input_dtype: 'float32', normalization: '', color_space: 'sRGB', expected_input_range: '0-1', io_names: {input_name:'', output_name:''}, output_layout: 'NCHW', sha256: 'x', file_path: '/models/text_ui_preserve_x2.onnx', file_size_mb: 60, license_note: '', notes: ''},
  { model_id: 'anime_best_x4', name: '', version: '1', content_type: 'anime', quality_rank: 5, compute_cost: 4, backend_supported: ['webgpu','wasm'], scale_options: [4], recommended_tile_sizes: [192], overlap_default: 20, overlap_minmax: [12,32], feather_default: 14, input_layout: 'NCHW', input_dtype: 'float16', normalization: '', color_space: 'sRGB', expected_input_range: '0-1', io_names: {input_name:'', output_name:''}, output_layout: 'NCHW', sha256: 'x', file_path: '/models/anime_best_x4.onnx', file_size_mb: 120, license_note: '', notes: ''},
];

const capabilityBase: CapabilityProfile = {
  webgpu: true,
  wasmSimd: true,
  wasmThreads: true,
  sharedArrayBuffer: true,
  maxTextureDimension2D: 8192,
  maxBufferSize: 2_000_000_000,
  estimatedMemoryMB: 8192
};

const bench: BenchmarkResult = { backend: 'webgpu', tiles_per_sec_estimate: 10, init_latency_ms: 10 };

function content(type: ContentProfile['dominant']): ContentProfile {
  return { edge_density: 0.2, color_clusters: 60, noise_level: 0.3, text_ui_likelihood: 0.2, anime_likelihood: 0.2, face_likelihood: 0.2, dominant: type };
}

test('auto chooses ultra when webgpu available', () => {
  const res = route({ capability: capabilityBase, mode: 'auto', benchmark: bench, registry, content: content('photo'), requestedScale: 'auto', priority: 'quality', image: { width: 1024, height: 1024 } });
  expect(res.product).toBe('ultra');
  expect(res.backend).toBe('webgpu');
});

test('essential selected when forced', () => {
  const res = route({ capability: capabilityBase, mode: 'essential', benchmark: bench, registry, content: content('photo'), requestedScale: 'auto', priority: 'balanced', image: { width: 512, height: 512 } });
  expect(res.product).toBe('essential');
  expect(res.backend).toBe('wasm');
});

test('scale drops to x2 for huge image', () => {
  const res = route({ capability: capabilityBase, mode: 'ultra', benchmark: bench, registry, content: content('photo'), requestedScale: 4, priority: 'quality', image: { width: 7000, height: 7000 } });
  expect(res.scale).toBe(2);
});

test('falls back to wasm when no webgpu', () => {
  const cap = { ...capabilityBase, webgpu: false };
  const res = route({ capability: cap, mode: 'auto', benchmark: bench, registry, content: content('photo'), requestedScale: 'auto', priority: 'balanced', image: { width: 512, height: 512 } });
  expect(res.backend).toBe('wasm');
});

test('text ui prefers text model', () => {
  const res = route({ capability: capabilityBase, mode: 'auto', benchmark: bench, registry, content: content('text-ui'), requestedScale: 2, priority: 'quality', image: { width: 512, height: 512 } });
  expect(res.model_id).toBe('text_ui_preserve_x2');
});

test('anime picks anime model', () => {
  const res = route({ capability: capabilityBase, mode: 'ultra', benchmark: bench, registry, content: content('anime'), requestedScale: 4, priority: 'quality', image: { width: 512, height: 512 } });
  expect(res.model_id).toBe('anime_best_x4');
});

test('memory high triggers warnings', () => {
  const cap = { ...capabilityBase, estimatedMemoryMB: 100 };
  const res = route({ capability: cap, mode: 'ultra', benchmark: bench, registry, content: content('photo'), requestedScale: 4, priority: 'quality', image: { width: 4096, height: 4096 } });
  expect(res.warnings.length).toBeGreaterThanOrEqual(1);
});

test('priority fast prefers lower compute cost', () => {
  const res = route({ capability: capabilityBase, mode: 'ultra', benchmark: bench, registry, content: content('photo'), requestedScale: 2, priority: 'fast', image: { width: 512, height: 512 } });
  expect(res.model_id).not.toBe('photo_best_transformer_webgpu_x4');
});

test('fallback present when webgpu backend', () => {
  const res = route({ capability: capabilityBase, mode: 'ultra', benchmark: bench, registry, content: content('photo'), requestedScale: 2, priority: 'balanced', image: { width: 512, height: 512 } });
  expect(res.fallback).not.toBeNull();
});

test('fallback null for wasm backend', () => {
  const cap = { ...capabilityBase, webgpu: false };
  const res = route({ capability: cap, mode: 'essential', benchmark: bench, registry, content: content('photo'), requestedScale: 2, priority: 'balanced', image: { width: 512, height: 512 } });
  expect(res.fallback).toBeNull();
});

test('quality priority keeps high rank', () => {
  const res = route({ capability: capabilityBase, mode: 'ultra', benchmark: bench, registry, content: content('photo'), requestedScale: 4, priority: 'quality', image: { width: 512, height: 512 } });
  expect(res.model_id).toBe('photo_best_transformer_webgpu_x4');
});

test('balanced defaults to x4 when allowed', () => {
  const res = route({ capability: capabilityBase, mode: 'ultra', benchmark: bench, registry, content: content('photo'), requestedScale: 'auto', priority: 'balanced', image: { width: 512, height: 512 } });
  expect(res.scale).toBe(4);
});
