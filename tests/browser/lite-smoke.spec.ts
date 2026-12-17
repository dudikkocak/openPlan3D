import { expect, test, type Page } from '@playwright/test';

// Lite edition smoke (docs/lite-hosting.md). Runs against the adapter-static build served by
// `vite preview` (playwright.lite.config.ts, port 4193). Proves the client boots from static
// files with no server surface, no Firebase, no assistant shares and no iPhone capture import.
const ORIGIN = 'http://127.0.0.1:4193';
const SERVER_PATH = /\/(api|mcp|agent-bridge)(\/|$|\?)/;

/** Every request that leaves the static origin, or targets a server route that must not exist. */
function watchForbiddenRequests(page: Page) {
  const forbidden: string[] = [];
  page.on('request', request => {
    const url = request.url();
    if (!/^https?:/.test(url)) return;
    if (new URL(url).origin !== ORIGIN || SERVER_PATH.test(new URL(url).pathname)) forbidden.push(url);
  });
  return forbidden;
}

test.beforeEach(async ({ context }) => {
  // The library shows a welcome modal on a first visit; the smoke tests want the library itself.
  await context.addInitScript(() => localStorage.setItem('hasSeenWelcome', 'true'));
});

test('library and editor boot from static files with no server or third-party calls', async ({ page }) => {
  const errors: string[] = [];
  const forbidden = watchForbiddenRequests(page);
  page.on('pageerror', error => errors.push(error.message));

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Floor Plan Editor' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'New Project', exact: true })).toBeVisible();

  await page.goto('/editor?id=lite-smoke');
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeVisible();
  await expect(page.getByRole('application')).toBeVisible();
  await page.waitForLoadState('networkidle');

  expect(forbidden).toEqual([]);
  expect(errors).toEqual([]);
});

test('deep links are prerendered and unknown paths fall back to the app shell', async ({ page, request }) => {
  // A known route is emitted as a static shell at build time.
  const editor = await request.get('/editor?id=lite-smoke');
  expect(editor.status()).toBe(200);
  expect(editor.headers()['content-type']).toContain('text/html');

  // An unknown path is served the SPA fallback (index.html) with a 200, not a server 404.
  const response = await page.goto('/definitely-not-a-route');
  expect(response?.status()).toBe(200);
  await expect(page.locator('body')).toHaveAttribute('data-sveltekit-preload-data', 'hover');
});

test('the server API surface is absent', async ({ request }) => {
  for (const path of ['/api/handoffs', '/api/assistant-shares', '/mcp']) {
    const response = await request.post(path, { data: {} });
    expect(response.status(), path).toBeGreaterThanOrEqual(400);
  }
});

test('static assets and the deployment version file are served', async ({ request }) => {
  for (const path of ['/favicon.svg', '/draco/draco_decoder.wasm', '/robots.txt']) {
    const response = await request.get(path);
    expect(response.ok(), path).toBe(true);
  }
  // DeploymentNotice.svelte polls this to offer a reload after a deploy.
  const version = await request.get('/_app/version.json');
  expect(version.ok()).toBe(true);
  expect(typeof (await version.json()).version).toBe('string');
});

test('assistant sharing is not offered and iPhone capture import is inert', async ({ page }) => {
  const forbidden = watchForbiddenRequests(page);
  await page.goto('/editor?import=ABCD');
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeVisible();
  // The lite edition ignores ?import=CODE: it opens a normal plan and cleans the URL.
  await expect.poll(() => page.url()).toContain('id=');
  expect(page.url()).not.toContain('import=');

  await page.getByRole('button', { name: 'File', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Share with Assistant…' })).toHaveCount(0);
  // Client-only sibling transfer links stay: they carry the plan in the URL, no server.
  await expect(page.getByRole('button', { name: 'Open in OpenLandscape3D' })).toBeVisible();
  await page.waitForLoadState('networkidle');

  expect(forbidden).toEqual([]);
});

test('Cloudflare Web Analytics is opt-in: no beacon without a configured token', async ({ page }) => {
  const forbidden = watchForbiddenRequests(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Floor Plan Editor' })).toBeVisible();
  await page.goto('/editor?id=lite-smoke');
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeVisible();
  await page.waitForLoadState('networkidle');
  // The smoke build carries no analytics token: no beacon, no call to Cloudflare insights.
  // This fails if anyone wires the beacon unconditionally.
  expect(await page.locator('script#cf-beacon').count()).toBe(0);
  expect(forbidden).toEqual([]);
});
