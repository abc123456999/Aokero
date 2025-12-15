import { ProductMode } from './types';

export const BUILD_TARGET: ProductMode = (__BUILD_TARGET__ as ProductMode) ?? 'essential';

export const defaultSettings = {
  mode: 'auto' as ProductMode,
  content: 'auto' as 'auto' | 'photo' | 'anime' | 'text-ui' | 'face' | 'mixed',
  priority: 'balanced' as 'quality' | 'balanced' | 'fast',
  scale: 'auto' as 'auto' | 2 | 4,
  twoPass: false,
  outputFormat: 'image/png',
  jpegQuality: 0.92,
  workerCount: navigator.hardwareConcurrency ? Math.max(2, Math.min(8, navigator.hardwareConcurrency - 1)) : 4,
};

export const productPresets = {
  ultra: {
    allowFloat16: true,
    defaultTile: 320,
    defaultOverlap: 32,
    defaultFeather: 20,
    allowX4: true,
  },
  essential: {
    allowFloat16: false,
    defaultTile: 192,
    defaultOverlap: 20,
    defaultFeather: 14,
    allowX4: false,
  }
};
