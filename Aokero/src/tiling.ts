import { RouterDecision } from './types';

export interface TileWork {
  x: number;
  y: number;
  data: ImageData;
}

export function createTiles(image: ImageData, config: RouterDecision): TileWork[] {
  const tiles: TileWork[] = [];
  const { tile_size, overlap } = config.tiling;
  const w = image.width;
  const h = image.height;
  const step = tile_size - overlap * 2;
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const tx = Math.max(0, Math.min(x - overlap, w - tile_size));
      const ty = Math.max(0, Math.min(y - overlap, h - tile_size));
      const tw = Math.min(tile_size, w - tx);
      const th = Math.min(tile_size, h - ty);
      const canvas = new OffscreenCanvas(tw, th);
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      ctx.putImageData(image, -tx, -ty);
      const data = ctx.getImageData(0, 0, tw, th);
      tiles.push({ x: tx, y: ty, data });
    }
  }
  return tiles;
}

export function featherMask(width: number, height: number, feather: number): Float32Array {
  const mask = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = Math.min(x, width - 1 - x);
      const dy = Math.min(y, height - 1 - y);
      const dist = Math.min(dx, dy);
      const weight = Math.min(1, dist / feather);
      mask[y * width + x] = weight;
    }
  }
  return mask;
}

export function blendTile(target: ImageData, tile: ImageData, position: { x: number; y: number }, feather: number) {
  const mask = featherMask(tile.width, tile.height, Math.max(1, feather));
  const tdata = target.data;
  const src = tile.data;
  for (let ty = 0; ty < tile.height; ty++) {
    for (let tx = 0; tx < tile.width; tx++) {
      const ti = (ty * tile.width + tx) * 4;
      const wi = ((position.y + ty) * target.width + (position.x + tx)) * 4;
      const w = mask[ty * tile.width + tx];
      for (let c = 0; c < 4; c++) {
        tdata[wi + c] = tdata[wi + c] * (1 - w) + src[ti + c] * w;
      }
    }
  }
}
