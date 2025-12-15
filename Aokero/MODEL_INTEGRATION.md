# Model Integration

## IO shapes
- Models are expected to consume RGBA input tensors. Layout defaults to NHWC `[1, H, W, 4]` unless noted in `model-registry.json`.
- Output follows the model's `output_layout`; the pipeline clamps to 8-bit RGBA.
- Normalization is defined per-model; see `normalization` field.

## Adding models
1. Drop ONNX file under `public/models/<model_id>.onnx`.
2. Add an entry to `public/model-registry.json` with:
   - `sha256` of the file (use `shasum -a 256 <file>`).
   - `scale_options`, tile recommendations, overlap defaults, and IO names.
3. Keep `license_note` accurate; if unsure, mark as replace-only.
4. Bump `version` to invalidate cache (indexedDB + CacheStorage).

## Tiling tuning
- `recommended_tile_sizes` inform the router; for custom experiments, use UI overrides.
- `overlap_default` and `feather_default` control seam hiding; overlap should be within `overlap_minmax`.

## Hashing and integrity
- Downloaded models are hashed with SHA-256 before caching; mismatch aborts use.
- Cached metadata is stored in IndexedDB (`aokero-models`); payloads live in CacheStorage `aokero-model-cache-v1`.

## Dummy benchmark model
- `dummy_benchmark_model` must remain tiny (<1MB) and is used only for throughput probing.
