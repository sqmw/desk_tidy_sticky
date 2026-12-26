// Portable, cross-platform Vite + Svelte 5 + Playwright fixture harness for `@desk-tidy/renderer`.
// Uses only public package entrypoints (`@desk-tidy/renderer*`), no Unix symlinks, and no monorepo paths.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

const pkgRoot = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));

function loadPlaywright() {
  const pkgRequire = createRequire(path.join(pkgRoot, 'package.json'));
  if (process.env.BROWSER_TEST_NODE_MODULES) {
    const extRequire = createRequire(path.join(process.env.BROWSER_TEST_NODE_MODULES, 'package.json'));
    return extRequire('playwright');
  }
  return pkgRequire('playwright');
}

/**
 * Mount a temporary Svelte 5 fixture app serving the built `@desk-tidy/renderer` package exports.
 * @param {{ fixtureSvelte: string; headHtml?: string; prefix?: string }} options
 */
export async function launchRendererFixture({ fixtureSvelte, headHtml = '', prefix = 'renderer-e2e-' }) {
  const distDir = path.join(pkgRoot, 'dist');
  if (!fs.existsSync(path.join(distDir, 'index.js'))) {
    throw new Error('packages/renderer/dist is missing; run `pnpm -C packages/renderer build` first.');
  }
  const temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  const pkgNodeModules = path.join(pkgRoot, 'node_modules');
  if (fs.existsSync(pkgNodeModules)) {
    fs.symlinkSync(pkgNodeModules, path.join(temp, 'node_modules'), 'junction');
  }
  fs.writeFileSync(
    path.join(temp, 'index.html'),
    `<!doctype html><html><head><meta charset="utf-8">${headHtml}</head><body><div id="app"></div><script type="module" src="/main.js"></script></body></html>`
  );
  fs.writeFileSync(
    path.join(temp, 'main.js'),
    "import { mount } from 'svelte';\nimport Fixture from './Fixture.svelte';\nmount(Fixture, { target: document.getElementById('app') });\n"
  );
  fs.writeFileSync(path.join(temp, 'Fixture.svelte'), fixtureSvelte);

  const server = await createServer({
    configFile: false,
    root: temp,
    cacheDir: path.join(temp, 'vite-cache'),
    plugins: [svelte({ configFile: false })],
    resolve: {
      dedupe: ['svelte'],
      alias: [
        { find: '@desk-tidy/renderer/svelte', replacement: path.join(distDir, 'svelte/index.js') },
        { find: '@desk-tidy/renderer/styles.css', replacement: path.join(distDir, 'styles.css') },
        { find: '@desk-tidy/renderer/document', replacement: path.join(distDir, 'document-entry.js') },
        { find: '@desk-tidy/renderer/block-document', replacement: path.join(distDir, 'block-document.js') },
        { find: '@desk-tidy/renderer/markdown', replacement: path.join(distDir, 'markdown/index.js') },
        { find: '@desk-tidy/renderer/table', replacement: path.join(distDir, 'table/index.js') },
        { find: '@desk-tidy/renderer/media', replacement: path.join(distDir, 'media/index.js') },
        { find: '@desk-tidy/renderer/theme', replacement: path.join(distDir, 'theme.js') },
        { find: '@desk-tidy/renderer', replacement: path.join(distDir, 'index.js') },
      ],
    },
    server: {
      host: '127.0.0.1',
      port: 0,
      fs: { allow: [pkgRoot, temp, path.resolve(pkgRoot, '../..')] },
    },
  });

  await server.listen();
  const address = server.httpServer?.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const url = `http://127.0.0.1:${port}`;
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {}),
  });

  return {
    url,
    temp,
    browser,
    async close() {
      await browser?.close();
      await server.close();
      fs.rmSync(temp, { recursive: true, force: true });
    },
  };
}
