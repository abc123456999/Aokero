export type ProductMode = 'ultra' | 'essential' | 'auto';
export type Backend = 'webgpu' | 'wasm' | 'cpu';

export interface ModelEntry {
  model_id: string;
  name: string;
  version: string;
  content_type: string;
  quality_rank: number;
  compute_cost: number;
  backend_supported: Backend[];
  scale_options: number[];
  recommended_tile_sizes: number[];
  overlap_default: number;
  overlap_minmax: [number, number];
  feather_default: number;
  input_layout: 'NCHW' | 'NHWC';
  input_dtype: 'float32' | 'float16';
  normalization: string;
  color_space: string;
  expected_input_range: string;
  io_names: { input_name: string; output_name: string };
  output_layout: string;
  sha256: string;
  file_path: string;
  file_size_mb: number;
  license_note: string;
  notes: string;
}

export interface CapabilityProfile {
  webgpu: boolean;
  wasmSimd: boolean;
  wasmThreads: boolean;
  sharedArrayBuffer: boolean;
  maxTextureDimension2D: number;
  maxBufferSize: number;
  estimatedMemoryMB: number;
}

export interface BenchmarkResult {
  backend: Backend;
  tiles_per_sec_estimate: number;
  init_latency_ms: number;
}

export interface ContentProfile {
  edge_density: number;
  color_clusters: number;
  noise_level: number;
  text_ui_likelihood: number;
  anime_likelihood: number;
  face_likelihood: number;
  dominant: 'photo' | 'anime' | 'text-ui' | 'face' | 'mixed';
}

export interface RouterDecision {
  product: 'ultra' | 'essential';
  backend: Backend;
  model_id: string;
  scale: 2 | 4;
  tiling: { tile_size: number; overlap: number; feather: number };
  steps: string[];
  warnings: string[];
  estimate: { seconds: number; memory_risk: 'low' | 'medium' | 'high' };
  fallback: { model_id: string; backend: Backend; scale: number; reason: string } | null;
}

export interface WorkerJob {
  id: string;
  tile: ImageData;
  config: RouterDecision;
  model: ModelEntry | null;
}

export interface ProgressInfo {
  done: number;
  total: number;
  etaSeconds: number;
}
