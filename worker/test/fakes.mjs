// In-memory fakes: GitHub (issues, comments, releases, asset uploads), Turnstile siteverify, and a KV namespace.
import http from 'node:http';

export function fakeKV() {
  const m = new Map();
  return { get: async (k) => (m.has(k) ? m.get(k) : null), put: async (k, v) => { m.set(k, v); }, _m: m };
}

export async function startFakeGithub(port = 0) {
  const state = { issues: [], comments: [], releases: [], assets: [], turnstile: [], n: {} };
  const server = http.createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks); const url = new URL(req.url, 'http://x');
    const send = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
    if (req.headers.authorization !== 'Bearer ghp_test' && !url.pathname.startsWith('/turnstile') && url.pathname !== '/__state') return send(401, { message: 'bad credentials' });
    let m;
    if (url.pathname === '/__state') return send(200, state);
    if (url.pathname === '/turnstile') { const p = new URLSearchParams(raw.toString()); state.turnstile.push(Object.fromEntries(p)); return send(200, { success: p.get('response') !== 'bad-token' }); }
    if ((m = url.pathname.match(/^\/repos\/([^/]+\/[^/]+)\/issues$/)) && req.method === 'POST') {
      const repo = m[1]; const number = (state.n[repo] = (state.n[repo] || 0) + 1); const body = JSON.parse(raw);
      if (repo.endsWith('/boom')) return send(500, {});
      state.issues.push({ repo, number, ...body }); return send(201, { number, html_url: `https://github.com/${repo}/issues/${number}` });
    }
    if ((m = url.pathname.match(/^\/repos\/([^/]+\/[^/]+)\/issues\/(\d+)\/comments$/))) { state.comments.push({ repo: m[1], number: +m[2], ...JSON.parse(raw) }); return send(201, {}); }
    if ((m = url.pathname.match(/^\/repos\/([^/]+\/[^/]+)\/releases\/tags\/(.+)$/))) { const r = state.releases.find((x) => x.repo === m[1]); return r ? send(200, r) : send(404, {}); }
    if ((m = url.pathname.match(/^\/repos\/([^/]+\/[^/]+)\/releases$/)) && req.method === 'POST') { const r = { id: 4242, repo: m[1], ...JSON.parse(raw) }; state.releases.push(r); return send(201, r); }
    if ((m = url.pathname.match(/^\/uploads\/repos\/([^/]+\/[^/]+)\/releases\/(\d+)\/assets$/))) {
      const name = url.searchParams.get('name'); state.assets.push({ repo: m[1], name, size: raw.length, head: raw.subarray(0, 8).toString('hex'), contentType: req.headers['content-type'], contentLength: req.headers['content-length'], chunked: req.headers['transfer-encoding'] });
      return send(201, { browser_download_url: `https://github.com/${m[1]}/releases/download/report-attachments/${name}` });
    }
    send(404, { message: 'no route ' + url.pathname });
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  const p = server.address().port;
  return { state, port: p, close: () => new Promise((r) => server.close(r)), base: `http://127.0.0.1:${p}` };
}

export const baseEnv = (g, extra = {}) => ({
  GITHUB_TOKEN: 'ghp_test', TURNSTILE_SECRET: 'secret', TICKET_SECRET: 'ticket-secret', IP_SALT: 'salt',
  PUBLIC_REPO: 'o/public', PRIVATE_REPO: 'o/private', ATTACH_REPO: 'o/attach', ALLOWED_ORIGINS: '', BLOCKED_IPS: '',
  GITHUB_API: g.base, GITHUB_UPLOADS: g.base + '/uploads', TURNSTILE_VERIFY_URL: g.base + '/turnstile', KV: fakeKV(), ...extra,
});
