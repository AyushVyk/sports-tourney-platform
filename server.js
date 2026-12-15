// Local demo server for the School Sports Tournament Platform.
// No dependencies: run `node server.js` and open http://localhost:3000
//
// The back end itself lives in public/engine.js so the same code can also run in the browser
// (the static GitHub Pages build). This file only adds HTTP, static files and Node's native crypto.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createEngine } = require('./public/engine.js');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC = path.join(__dirname, 'public');

const engine = createEngine({
  hmac: (keyHex, data) => crypto.createHmac('sha256', Buffer.from(keyHex, 'hex')).update(data).digest('hex'),
  randomHex: (n) => crypto.randomBytes(n).toString('hex'),
});
setInterval(engine.tick, 3000);

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

async function handler(req, res) {
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname.startsWith('/api/')) {
    let body = {};
    if (req.method === 'POST' || req.method === 'DELETE') {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      try { body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}; } catch { body = {}; }
    }
    const out = engine.request(req.method, u.pathname + u.search, body);
    if (out.raw != null) {
      res.writeHead(out.status, { 'Content-Type': out.type, 'Cache-Control': 'no-store' });
      return res.end(out.raw);
    }
    res.writeHead(out.status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify(out.data));
  }
  let file = path.normalize(path.join(PUBLIC, decodeURIComponent(u.pathname)));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  if (u.pathname === '/' || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(PUBLIC, 'index.html');
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
}

http.createServer(handler).listen(PORT, () => {
  console.log(`\n  Inter-School Sports Championship — local demo`);
  console.log(`  ➜  http://localhost:${PORT}\n`);
  console.log('  All schools, students and phone numbers are dummy data. Press Ctrl+C to stop.\n');
});
