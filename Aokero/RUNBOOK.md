# Runbook

## Dev commands
- `npm install`
- `npm run dev:ultra` or `npm run dev:essential`
- `npm run build:ultra` or `npm run build:essential`
- `npm run test`

## Local hosting
- Build output is in `dist-ultra` or `dist-essential`.
- Serve via `npm run preview` or any static server with COOP/COEP headers.

## Troubleshooting
- If WebGPU fails, check browser flags (`chrome://flags/#enable-webgpu`). The router will fall back to WASM automatically.
- If threads are disabled (no COOP/COEP), WASM still runs single-threaded; reduce tile size.
- Clear caches via UI button or `Application > Storage` in devtools.
