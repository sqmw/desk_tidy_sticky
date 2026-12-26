import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import path from 'node:path';
import os from 'node:os';

const demoRoot = fileURLToPath(new URL('.', import.meta.url));
const pkgRoot = path.resolve(demoRoot, '..');
const distDir = path.join(pkgRoot, 'dist');
const fingerprint = createHash('sha256').update(pkgRoot).digest('hex').slice(0, 12);
const runtime = path.join(os.tmpdir(), `folio-demo-${fingerprint}`);

export default defineConfig({
  root: demoRoot,
  cacheDir: path.join(runtime, 'vite'),
  plugins: [svelte({ configFile: false })],
  resolve: {
    dedupe: ['svelte'],
    alias: [
      { find: '@sqmw/folio/svelte', replacement: path.join(distDir, 'svelte/index.js') },
      { find: '@sqmw/folio/styles.css', replacement: path.join(distDir, 'styles.css') },
      { find: '@sqmw/folio/document', replacement: path.join(distDir, 'document-entry.js') },
      { find: '@sqmw/folio/block-document', replacement: path.join(distDir, 'block-document.js') },
      { find: '@sqmw/folio/markdown', replacement: path.join(distDir, 'markdown/index.js') },
      { find: '@sqmw/folio/table', replacement: path.join(distDir, 'table/index.js') },
      { find: '@sqmw/folio/media', replacement: path.join(distDir, 'media/index.js') },
      { find: '@sqmw/folio/theme', replacement: path.join(distDir, 'theme.js') },
      { find: '@sqmw/folio', replacement: path.join(distDir, 'index.js') },
    ],
  },
  server: { host: '127.0.0.1', port: 5195, fs: { allow: [pkgRoot] } },
  build: { outDir: path.join(runtime, 'build'), emptyOutDir: true },
});
