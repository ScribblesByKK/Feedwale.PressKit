// Feedwale report Worker: website issue form -> GitHub issues, with Turnstile, rate limits and attachments.
//
//   POST /api/report        JSON fields + Turnstile token -> creates the issue(s), returns one-time upload tickets
//   PUT  /api/upload/:token raw file body (streamed straight to a GitHub release asset, never buffered or parsed)
//   GET  /api/health
//
// Secrets: GITHUB_TOKEN, TURNSTILE_SECRET, TICKET_SECRET, IP_SALT.  Bindings: KV.  Vars: see wrangler.jsonc.

const MB = 1024 * 1024;
const MAX_TOTAL = 15 * MB, MAX_FILES = 4;
const TYPES = { 'image/png': ['png'], 'image/jpeg': ['jpg', 'jpeg'], 'image/webp': ['webp'], 'image/gif': ['gif'], 'video/mp4': ['mp4'], 'video/webm': ['webm'], 'video/quicktime': ['mov'] };
const KINDS = { bug: { label: 'bug', name: 'Bug' }, idea: { label: 'enhancement', name: 'Idea' }, question: { label: 'question', name: 'Question' } };
const LIMITS = { attemptsPerHour: 10, reportsPerDay: 8, globalPerDay: 150 };
const RELEASE_TAG = 'report-attachments';

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });
const fail = (status, error, message, extra) => json({ ok: false, error, message, ...extra }, status);

// ---------- text hygiene ----------
const ZWSP = '​';
const oneLine = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const multiLine = (s, max) => String(s ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max);
// Stop strangers pinging people (@name) or cross-linking other issues (#123, owner/repo#123).
const neutralize = (s) => s.replace(/@(?=[A-Za-z0-9_-])/g, '@' + ZWSP).replace(/([\w.-]+\/[\w.-]+)#(?=\d)/g, '$1#' + ZWSP).replace(/(^|[^\w&#])#(?=\d)/g, '$1#' + ZWSP);
const validEmail = (e) => e.length <= 120 && /^[^\s@<>()]+@[^\s@<>()]+\.[^\s@<>()]{2,}$/.test(e);
const prettySize = (n) => (n >= MB ? (n / MB).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
const safeName = (n) => n.replace(/[^\w.-]+/g, '_').replace(/^\.+/, '').slice(-60) || 'file';

// ---------- crypto ----------
const enc = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const hmacKey = (secret, usage) => crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, usage);
async function sign(env, payload) {
  const body = b64u(enc.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(env.TICKET_SECRET, ['sign']), enc.encode(body));
  return body + '.' + b64u(sig);
}
async function verify(env, token) {
  const [body, sig] = String(token).split('.');
  if (!body || !sig) return null;
  try {
    if (!(await crypto.subtle.verify('HMAC', await hmacKey(env.TICKET_SECRET, ['verify']), unb64u(sig), enc.encode(body)))) return null;
    return JSON.parse(new TextDecoder().decode(unb64u(body)));
  } catch { return null; }
}
async function ipHash(env, ip) {
  const d = await crypto.subtle.digest('SHA-256', enc.encode(`${ip}|${new Date().toISOString().slice(0, 10)}|${env.IP_SALT || ''}`));
  return [...new Uint8Array(d)].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
}

// ---------- IP block list (exact IPs or IPv4 CIDR in BLOCKED_IPS) ----------
const v4 = (ip) => { const p = ip.split('.').map(Number); return p.length === 4 && p.every((n) => n >= 0 && n < 256) ? ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3] : null; };
function blocked(env, ip) {
  for (const raw of String(env.BLOCKED_IPS || '').split(',').map((s) => s.trim()).filter(Boolean)) {
    if (raw === ip) return true;
    const [net, bits] = raw.split('/');
    const a = v4(ip), b = v4(net);
    if (bits && a !== null && b !== null) { const mask = bits === '0' ? 0 : (~0 << (32 - Number(bits))) >>> 0; if ((a & mask) >>> 0 === (b & mask) >>> 0) return true; }
  }
  return false;
}

