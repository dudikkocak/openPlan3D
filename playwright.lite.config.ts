import { defineConfig, devices } from '@playwright/test';

// Lite edition (docs/lite-hosting.md): the adapter-static build served by `vite preview`.
// Run `npm run build:lite` first — this suite never starts the Node server build, and it is
// excluded from the main playwright.config.ts (testIgnore). Port 4193 is outside the main
// suite's 4188/4189/4191/4198/4199 so both can run side by side.
export default defineConfig({
  testDir: './tests/browser',
  testMatch: 'lite-smoke.spec.ts',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://127.0.0.1:4193',
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 },
        launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
      },
    },
  ],
  webServer: {
    command: 'npm run preview:lite',
    url: 'http://127.0.0.1:4193',
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
