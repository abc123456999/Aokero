import * as ort from 'onnxruntime-web';
import { BenchmarkResult, Backend } from './types';

export async function runMicroBenchmark(backend: Backend): Promise<BenchmarkResult> {
  const start = performance.now();
  const session = await ort.InferenceSession.create('/models/dummy_benchmark_model.onnx', {
    executionProviders: backend === 'webgpu' ? ['webgpu', 'wasm'] : ['wasm'],
    graphOptimizationLevel: 'all'
  });
  const init_latency_ms = performance.now() - start;
  const input = new ort.Tensor('float32', new Float32Array(1 * 3 * 8 * 8), [1, 3, 8, 8]);
  const begin = performance.now();
  for (let i = 0; i < 3; i++) {
    await session.run({ [session.inputNames[0]]: input });
  }
  const elapsed = performance.now() - begin;
  const tiles_per_sec_estimate = 3 / (elapsed / 1000);
  return { backend, tiles_per_sec_estimate, init_latency_ms };
}
