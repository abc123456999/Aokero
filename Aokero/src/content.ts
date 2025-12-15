import { ContentProfile } from './types';

function computeEdgeDensity(data: Uint8ClampedArray, width: number, height: number): number {
  let edges = 0;
  for (let i = 0; i < data.length - width * 4; i += 4) {
    const dx = Math.abs(data[i] - data[i + 4]);
    const dy = Math.abs(data[i] - data[i + width * 4]);
    if (dx + dy > 60) edges++;
  }
  return edges / (width * height);
}

function colorClusters(data: Uint8ClampedArray): number {
  const buckets = new Set<string>();
  for (let i = 0; i < data.length; i += 40) {
    buckets.add(`${Math.round(data[i]/32)}-${Math.round(data[i+1]/32)}-${Math.round(data[i+2]/32)}`);
  }
  return buckets.size;
}

function estimateNoise(data: Uint8ClampedArray): number {
  let variance = 0;
  for (let i = 0; i < data.length; i += 4) {
    const gray = (data[i] + data[i+1] + data[i+2]) / 3;
    variance += Math.abs(gray - 128);
  }
  return variance / (data.length / 4) / 128;
}

export function detectContentFromCanvas(canvas: HTMLCanvasElement): ContentProfile {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Cannot analyze content');
  const maxSize = 512;
  const scale = Math.min(1, maxSize / Math.max(canvas.width, canvas.height));
  const w = Math.max(1, Math.round(canvas.width * scale));
  const h = Math.max(1, Math.round(canvas.height * scale));
  const tmp = document.createElement('canvas');
  tmp.width = w; tmp.height = h;
  const tctx = tmp.getContext('2d')!;
  tctx.drawImage(canvas, 0, 0, w, h);
  const data = tctx.getImageData(0, 0, w, h).data;
  const edge_density = computeEdgeDensity(data, w, h);
  const clusters = colorClusters(data);
  const noise_level = estimateNoise(data);
  const text_ui_likelihood = Math.min(1, edge_density * 3 - noise_level);
  const anime_likelihood = Math.min(1, (clusters < 40 ? 0.4 : 0) + (edge_density > 0.12 ? 0.3 : 0));
  const face_likelihood = Math.min(1, noise_level < 0.4 ? 0.2 + clusters/200 : 0.1);
  let dominant: ContentProfile['dominant'] = 'mixed';
  const scores = {
    'text-ui': text_ui_likelihood,
    'anime': anime_likelihood,
    'face': face_likelihood,
    'photo': 1 - Math.abs(noise_level - 0.4)
  };
  dominant = Object.entries(scores).sort((a,b)=>b[1]-a[1])[0][0] as any;
  return { edge_density, color_clusters: clusters, noise_level, text_ui_likelihood, anime_likelihood, face_likelihood, dominant };
}
