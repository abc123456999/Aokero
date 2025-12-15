import { CapabilityProfile, Backend } from './types';

export async function detectCapabilities(): Promise<CapabilityProfile> {
  const webgpu = typeof navigator !== 'undefined' && 'gpu' in navigator;
  let maxTextureDimension2D = 4096;
  let maxBufferSize = 256 * 1024 * 1024;
  if (webgpu) {
    try {
      const adapter = await (navigator as any).gpu.requestAdapter();
      const device = await adapter?.requestDevice();
      maxTextureDimension2D = device?.limits.maxTextureDimension2D ?? maxTextureDimension2D;
      maxBufferSize = Number(device?.limits.maxBufferSize ?? maxBufferSize);
      device?.destroy?.();
    } catch (err) {
      console.warn('WebGPU detection failed', err);
    }
  }
  const wasmSimd = typeof WebAssembly !== 'undefined' && (WebAssembly as any).validate?.(new Uint8Array([0,97,115,109,1,0,0,0]));
  const wasmThreads = typeof SharedArrayBuffer !== 'undefined';
  const sharedArrayBuffer = wasmThreads && !!crossOriginIsolated;
  const estimatedMemoryMB = (navigator as any).deviceMemory ? ((navigator as any).deviceMemory * 1024) : 4096;
  return { webgpu, wasmSimd, wasmThreads, sharedArrayBuffer, maxTextureDimension2D, maxBufferSize, estimatedMemoryMB };
}

export function chooseBackend(cap: CapabilityProfile, preferred: Backend[]): Backend {
  for (const b of preferred) {
    if (b === 'webgpu' && cap.webgpu) return 'webgpu';
    if (b === 'wasm') return 'wasm';
  }
  return 'cpu';
}
