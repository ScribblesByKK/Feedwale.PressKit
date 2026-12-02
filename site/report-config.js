// Where the report form talks to. Same-origin "/api" works when the Worker is routed on the site's domain;
// otherwise set api to the Worker URL (e.g. https://feedwale-report.<account>.workers.dev/api).
// The Turnstile site key is public (the secret lives in the Worker). For local testing use Cloudflare's always-pass
// test key 1x00000000000000000000AA, which works on any hostname.
window.REPORT_CONFIG = { api: '/api', turnstileSiteKey: '0x4AAAAAAGdKWZMOWE0Z6P2S' };