// ---------- KV counters (best effort: KV is eventually consistent, which is fine for abuse damping) ----------
const peek = async (env, key) => parseInt(await env.KV.get(key), 10) || 0;
async function bump(env, key, ttl) { const n = (await peek(env, key)) + 1; await env.KV.put(key, String(n), { expirationTtl: Math.max(60, ttl) }); return n; }

// ---------- GitHub ----------
async function gh(env, method, path, body, { uploads = false, headers = {}, raw } = {}) {
  const base = uploads ? env.GITHUB_UPLOADS || 'https://uploads.github.com' : env.GITHUB_API || 'https://api.github.com';
  const res = await fetch(base + path, {
    method,
    headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'feedwale-report-worker', ...(body ? { 'content-type': 'application/json' } : {}), ...headers },
    body: raw ?? (body ? JSON.stringify(body) : undefined),
    ...(raw ? { duplex: 'half' } : {}),
  });
  const text = await res.text();
  let data = null; try { data = text ? JSON.parse(text) : null; } catch {}
  return { ok: res.ok, status: res.status, data };
}
async function createIssue(env, repo, { title, body, labels }) {
  const r = await gh(env, 'POST', `/repos/${repo}/issues`, { title, body, labels });
  if (!r.ok) throw new Error(`GitHub issue create failed (${repo}): ${r.status}`);
  return r.data;
}
async function releaseId(env) {
  const cached = await env.KV.get('release-id');
  if (cached) return cached;
  const repo = env.ATTACH_REPO;
  let r = await gh(env, 'GET', `/repos/${repo}/releases/tags/${RELEASE_TAG}`);
  if (r.status === 404) r = await gh(env, 'POST', `/repos/${repo}/releases`, { tag_name: RELEASE_TAG, name: 'Report attachments', body: 'Files uploaded through the website report form.', prerelease: true });
  if (!r.ok) throw new Error(`attachment release unavailable: ${r.status}`);
  await env.KV.put('release-id', String(r.data.id));
  return String(r.data.id);
}

// ---------- CORS ----------
function corsHeaders(request, env) {
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const origin = request.headers.get('origin');
  const h = { 'access-control-allow-methods': 'GET,POST,PUT,OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400', vary: 'Origin' };
  if (!allowed.length) h['access-control-allow-origin'] = '*';
  else if (origin && allowed.includes(origin)) h['access-control-allow-origin'] = origin;
  return { headers: h, denied: !!(allowed.length && origin && !allowed.includes(origin)) };
}

