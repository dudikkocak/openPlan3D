import { defineEnvVars } from '@sveltejs/kit/env';

// SvelteKit gives the app only the variables declared here; an undeclared one reads as undefined.
// Declare no secret here for now: `vite dev` writes every declared value, private ones too, into a file
// the dev server will serve (.svelte-kit/generated/dev/env/config.js). Production builds do not.

/** Every variable is optional: unset means the feature is off (self-hosted instances, tests). */
const optional = (value: string | undefined) => value;

export const variables = defineEnvVars({
	HANDOFF_UPLOADS_ENABLED: { schema: optional },
	HANDOFF_BUCKET: { schema: optional },
	HANDOFF_CORS_ALLOW_LOCAL: { schema: optional },
	ASSISTANT_SHARES_ENABLED: { schema: optional },
	PUBLIC_ENABLE_ANALYTICS: { public: true, schema: optional },
	// Embed mode (docs/embedding-v1.md): comma-separated origins that may frame the editor and hand it a plan.
	PUBLIC_EMBED_ALLOWED_ORIGINS: { public: true, schema: optional },
	// Lite edition (docs/lite-hosting.md): the client-only static build for Cloudflare Pages.
	// `static` inlines the build-time value so gated server-feature code is dropped from the
	// bundle. Set PUBLIC_OPENPLAN3D_LITE=1 only through tooling/lite-build.mjs; unset = full app.
	PUBLIC_OPENPLAN3D_LITE: { public: true, static: true, schema: optional },
	// Cloudflare Web Analytics (lite edition, docs/lite-hosting.md): the site token from the
	// Cloudflare dashboard. Public by design (it ships to the browser). Unset = analytics off.
	PUBLIC_CLOUDFLARE_ANALYTICS_TOKEN: { public: true, schema: optional }
});
