# Report Worker

Cloudflare Worker behind the website's `/report/` form. Free tier only: Workers, KV and Turnstile need no payment card
(attachments are stored as GitHub release assets, not R2).

```
POST /api/report         JSON fields + Turnstile token  -> files the issue(s), returns one-time upload tickets
PUT  /api/upload/:token  raw file body                  -> streamed straight to a release asset, then linked in the issue
GET  /api/health
```

## What it does

- **Bot check:** Turnstile token verified server-side on every report.
- **Abuse limits:** hidden honeypot field; per-IP 10 attempts/hour and 8 reports/day; 150 reports/day overall; optional
  `BLOCKED_IPS` (exact IPs or IPv4 CIDR); length limits; the IP is only used as a daily-salted hash for counting.
- **Routing:** public report -> `PUBLIC_REPO` issue with no personal details. Name/email, if given, go to a private
  "Contact for ..." issue in `PRIVATE_REPO`. A report marked private (email required) goes only to `PRIVATE_REPO`.
- **Attachments:** up to 4 files, 15 MB total (png, jpg, webp, gif, mp4, webm, mov). Tickets are HMAC-signed, expire in 30
  minutes and work once. Files go to a release in `ATTACH_REPO` (private), and a comment links them on the issue.
- **Safe text:** `@mentions` and `#123` / `owner/repo#123` references are neutralised.

## Local run

```
cd worker && npm install
node test/fake-server.mjs 9100 &          # fake GitHub + Turnstile (see .dev.vars for the matching vars)
npx wrangler dev --port 8787 &            # real workerd runtime
cd .. && npm run build && node scripts/dev-server.mjs   # site on :8765, /api forwarded to the Worker
npm test --prefix worker                  # unit tests against the fakes
```

`.dev.vars` (git-ignored) holds fake secrets and points the Worker at the fake GitHub/Turnstile.

## Deploy (feedwale.kumarakrishnan.me, Cloudflare Pages site + this Worker)

Already created with `gh` / `cf`: private repo `ScribblesByKK/feedwale-attachments`, KV namespace `feedwale-report`
(id in `wrangler.jsonc`), and a Turnstile widget for `feedwale.kumarakrishnan.me` (its public site key is in
`site/report-config.js`). The Worker is routed at `feedwale.kumarakrishnan.me/api/*`, so the form uses the site's own origin.

Still needed to go live:

1. Secrets file (JSON) with `GITHUB_TOKEN`, `TURNSTILE_SECRET`, `TICKET_SECRET`, `IP_SALT`. The GitHub token should be limited to
   Issues read/write on `Feedwale.PressKit` and `netnewswire-windows` and Contents read/write on `feedwale-attachments`.
2. A Cloudflare login for `wrangler` (`npx wrangler login`, or `CLOUDFLARE_API_TOKEN` with Workers Scripts edit + Workers Routes
   edit on the zone), then `npx wrangler deploy --secrets-file <file>`. (`cf deploy` needs the newer `cloudflare.config.ts`
   format; this project uses `wrangler.jsonc`.)
3. Push the site so the Pages build publishes `/report/` and the real Turnstile key.
