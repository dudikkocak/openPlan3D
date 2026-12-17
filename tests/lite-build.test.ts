import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LITE_LAYOUT, STRIP_PATHS } from '../tooling/lite-build.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));

describe('lite build wiring', () => {
  it('strips exactly the server surface that exists in the repo', () => {
    // If a route is renamed, this fails so the lite strip list is kept in step with the app.
    for (const path of STRIP_PATHS) expect(existsSync(join(ROOT, path)), path).toBe(true);
    expect(STRIP_PATHS).toContain('src/routes/api');
    expect(STRIP_PATHS).toContain('src/routes/mcp');
    expect(STRIP_PATHS).toContain('src/routes/agent-bridge');
    expect(STRIP_PATHS).toContain('src/lib/server');
  });

  it('uses a prerendered client-only root layout for the lite build', () => {
    expect(LITE_LAYOUT).toMatch(/export const ssr = false/);
    expect(LITE_LAYOUT).toMatch(/export const prerender = true/);
  });

  it('wires the lite scripts and the static adapter into package.json', () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
    expect(pkg.scripts['build:lite']).toBe('node tooling/lite-build.mjs');
    expect(pkg.scripts['lite:restore']).toBe('node tooling/lite-build.mjs --restore');
    expect(pkg.scripts['preview:lite']).toContain('4193');
    expect(pkg.scripts['test:browser:lite']).toContain('playwright.lite.config.ts');
    expect(pkg.devDependencies['@sveltejs/adapter-static']).toBeTruthy();
    // The full app keeps its Node entry point and adapter.
    expect(pkg.main).toBe('build/index.js');
    expect(pkg.devDependencies['@sveltejs/adapter-node']).toBeTruthy();
  });
});
