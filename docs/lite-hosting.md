# Lite edition — hosting on Cloudflare Pages

The **lite edition** is OpenPlan3D as a pure client-side static site: the editor, 3D viewer,
saved cameras, 2D/3D editing, exports (PNG/SVG/PDF/DXF/print), render-lab, i18n, and local
persistence — with **no server**. It is built with `@sveltejs/adapter-static` and hosted on
**Cloudflare Pages** (static assets only; no Workers, no functions, no secrets at runtime).

The full app (Firebase App Hosting, Node adapter, SSR, link sharing, assistant shares, MCP,
iPhone handoff) is unchanged. The lite edition is a build-time variant of the same repo.

## What the lite edition removes

| Removed | How |
|---|---|
| Server routes (`/api/handoffs`, `/api/assistant-shares`, `/mcp`, `/agent-bridge/*`) and `src/lib/server/` | Moved out of `src/` for the build by `tooling/lite-build.mjs`, restored afterwards. `adapter-static` cannot emit POST/SSE endpoints, so they must be absent, not merely disabled. |
| Firebase Analytics | `PUBLIC_ENABLE_ANALYTICS=false` is forced for the lite build, and the analytics import is gated on `liteEdition` so the Firebase chunk is dropped from the bundle. Optional cookieless replacement: Cloudflare Web Analytics (see [Analytics](#analytics)). |
| iPhone capture import (`/editor?import=CODE`, fetched from Firebase Storage) | Gated on `liteEdition` in `src/routes/editor/+page.svelte`; the parameter is ignored and the editor opens a normal plan. |
| Assistant shares (File menu → "Share with Assistant…") | Hidden and disabled in `TopBar.svelte` when `liteEdition`. |
| MCP connector | No `/mcp` route in the build. |

**Kept** (client-only, no server needed): RoomPlan/JSON/ZIP **file** import, project packages,
sibling-planner transfer links (the plan travels in the URL fragment), library backup/restore,
version history, and the deployment-update notice (`_app/version.json` is a static asset).
Projects live in IndexedDB/localStorage exactly as in the full app — there is no migration.

`liteEdition` comes from `PUBLIC_OPENPLAN3D_LITE`, declared `static` in `src/env.ts`, so it is a
build-time constant and the bundler removes the gated code paths. Unset (the full app) it is
`false` and every feature behaves exactly as before.

## Commands

```bash
npm ci                      # Node 26 (.nvmrc); installs @sveltejs/adapter-static
npm run build:lite          # static site + _headers into build/ (server surface stashed, then restored)
npm run preview:lite        # serve build/ at http://127.0.0.1:4193 (run build:lite first)
npm run test:browser:lite   # lite smoke suite against the preview (chromium)
npm run lite:restore        # recover files left stashed by an interrupted build
```

`npm run build`, `npm test`, and the main browser suite are untouched and still describe the
full app. The lite smoke spec is excluded from the main Playwright config (`testIgnore`).

### How the build works

`tooling/lite-build.mjs`:
1. Moves `src/routes/api`, `src/routes/mcp`, `src/routes/agent-bridge`, `src/lib/server` into
   `.lite-stash/`, and replaces `src/routes/+layout.ts` with `ssr = false; prerender = true`.
2. Runs `vite build` with `OPENPLAN3D_LITE=1`, `PUBLIC_OPENPLAN3D_LITE=1`,
   `PUBLIC_ENABLE_ANALYTICS=false`, `NODE_ENV=production`. `vite.config.ts` selects
   `adapter-static({ fallback: 'index.html' })`.
3. Writes `build/_headers` (see below) and checks the output is static only.
4. Restores every moved file in a `finally` — even on failure. A crash that skips the restore
   leaves `.lite-stash/manifest.json`; the next run or `npm run lite:restore` recovers it, and
   `vite.config.ts` refuses a **full** build while the stash exists.

The result is prerendered HTML shells for `/`, `/editor`, `/render-lab` plus an `index.html`
SPA fallback for any other path. Pages serves the fallback with a 200 (there is no top-level
`404.html`), so deep links and client-side routing work without a server.

## Headers and caching

`tooling/lite-headers.mjs` generates `build/_headers`:

- `/_app/immutable/*` → `public, max-age=31536000, immutable`
- `/models/*`, `/textures/*` → `public, max-age=86400` (unhashed; a redeploy can refresh them)
- `/draco/*` → `public, max-age=604800`
- `/*` → `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`,
  and — only when `PUBLIC_EMBED_ALLOWED_ORIGINS` is set — the same `Content-Security-Policy:
  frame-ancestors …` the server hook adds in the full app. It is computed with the shared
  `parseAllowedOrigins`/`frameAncestorsPolicy` (`src/lib/embed/origins.ts`), so the hook, the
  page, and the static headers can never disagree. Unset → no CSP header, as the public site today.

`_headers` is honored by Cloudflare Pages and `wrangler pages dev`, **not** by `vite preview`.
Embed framing is therefore verified on Pages (or `wrangler pages dev`), not in the lite smoke suite.

## Environment

| Variable | Lite value | Notes |
|---|---|---|
| `PUBLIC_OPENPLAN3D_LITE` | `1` (set by the build) | `static`; gates client features. |
| `PUBLIC_ENABLE_ANALYTICS` | `false` (forced) | No Firebase. |
| `PUBLIC_CLOUDFLARE_ANALYTICS_TOKEN` | optional, build-time | Lite-only Cloudflare Web Analytics site token (public by design). Unset = no analytics. |
| `PUBLIC_EMBED_ALLOWED_ORIGINS` | optional, build-time | Baked into `_headers` and the client embed check. |
| `OPENPLAN3D_BASE_PATH` | optional, build-time | Same self-hosting-under-a-path support as the full app. |
| `HANDOFF_*`, `ASSISTANT_SHARES_ENABLED`, `BODY_SIZE_LIMIT`, `HOST`, `PORT`, `ORIGIN` | unused | Server-only; no runtime env on Pages. |

## Analytics

The lite edition can send **Cloudflare Web Analytics** (Real User Monitoring): cookieless, no
localStorage, no consent banner. It is **opt-in** — the beacon loads only when
`PUBLIC_CLOUDFLARE_ANALYTICS_TOKEN` is set at build time; unset means no analytics and zero
third-party requests (the lite smoke suite asserts exactly that).

- Wiring: `src/lib/services/cloudflareAnalytics.ts` injects the dashboard's manual beacon
  (`https://static.cloudflareinsights.com/beacon.min.js`, `type="module"`) once, from the root
  layout's `onMount`. Full app → Firebase (unchanged); lite → Cloudflare; never both
  (`liteEdition`). Both skip embedded sessions and `/render-lab`.
- SPA route tracking is automatic in the current beacon (Soft Navigations / Navigation API /
  History patching), so `/` → `/editor` navigations are counted without extra code.
- CI split: the smoke-tested build has **no token** (proves the client boots with no third-party
  calls); the deploy step rebuilds with `CF_ANALYTICS_TOKEN` — the only difference between the
  tested artifact and the deployed one.
- Setup: Cloudflare dashboard → Web Analytics → Add a site → your hostname → copy the token →
  repository variable `CF_ANALYTICS_TOKEN`.
- Alternative: Pages' one-click toggle (project → Metrics → Web Analytics) auto-injects the same
  beacon at the edge with no code. **Do not enable both** — Cloudflare allows one snippet per
  page; pick the wired token *or* the toggle.
- Beacons are only accepted from hostnames matching the configured site, so PR-preview traffic
  self-rejects. Verify after deploy in the dashboard (data appears within minutes).

## Deploy

`.github/workflows/lite.yml` builds the lite site, runs the smoke suite, and on a push to `main`
deploys with `npx wrangler@4 pages deploy build`. One-time setup:

1. Create the Pages project (dashboard, or `npx wrangler pages project create openplan3d-lite`).
2. Repository secrets: `CLOUDFLARE_API_TOKEN` (Pages: Edit), `CLOUDFLARE_ACCOUNT_ID`.
3. Optional repository variable `CF_PAGES_PROJECT` (defaults to `openplan3d-lite`).
4. Optional repository variable `CF_ANALYTICS_TOKEN`: the Cloudflare Web Analytics site token
   (see [Analytics](#analytics)). The deploy step rebuilds with it; unset = no analytics.

Manual deploy: `npm run build:lite && npx wrangler pages deploy build --project-name=openplan3d-lite`.

### Domain / origin caveat

localStorage and IndexedDB are **origin-scoped**. Serving the lite edition on a new origin
(e.g. `lite.openplan3d.com`) starts every visitor with an empty library; existing projects on
the old origin are not carried over. Cutting over on the existing origin keeps saved projects.
There is no data migration either way — the lite edition never used cloud storage.

### Rollback

Pages keeps prior deployments; roll back in the dashboard or with `wrangler pages deployment`.
No data migration is involved. The full app can keep running on its own host in parallel.

## Accepted blast radius

The shipped iOS app's handoff uploads, the ChatGPT/Claude MCP connector, and cross-device link
sharing do not work against the lite origin (those are server features). File export/import and
sibling transfer links remain the way to move a plan between devices and apps.
