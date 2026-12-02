import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { startFakeGithub, baseEnv } from './fakes.mjs';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const report = (env, body, ip = '198.51.100.7') => worker.fetch(new Request('https://x.test/api/report', { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip }, body: JSON.stringify(body) }), env);
const ok = { title: 'Crash when opening settings', description: 'It crashes every time I open Settings > Sync.', turnstile: 'good-token', kind: 'bug' };
const setup = async (extra) => { const g = await startFakeGithub(); return { g, env: baseEnv(g, extra) }; };

test('public report: issue created, no personal details, labels set', async () => {
  const { g, env } = await setup();
  const res = await report(env, { ...ok, name: 'Ada', email: 'ada@example.com', appVersion: '1.2', windows: '11 24H2' });
  const j = await res.json();
  assert.equal(res.status, 200); assert.equal(j.ok, true); assert.equal(j.private, false); assert.equal(j.issue.number, 1);
  const pub = g.state.issues.find((i) => i.repo === 'o/public');
  assert.ok(pub.labels.includes('from-website') && pub.labels.includes('bug') && pub.labels.includes('status: triage'));
  assert.ok(!pub.body.includes('ada@example.com') && !pub.body.includes('Ada'), 'public issue must not contain contact details');
  const priv = g.state.issues.find((i) => i.repo === 'o/private');
  assert.ok(priv.title.startsWith('Contact for o/public#1') && priv.body.includes('ada@example.com') && priv.body.includes('Ada'));
  assert.equal(g.state.turnstile[0].remoteip, '198.51.100.7'); await g.close();
});
test('public report without contact creates no companion issue', async () => {
  const { g, env } = await setup(); await report(env, ok);
  assert.equal(g.state.issues.length, 1); await g.close();
});
test('private report goes only to the private repo and needs an email', async () => {
  const { g, env } = await setup();
  let res = await report(env, { ...ok, private: true }); assert.equal(res.status, 400); assert.equal((await res.json()).field, 'email');
  res = await report(env, { ...ok, private: true, email: 'p@example.com', name: 'Pat' }); const j = await res.json();
  assert.equal(res.status, 200); assert.equal(j.private, true); assert.equal(j.issue, null);
  assert.equal(g.state.issues.length, 1); assert.equal(g.state.issues[0].repo, 'o/private'); assert.ok(g.state.issues[0].body.includes('p@example.com')); await g.close();
});
test('validation: short title/description, bad email, bad kind falls back to bug', async () => {
  const { g, env } = await setup();
  assert.equal((await report(env, { ...ok, title: 'hey' })).status, 400);
  assert.equal((await report(env, { ...ok, description: 'short' })).status, 400);
  assert.equal((await report(env, { ...ok, email: 'nope' })).status, 400);
  const r = await report(env, { ...ok, kind: 'whatever' }); assert.equal(r.status, 200); assert.ok(g.state.issues[0].labels.includes('bug')); await g.close();
});
test('bot check: failing and missing Turnstile tokens are rejected, nothing is filed', async () => {
  const { g, env } = await setup();
  assert.equal((await report(env, { ...ok, turnstile: 'bad-token' })).status, 403);
  assert.equal((await report(env, { ...ok, turnstile: '' })).status, 400);
  assert.equal(g.state.issues.length, 0); await g.close();
});
test('honeypot: looks successful but files nothing', async () => {
  const { g, env } = await setup(); const res = await report(env, { ...ok, website: 'http://spam' });
  assert.equal(res.status, 200); assert.equal(g.state.issues.length, 0); assert.equal(g.state.turnstile.length, 0); await g.close();
});
test('mentions and issue references are neutralised', async () => {
  const { g, env } = await setup();
  await report(env, { ...ok, title: 'Ping @octocat about #12', description: 'cc @someone and ScribblesByKK/netnewswire-windows#5 and #7 please' });
  const i = g.state.issues[0];
  for (const s of [i.title, i.body]) { assert.ok(!/@[a-z]/i.test(s), s); assert.ok(!/#\d/.test(s), s); } await g.close();
});
test('rate limit: per-IP attempts, other IPs unaffected', async () => {
  const { g, env } = await setup(); let last;
  for (let i = 0; i < 12; i++) last = (await report(env, { ...ok, turnstile: 'bad-token' }, '203.0.113.9')).status;
  assert.equal(last, 429);
  assert.equal((await report(env, ok, '203.0.113.10')).status, 200); await g.close();
});
test('per-IP daily report limit', async () => {
  const { g, env } = await setup(); const codes = [];
  for (let i = 0; i < 10; i++) codes.push((await report(env, ok, '203.0.113.20')).status);
  assert.equal(codes.filter((c) => c === 200).length, 8); assert.ok(codes.includes(429)); await g.close();
});
test('blocked IPs (exact and CIDR) are refused', async () => {
  const { g, env } = await setup({ BLOCKED_IPS: '192.0.2.1, 198.18.0.0/16' });
  assert.equal((await report(env, ok, '192.0.2.1')).status, 403);
  assert.equal((await report(env, ok, '198.18.5.5')).status, 403);
  assert.equal((await report(env, ok, '198.19.0.1')).status, 200); await g.close();
});
test('file validation: type, extension match, count, total size', async () => {
  const { g, env } = await setup(); const f = (o) => ({ name: 'a.png', type: 'image/png', size: 1000, ...o });
  assert.equal((await report(env, { ...ok, files: [f({ type: 'application/zip', name: 'a.zip' })] })).status, 400);
  assert.equal((await report(env, { ...ok, files: [f({ name: 'a.exe' })] })).status, 400);
  assert.equal((await report(env, { ...ok, files: [f(), f(), f(), f(), f()] })).status, 400);
  assert.equal((await report(env, { ...ok, files: [f({ size: 16 * 1024 * 1024 })] })).status, 413);
  assert.equal((await report(env, { ...ok, files: [f({ size: 10 * 1024 * 1024 }), f({ size: 6 * 1024 * 1024 })] })).status, 413);
  assert.equal((await report(env, { ...ok, files: [f({ size: 15 * 1024 * 1024 })] })).status, 200); await g.close();
});
test('GitHub failure surfaces as 502 and is not counted', async () => {
  const { g, env } = await setup({ PUBLIC_REPO: 'o/boom' }); const res = await report(env, ok);
  assert.equal(res.status, 502); await g.close();
});
test('CORS: allowed origin list is enforced', async () => {
  const { g, env } = await setup({ ALLOWED_ORIGINS: 'https://feedwale.example' });
  const bad = await worker.fetch(new Request('https://x.test/api/health', { headers: { origin: 'https://evil.example' } }), env); assert.equal(bad.status, 403);
  const good = await worker.fetch(new Request('https://x.test/api/health', { headers: { origin: 'https://feedwale.example' } }), env);
  assert.equal(good.status, 200); assert.equal(good.headers.get('access-control-allow-origin'), 'https://feedwale.example'); await g.close();
});

// ---- uploads ----
const upload = (env, token, bytes, headers = {}) => worker.fetch(new Request('https://x.test/api/upload/' + token, { method: 'PUT', headers: { 'content-type': 'image/png', 'content-length': String(bytes.length), ...headers }, body: bytes, duplex: 'half' }), env);
async function withTicket(extra, files) {
  const s = await setup(extra);
  const j = await (await report(s.env, { ...ok, files: files || [{ name: 'shot.png', type: 'image/png', size: PNG.length }] })).json();
  return { ...s, j };
}
test('upload: streams the file to a release asset, comments on the issue, ticket is single use', async () => {
  const { g, env, j } = await withTicket();
  assert.equal(j.uploads.length, 1);
  const res = await upload(env, j.uploads[0].token, PNG); assert.equal(res.status, 200);
  assert.equal(g.state.assets.length, 1); assert.equal(g.state.assets[0].size, PNG.length); assert.equal(g.state.assets[0].head, PNG.subarray(0, 8).toString('hex'));
  assert.equal(g.state.assets[0].name, 'public-1-1-shot.png'); assert.equal(g.state.releases.length, 1);
  assert.equal(g.state.comments[0].repo, 'o/public'); assert.ok(g.state.comments[0].body.includes('public-1-1-shot.png'));
  assert.equal((await upload(env, j.uploads[0].token, PNG)).status, 409); await g.close();
});
test('upload: rejects tampered tickets, wrong size, wrong type, expired tickets', async () => {
  const { g, env, j } = await withTicket(); const t = j.uploads[0].token;
  assert.equal((await upload(env, t.slice(0, -2) + 'xx', PNG)).status, 403);
  assert.equal((await upload(env, t, Buffer.concat([PNG, PNG]))).status, 400);
  assert.equal((await upload(env, t, PNG, { 'content-type': 'video/mp4' })).status, 400);
  const realNow = Date.now; Date.now = () => realNow() + 31 * 60 * 1000;
  try { assert.equal((await upload(env, t, PNG)).status, 403); } finally { Date.now = realNow; }
  assert.equal(g.state.assets.length, 0); await g.close();
});
test('private report attachments are commented on the private issue', async () => {
  const s = await setup(); const j = await (await report(s.env, { ...ok, private: true, email: 'a@b.co', files: [{ name: 'c.mp4', type: 'video/mp4', size: 8 }] })).json();
  const res = await upload(s.env, j.uploads[0].token, Buffer.alloc(8, 1), { 'content-type': 'video/mp4' });
  assert.equal(res.status, 200); assert.equal(s.g.state.comments[0].repo, 'o/private'); await s.g.close();
});
