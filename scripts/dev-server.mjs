// Local preview: serves dist/ and forwards /api/* to the Worker dev server. node scripts/dev-server.mjs [port] [workerPort]
import http from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
const port = Number(process.argv[2]) || 8765, workerPort = Number(process.argv[3]) || 8787, root = join(process.cwd(), 'dist');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json' };
http.createServer((req, res) => {
  if (req.url.startsWith('/api/')) {
    const p = http.request({ host: '127.0.0.1', port: workerPort, path: req.url, method: req.method, headers: req.headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    p.on('error', () => { res.writeHead(502); res.end('worker not running'); }); req.pipe(p); return;
  }
  let f = normalize(join(root, decodeURIComponent(req.url.split('?')[0])));
  if (!f.startsWith(root)) { res.writeHead(403); return res.end(); }
  try { if (statSync(f).isDirectory()) f = join(f, 'index.html'); statSync(f); } catch { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'content-type': types[extname(f)] || 'application/octet-stream' }); createReadStream(f).pipe(res);
}).listen(port, '0.0.0.0', () => console.log('dev server on', port, '-> worker', workerPort));
