# Performance Notes

## WebGPU vs WASM
- ULTRA prefers WebGPU; we probe adapter/device limits for texture size and buffer budget. If WebGPU initialization fails, router falls back to WASM automatically.
- WASM path enables SIMD and threads when `SharedArrayBuffer` and COOP/COEP are present.

## Tile tuning
- Default ULTRA tiles: ~320px with 32px overlap; ESSENTIAL: ~192px with 20px overlap.
- For 8K images, always enable tiling; scale is capped at x2 when risk is high.
- Overlap + feather blending hides seams; keep feather near overlap/1.3.

## Memory math
- Approx bytes per tile ≈ `tile^2 * scale^2 * 4 channels * 4 bytes`.
- Router marks `memory_risk=high` when tile memory exceeds 20% of estimated device memory.

## Worker pool tuning
- Worker count defaults to `hardwareConcurrency-1` (clamped 2..8). Reduce on low-power devices.
- Main thread only handles UI; all tiling + inference run inside `inferenceWorker` instances.

## Micro-benchmark
- Runs the tiny `dummy_benchmark_model` three times to estimate tiles/sec and init latency; guides backend selection in auto mode.
