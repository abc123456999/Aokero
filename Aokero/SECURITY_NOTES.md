# Security Notes

## CSP recommendation
```
Content-Security-Policy: default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; script-src 'self'; worker-src 'self' blob:; connect-src 'self';
```

## COOP/COEP
- To enable SharedArrayBuffer and multi-threaded WASM, serve with:
```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```
Vite dev server is configured to emit these headers.

## Offline + caching
- Service worker caches the app shell and any fetched models. Cache can be cleared via UI.
- No telemetry or network calls beyond local model fetches.

## Integrity
- Models are validated with SHA-256 before caching. Mismatches stop execution.

## Privacy
- All computation stays on-device; images are never uploaded.
