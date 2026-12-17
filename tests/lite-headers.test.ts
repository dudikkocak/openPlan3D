import { describe, expect, it } from 'vitest';
import { liteHeaders } from '../tooling/lite-headers.mjs';
import { frameAncestorsPolicy, parseAllowedOrigins } from '../src/lib/embed/origins';

const cspLine = (headers: string) => headers.split('\n').find(line => line.includes('Content-Security-Policy'));

describe('lite _headers', () => {
  it('caches hashed output forever and unhashed assets for a day', () => {
    const headers = liteHeaders(undefined);
    expect(headers).toContain('/_app/immutable/*');
    expect(headers).toContain('Cache-Control: public, max-age=31536000, immutable');
    expect(headers).toContain('/models/*');
    expect(headers).toContain('/textures/*');
    expect(headers).toContain('Cache-Control: public, max-age=86400');
    expect(headers).toContain('X-Content-Type-Options: nosniff');
  });

  it('adds no framing header when embed mode is unset, like the public site', () => {
    expect(cspLine(liteHeaders(undefined))).toBeUndefined();
    expect(cspLine(liteHeaders(''))).toBeUndefined();
  });

  it('mirrors the server hook policy for configured origins', () => {
    for (const raw of ['self,https://a.example', 'https://*.refused.test', 'self', 'https://a.example,https://b.example']) {
      const expected = frameAncestorsPolicy(parseAllowedOrigins(raw));
      const line = cspLine(liteHeaders(raw));
      if (expected === null) expect(line).toBeUndefined();
      else expect(line).toBe(`  Content-Security-Policy: ${expected}`);
    }
  });

  it('refuses framing when every configured entry is unusable', () => {
    expect(cspLine(liteHeaders('https://*.refused.test'))).toBe("  Content-Security-Policy: frame-ancestors 'none'");
  });
});
