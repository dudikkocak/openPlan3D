// Cloudflare Pages `_headers` for the lite edition (docs/lite-hosting.md).
//
// The lite build is pure static assets, so the framing policy that hooks.server.ts adds at
// runtime in the full app must be baked into `_headers` here instead. It is computed with the
// SAME parseAllowedOrigins/frameAncestorsPolicy the hook and the page use, so the three can
// never disagree about an entry. With PUBLIC_EMBED_ALLOWED_ORIGINS unset, no CSP header is
// added — exactly the public site's current behavior (FRAME_ANCESTORS_WHEN_UNSET is null).
//
// `_headers` is honored by Cloudflare Pages (and `wrangler pages dev`), not by `vite preview`.
import { frameAncestorsPolicy, parseAllowedOrigins } from '../src/lib/embed/origins.ts';

/** Hashed build output: safe to cache forever. */
const IMMUTABLE = 'public, max-age=31536000, immutable';
/** Unhashed catalog/texture/draco assets: a day, so a redeploy can refresh them. */
const ASSET = 'public, max-age=86400';
/** Draco decoder is version-pinned by the three.js release; a week is fine. */
const DRACO = 'public, max-age=604800';

/**
 * The `_headers` file body for a lite build.
 * @param {string | undefined} embedOrigins PUBLIC_EMBED_ALLOWED_ORIGINS at build time.
 * @returns {string}
 */
export function liteHeaders(embedOrigins) {
  const policy = frameAncestorsPolicy(parseAllowedOrigins(embedOrigins));
  const lines = [
    '/_app/immutable/*',
    `  Cache-Control: ${IMMUTABLE}`,
    '/models/*',
    `  Cache-Control: ${ASSET}`,
    '/textures/*',
    `  Cache-Control: ${ASSET}`,
    '/draco/*',
    `  Cache-Control: ${DRACO}`,
    // HTML and everything else: revalidate (Pages' default for documents) plus basic hardening.
    // No long max-age here, so a deploy reaches users and _app/version.json stays fresh for
    // the deployment-update notice (src/lib/components/DeploymentNotice.svelte).
    '/*',
    '  X-Content-Type-Options: nosniff',
    '  Referrer-Policy: strict-origin-when-cross-origin',
  ];
  if (policy) lines.push(`  Content-Security-Policy: ${policy}`);
  return lines.join('\n') + '\n';
}