// ---------- POST /api/report ----------
async function handleReport(request, env) {
  if (!env.GITHUB_TOKEN || !env.TURNSTILE_SECRET || !env.TICKET_SECRET) return fail(500, 'misconfigured', 'The report service is not configured yet.');
  const text = await request.text();
  if (text.length > 65536) return fail(413, 'too-large', 'That report is too long.');
  let d; try { d = JSON.parse(text); } catch { return fail(400, 'bad-json', 'Invalid request.'); }
  if (!d || typeof d !== 'object') return fail(400, 'bad-json', 'Invalid request.');

  if (d.website) return json({ ok: true, private: false, issue: null, uploads: [] }); // honeypot: look successful, do nothing

  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  if (blocked(env, ip)) return fail(403, 'blocked', 'Reports from this network are not accepted.');

  const kind = KINDS[d.kind] ? d.kind : 'bug';
  const title = oneLine(d.title, 120), description = multiLine(d.description, 5000);
  const name = oneLine(d.name, 80), email = oneLine(d.email, 120);
  const appVersion = oneLine(d.appVersion, 40), windows = oneLine(d.windows, 60);
  const isPrivate = d.private === true;
  if (title.length < 5) return fail(400, 'invalid', 'Add a short title (at least 5 characters).', { field: 'title' });
  if (description.length < 10) return fail(400, 'invalid', 'Describe what happened (at least 10 characters).', { field: 'description' });
  if (email && !validEmail(email)) return fail(400, 'invalid', 'That email address does not look right.', { field: 'email' });
  if (isPrivate && !email) return fail(400, 'invalid', 'Add an email so we can reply to a private report.', { field: 'email' });

  const files = Array.isArray(d.files) ? d.files : [];
  if (files.length > MAX_FILES) return fail(400, 'invalid', `Attach at most ${MAX_FILES} files.`, { field: 'files' });
  let total = 0; const accepted = [];
  for (const f of files) {
    const type = String(f?.type || '').toLowerCase().split(';')[0], size = Number(f?.size), fname = oneLine(f?.name, 120);
    const ext = fname.split('.').pop().toLowerCase();
    if (!TYPES[type]) return fail(400, 'invalid', 'Only PNG, JPG, WebP, GIF, MP4, WebM and MOV files can be attached.', { field: 'files' });
    if (!TYPES[type].includes(ext)) return fail(400, 'invalid', `"${fname}" does not match its file type.`, { field: 'files' });
    if (!Number.isInteger(size) || size < 1) return fail(400, 'invalid', 'One of the files is empty.', { field: 'files' });
    total += size; accepted.push({ name: fname, type, size });
  }
  if (total > MAX_TOTAL) return fail(413, 'too-large', 'Attachments must total 15 MB or less.', { field: 'files' });

  // Abuse limits, before spending a Turnstile verification or any GitHub call.
  const h = await ipHash(env, ip), now = new Date().toISOString();
  const hourKey = `a:${h}:${now.slice(0, 13)}`, dayKey = `d:${h}:${now.slice(0, 10)}`, globalKey = `g:${now.slice(0, 10)}`;
  if ((await peek(env, hourKey)) >= LIMITS.attemptsPerHour || (await peek(env, dayKey)) >= LIMITS.reportsPerDay) return fail(429, 'rate-limited', 'Too many reports from your network. Please try again later.', {}, );
  if ((await peek(env, globalKey)) >= LIMITS.globalPerDay) return fail(503, 'busy', 'The report form is very busy right now. Please try again tomorrow.');
  await bump(env, hourKey, 3600);

  const token = String(d.turnstile || '');
  if (!token) return fail(400, 'bot-check', 'Please complete the verification.');
  const ts = await fetch(env.TURNSTILE_VERIFY_URL || 'https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token, remoteip: ip }) }).then((r) => r.json()).catch(() => null);
  if (!ts || !ts.success) return fail(403, 'bot-check', 'The verification failed. Please try again.');

  // Create the issue(s).
  const k = KINDS[kind];
  const meta = [`**Type:** ${k.name}`, appVersion && `**App version:** ${neutralize(appVersion)}`, windows && `**Windows:** ${neutralize(windows)}`].filter(Boolean).join(' · ');
  const attachNote = accepted.length ? `\n_${accepted.length} attachment${accepted.length > 1 ? 's' : ''} will be added in comments (visible to maintainers only)._` : '';
  const safeTitle = neutralize(title), safeDesc = neutralize(description);
  let target, issue;
  try {
    if (isPrivate) {
      target = env.PRIVATE_REPO;
      issue = await createIssue(env, target, { title: safeTitle, labels: ['from-website', k.label], body: `${safeDesc}\n\n---\n${meta}\n**Contact:** ${name ? neutralize(name) + ' ' : ''}<${email}>\n_Private report submitted through the Feedwale website._${attachNote}` });
    } else {
      target = env.PUBLIC_REPO;
      issue = await createIssue(env, target, { title: safeTitle, labels: ['from-website', k.label, 'status: triage'], body: `${safeDesc}\n\n---\n${meta}\n_Submitted through the Feedwale website._${attachNote}` });
      if (name || email) {
        await createIssue(env, env.PRIVATE_REPO, { title: `Contact for ${target}#${issue.number}: ${safeTitle}`.slice(0, 200), labels: ['from-website', 'contact'], body: `Reporter contact details for ${issue.html_url}\n\n**Name:** ${name ? neutralize(name) : '(not given)'}\n**Email:** ${email ? `<${email}>` : '(not given)'}\n\n_Kept private on purpose: the public issue has no personal details._` }).catch(() => {});
      }
    }
  } catch (e) {
    console.error(String(e));
    return fail(502, 'github', 'Could not file the issue right now. Please try again in a few minutes.');
  }
  await Promise.all([bump(env, dayKey, 86400), bump(env, globalKey, 86400)]);

  const exp = Date.now() + 30 * 60 * 1000;
  const uploads = await Promise.all(accepted.map(async (f, i) => ({ index: i, name: f.name, token: await sign(env, { r: target, n: issue.number, i, f: f.name, t: f.type, s: f.size, e: exp, id: crypto.randomUUID(), p: isPrivate ? 1 : 0 }) })));
  return json({ ok: true, private: isPrivate, issue: isPrivate ? null : { number: issue.number, url: issue.html_url }, uploads });
}

// ---------- PUT /api/upload/:token ----------
async function handleUpload(request, env, token) {
  if (!env.TICKET_SECRET || !env.GITHUB_TOKEN || !env.ATTACH_REPO) return fail(500, 'misconfigured', 'The report service is not configured yet.');
  const t = await verify(env, token);
  if (!t || t.e < Date.now()) return fail(403, 'bad-ticket', 'This upload link has expired. Submit the report again.');
  if (await env.KV.get('t:' + t.id)) return fail(409, 'used', 'This file was already uploaded.');
  const len = Number(request.headers.get('content-length'));
  if (!Number.isInteger(len) || len !== t.s) return fail(400, 'size-mismatch', 'The file size changed after the form was submitted.');
  if ((request.headers.get('content-type') || '').toLowerCase().split(';')[0] !== t.t) return fail(400, 'type-mismatch', 'The file type changed after the form was submitted.');
  if (!request.body) return fail(400, 'empty', 'No file received.');

  let asset;
  try {
    const id = await releaseId(env);
    const assetName = `${t.r.split('/')[1]}-${t.n}-${t.i + 1}-${safeName(t.f)}`;
    let body = request.body;
    if (typeof FixedLengthStream === 'function') { const fl = new FixedLengthStream(t.s); request.body.pipeTo(fl.writable); body = fl.readable; } // Workers: send a known Content-Length
    const r = await gh(env, 'POST', `/repos/${env.ATTACH_REPO}/releases/${id}/assets?name=${encodeURIComponent(assetName)}`, null, { uploads: true, headers: { 'content-type': t.t, 'content-length': String(t.s) }, raw: body });
    if (!r.ok) throw new Error(`asset upload failed: ${r.status}`);
    asset = r.data;
    await env.KV.put('t:' + t.id, '1', { expirationTtl: 3600 });
    await gh(env, 'POST', `/repos/${t.r}/issues/${t.n}/comments`, { body: `📎 [${neutralize(oneLine(t.f, 80))}](${asset.browser_download_url}) · ${prettySize(t.s)} · _link works for maintainers only_` });
  } catch (e) {
    console.error(String(e));
    return fail(502, 'github', 'The file could not be saved. The report itself was filed.');
  }
  return json({ ok: true });
}

export default {
  async fetch(request, env) {
    const { headers: cors, denied } = corsHeaders(request, env);
    const url = new URL(request.url);
    const reply = (res) => { for (const [k, v] of Object.entries(cors)) res.headers.set(k, v); return res; };
    if (denied) return reply(fail(403, 'origin', 'Origin not allowed.'));
    if (request.method === 'OPTIONS') return reply(new Response(null, { status: 204 }));
    try {
      if (request.method === 'GET' && url.pathname === '/api/health') return reply(json({ ok: true }));
      if (request.method === 'POST' && url.pathname === '/api/report') return reply(await handleReport(request, env));
      const m = url.pathname.match(/^\/api\/upload\/([\w.-]+)$/);
      if (request.method === 'PUT' && m) return reply(await handleUpload(request, env, m[1]));
      return reply(fail(404, 'not-found', 'Not found.'));
    } catch (e) {
      console.error(String(e));
      return reply(fail(500, 'error', 'Something went wrong. Please try again.'));
    }
  },
};
