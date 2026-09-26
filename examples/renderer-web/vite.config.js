import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import path from 'node:path';
import os from 'node:os';

const root = fileURLToPath(new URL('.', import.meta.url));
const repo = path.resolve(root, '../..');
const fingerprint = createHash('sha256').update(repo).digest('hex').slice(0, 12);
const runtime = path.join(os.tmpdir(), `desk-tidy-renderer-${fingerprint}`);

export default defineConfig({
  root,
  cacheDir: path.join(runtime, 'vite'),
  plugins: [svelte({ configFile: false })],
  resolve: { dedupe: ['svelte'] },
  server: { host: '127.0.0.1', port: 5193, fs: { allow: [repo] } },
  build: { outDir: path.join(runtime, 'web-build'), emptyOutDir: false },
});
