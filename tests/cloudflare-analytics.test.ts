import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BEACON_ID, BEACON_SRC, beaconConfig, loadCloudflareAnalytics } from '$lib/services/cloudflareAnalytics';

// The vitest environment is node: fake just enough document for the injector. The injector must
// stay opt-in (no token, no beacon), inject the dashboard snippet exactly once, and never put a
// second beacon on the page — Cloudflare allows only one snippet per page.
interface FakeScript {
  id: string;
  type: string;
  src: string;
  attrs: Record<string, string>;
  setAttribute(name: string, value: string): void;
}

let appended: FakeScript[];
let existing: FakeScript | null;

beforeEach(() => {
  appended = [];
  existing = null;
  vi.stubGlobal('document', {
    createElement: () => {
      const el: FakeScript = {
        id: '', type: '', src: '', attrs: {},
        setAttribute(name: string, value: string) { this.attrs[name] = value; },
      };
      return el;
    },
    getElementById: (id: string) => (existing && existing.id === id ? existing : null),
    head: { appendChild: (el: FakeScript) => { appended.push(el); existing = el; } },
  });
});

describe('beaconConfig', () => {
  it('is the token-only JSON the beacon expects (SPA tracking is automatic)', () => {
    expect(beaconConfig('abc123')).toBe('{"token":"abc123"}');
  });
});

describe('loadCloudflareAnalytics', () => {
  it('does nothing without a token', () => {
    expect(loadCloudflareAnalytics(undefined)).toBe(false);
    expect(loadCloudflareAnalytics('')).toBe(false);
    expect(loadCloudflareAnalytics('   ')).toBe(false);
    expect(appended).toHaveLength(0);
  });

  it('injects one module beacon with the trimmed token', () => {
    expect(loadCloudflareAnalytics('  abc123  ')).toBe(true);
    expect(appended).toHaveLength(1);
    const script = appended[0];
    expect(script.id).toBe(BEACON_ID);
    expect(script.type).toBe('module');
    expect(script.src).toBe(BEACON_SRC);
    expect(script.attrs['data-cf-beacon']).toBe('{"token":"abc123"}');
  });

  it('never injects a second beacon', () => {
    expect(loadCloudflareAnalytics('abc123')).toBe(true);
    expect(loadCloudflareAnalytics('abc123')).toBe(true);
    expect(appended).toHaveLength(1);
  });

  it('does nothing without a document (SSR)', () => {
    vi.stubGlobal('document', undefined);
    expect(loadCloudflareAnalytics('abc123')).toBe(false);
  });
});
