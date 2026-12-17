// Lite edition build (docs/lite-hosting.md): client + static assets only, for Cloudflare Pages.
//
//   node tooling/lite-build.mjs            build the lite site into build/
//   node tooling/lite-build.mjs --restore  restore files left stashed by an interrupted build
//
// adapter-static cannot emit the server routes (POST/SSE endpoints are not prerenderable), so
// the server surface is moved out of src/ for the duration of the build and restored afterwards
// — even when the build fails. The full app (`npm run build`) is untouched. A crash that skips
// the restore leaves .lite-stash/manifest.json; the next run (or --restore) recovers from it,
// and vite.config.ts refuses a full build while the stash exists.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { liteHeaders } from './lite-headers.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const STASH = join(ROOT, '.lite-stash');
const MANIFEST = join(STASH, 'manifest.json');

/** Server-only source, absent from the lite build. Kept in the repo for the full app and tests. */
export const STRIP_PATHS = [
  'src/routes/api',
  'src/routes/mcp',
  'src/routes/agent-bridge',
  'src/lib/server',
];

/** The root layout during a lite build: prerendered client-only shells + SPA fallback. */
export const LITE_LAYOUT = `// Lite edition (docs/lite-hosting.md): prerendered client-only shell for static hosting.
// The full app keeps SSR (src/routes/+layout.ts is restored after the build).
export const ssr = false;
export const prerender = true;
`;

const LAYOUT_PATH = 'src/routes/+layout.ts';

/** Move every stashed path back to its source location, then remove the stash. */
export function restoreStash() {
  if (!existsSync(MANIFEST)) return false;
  const entries = JSON.parse(readFileSync(MANIFEST, 'utf8'));
  // Reverse order: the layout override is restored before the directories it lived beside.
  for (const { from, to, replace } of entries.reverse()) {
    const source = join(STASH, from);
    const target = join(ROOT, to);
    // The root layout has a temporary override in place; remove it before restoring the original.
    if (replace) rmSync(target, { force: true });
    else if (existsSync(target)) throw new Error(`Cannot restore ${to}: it already exists. Resolve this by hand before building.`);
    mkdirSync(dirname(target), { recursive: true });
    renameSync(source, target);
  }
  rmSync(STASH, { recursive: true, force: true });
  console.log('Lite stash restored.');
  return true;
}

/** Stash the server surface and write the lite layout. Refuses to run over an existing stash. */
function stashServerSurface() {
  if (existsSync(MANIFEST)) throw new Error('A previous lite build left a stash. Run `npm run lite:restore` first.');
  /** @type {Array<{from: string, to: string, replace: boolean}>} */
  const entries = [];
  /** @param {string} rel @param {boolean} [replace] */
  const move = (rel, replace = false) => {
    const source = join(ROOT, rel);
    if (!existsSync(source)) return;
    const dest = join(STASH, rel);
    mkdirSync(dirname(dest), { recursive: true });
    renameSync(source, dest);
    entries.push({ from: rel, to: rel, replace });
    // Persist after each move so a crash mid-stash still leaves a recoverable manifest.
    writeFileSync(MANIFEST, JSON.stringify(entries, null, 2) + '\n');
  };
  mkdirSync(STASH, { recursive: true });
  for (const rel of STRIP_PATHS) move(rel);
  // The root layout: stash the original, then write the lite override in its place. On restore the
  // override is removed first (replace), since a file occupies that path while the build runs.
  move(LAYOUT_PATH, true);
  writeFileSync(join(ROOT, LAYOUT_PATH), LITE_LAYOUT);
}

function build() {
  const result = spawnSync(process.execPath, [join(ROOT, 'node_modules/vite/bin/vite.js'), 'build'], {
    cwd: ROOT,
    stdio: 'inherit',
    env: {
      ...process.env,
      NODE_ENV: 'production',
      OPENPLAN3D_LITE: '1',
      PUBLIC_OPENPLAN3D_LITE: '1',
      // No Firebase in the lite edition: analytics stays off regardless of the caller's env.
      PUBLIC_ENABLE_ANALYTICS: 'false',
    },
  });
  if (result.status !== 0) throw new Error(`vite build failed (exit ${result.status ?? 'signal ' + result.signal}).`);
}

function writeHeaders() {
  const buildDir = join(ROOT, 'build');
  if (!existsSync(join(buildDir, 'index.html'))) throw new Error('build/index.html is missing; the static build did not produce a site.');
  if (existsSync(join(buildDir, 'index.js')) || existsSync(join(buildDir, 'server'))) {
    throw new Error('build/ contains server output; the lite build must be static only.');
  }
  writeFileSync(join(buildDir, '_headers'), liteHeaders(process.env.PUBLIC_EMBED_ALLOWED_ORIGINS));
}

function main() {
  if (process.argv.includes('--restore')) {
    if (!restoreStash()) console.log('No lite stash to restore.');
    return;
  }
  // Recover from an interrupted earlier run before starting a new one.
  restoreStash();
  stashServerSurface();
  try {
    build();
    writeHeaders();
  } finally {
    restoreStash();
  }
  console.log('Lite build ready in build/ (static assets + _headers). Deploy with: npx wrangler pages deploy build');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
