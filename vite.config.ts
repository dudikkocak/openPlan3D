import nodeAdapter from '@sveltejs/adapter-node';
import staticAdapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { existsSync } from 'node:fs';
import { defineConfig } from 'vite';
import { renderLabAsset } from './tooling/render-lab-asset.ts';
import { catalogAssets } from './tooling/catalog-assets.mjs';
import { browserBaseline } from './tooling/browser-baseline.mjs';

// Self-hosting under a path of another site (docs/embedding-v1.md): OPENPLAN3D_BASE_PATH=/plan at build time.
// One build serves one path. Unset, the editor is served from the root as always.
const basePath = (process.env.OPENPLAN3D_BASE_PATH ?? '').trim();
if (basePath && !/^(\/[A-Za-z0-9._~-]+)+$/.test(basePath)) {
  throw new Error(`OPENPLAN3D_BASE_PATH must look like /plan (leading slash, no trailing slash); got "${basePath}".`);
}

// Lite edition (docs/lite-hosting.md): OPENPLAN3D_LITE=1 builds the client-only static site for
// Cloudflare Pages via tooling/lite-build.mjs (adapter-static + SPA fallback). The full app keeps
// the Node adapter and SSR exactly as before.
const lite = process.env.OPENPLAN3D_LITE === '1';
if (!lite && existsSync(new URL('./.lite-stash/manifest.json', import.meta.url))) {
  throw new Error('An interrupted lite build left server files stashed. Run `npm run lite:restore` before a full build.');
}
const adapter = lite ? staticAdapter({ fallback: 'index.html' }) : nodeAdapter();

export default defineConfig({
	build: { target: browserBaseline },
	plugins: [
    {
      name: 'require-production-build',
      apply: 'build',
      // `svelte-kit sync` resolves this config as a build without building, so check when a build starts.
      buildStart() {
        if (!this.environment.config.isProduction) {
          throw new Error('Production builds require NODE_ENV=production. Use NPM_CONFIG_INCLUDE=dev to install build tools.');
        }
      },
    },
    renderLabAsset(), catalogAssets(), tailwindcss(),
    sveltekit({ adapter, alias: { $lib: 'src/lib' }, ...(basePath ? { paths: { base: basePath as `/${string}` } } : {}) }),
  ]
});
