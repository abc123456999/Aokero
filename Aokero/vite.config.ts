import { defineConfig } from 'vite';

const target = process.env.TARGET === 'ultra' ? 'ultra' : 'essential';

export default defineConfig({
  define: {
    __BUILD_TARGET__: JSON.stringify(target),
  },
  build: {
    outDir: `dist-${target}`,
    sourcemap: true
  },
  server: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp'
    }
  }
});
