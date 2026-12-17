import * as env from '$app/env/public';

/**
 * The lite edition (docs/lite-hosting.md) is the client-only static build hosted on Cloudflare
 * Pages: no server routes, no Firebase, no iPhone capture import (`?import=CODE`), no assistant
 * shares and no MCP. PUBLIC_OPENPLAN3D_LITE is declared `static` in src/env.ts, so this is a
 * build-time constant and the bundler drops the gated code paths from the lite bundle. Unset
 * (the full app) it is false and every feature behaves exactly as before.
 */
export const liteEdition = env.PUBLIC_OPENPLAN3D_LITE === '1';
