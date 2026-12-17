// Cloudflare Web Analytics for the lite edition (docs/lite-hosting.md). Cookieless Real User
// Monitoring: no cookies, no localStorage, no consent banner. The full app uses Firebase Analytics
// instead; the two are mutually exclusive by `liteEdition` (src/routes/+layout.svelte). Like every
// other public variable here, an unset token means the feature is off.
//
// The beacon is the manual JS snippet from the Cloudflare dashboard. SPA route tracking is
// automatic in the current beacon (Soft Navigations / Navigation API / History patching), so the
// config only needs the token; `spa: false` would disable it, which we do not want.

/** The beacon script URL, exactly as Cloudflare's dashboard snippet gives it. */
export const BEACON_SRC = 'https://static.cloudflareinsights.com/beacon.min.js';

/** A stable id so the beacon is injected once and is easy to find in tests. */
export const BEACON_ID = 'cf-beacon';

/** The `data-cf-beacon` attribute payload for a site token. */
export function beaconConfig(token: string): string {
	return JSON.stringify({ token });
}

/**
 * Inject the Cloudflare Web Analytics beacon once. Browser-only: call from `onMount`.
 * Returns true when a beacon is present (injected now or already there), false when the token is
 * empty/undefined or there is no document (SSR). Never injects more than one snippet per page —
 * Cloudflare allows only one.
 */
export function loadCloudflareAnalytics(token: string | undefined): boolean {
	const trimmed = (token ?? '').trim();
	if (!trimmed || typeof document === 'undefined') return false;
	if (document.getElementById(BEACON_ID)) return true;
	const script = document.createElement('script');
	script.id = BEACON_ID;
	// `type="module"` matches the current dashboard snippet and keeps old browsers from erroring.
	script.type = 'module';
	script.src = BEACON_SRC;
	script.setAttribute('data-cf-beacon', beaconConfig(trimmed));
	document.head.appendChild(script);
	return true;
}
