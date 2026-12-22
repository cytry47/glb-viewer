// Worn view: serves the kit page that shows a cosmetic on all 6 classes. For this machine only (127.0.0.1).
// usage: node start.mjs [port] [--library <cosmetics library folder>] [--with-parent]
//   port           default 4233
//   --library      or env WORN_LIBRARY; default: Asset Library/ours/cosmetics/library in the HQ folder
//   --with-parent  stop when stdin closes: a caller that spawns this with a stdin pipe and dies leaves nothing behind
// Prints "worn ready <address>" once it answers. The kit's dev server runs inside this process, so killing this one stops all.
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), args = process.argv.slice(2);
const opt = n => { const i = args.indexOf(n); return i < 0 ? null : args.splice(i, 2)[1]; };
const LIB = path.resolve(opt('--library') || process.env.WORN_LIBRARY || path.join(HERE, '../../../../../Asset Library/ours/cosmetics/library'));
if (args.includes('--with-parent')) { process.stdin.on('end', () => process.exit(0)).on('error', () => process.exit(0)).resume(); }
const PORT = Number(args.find(a => /^\d+$/.test(a)) || 4233), COPY = path.join(HERE, 'client/cosmetics'), MARK = path.join(LIB, 'items.json');
const die = m => { console.error('worn: ' + m); process.exit(1); };

// ---------- the kit and the cosmetics, both as plain copies ----------
if (!fs.existsSync(MARK)) die('no items.json in the library folder; give it with --library');
const KIT = path.join(HERE, 'node_modules/@pupkins');
if (!fs.existsSync(path.join(KIT, 'create/cli.mjs'))) {
  const from = path.join(LIB, '../pilot/bench/node_modules/@pupkins');
  if (!fs.existsSync(from)) die('the kit is missing: copy node_modules/@pupkins into this folder');
  fs.cpSync(from, KIT, { recursive: true, dereference: true });
}
const list = (d, rel = '') => fs.readdirSync(path.join(d, rel), { withFileTypes: true }).flatMap(e => e.isDirectory() ? list(d, path.join(rel, e.name)) : path.join(rel, e.name));
function sync() { // changed files first, items.json last, then what is gone from the library
  const now = list(LIB).sort((a, b) => (a === 'items.json') - (b === 'items.json')); let n = 0;
  for (const f of now) {
    const a = path.join(LIB, f), b = path.join(COPY, f), s = fs.statSync(a), t = fs.statSync(b, { throwIfNoEntry: false });
    if (t && t.size === s.size && Math.abs(t.mtimeMs - s.mtimeMs) < 2) continue;
    fs.mkdirSync(path.dirname(b), { recursive: true }); fs.copyFileSync(a, b); fs.utimesSync(b, s.atime, s.mtime); n++;
  }
  for (const f of list(COPY)) if (!now.includes(f)) { fs.rmSync(path.join(COPY, f)); n++; }
  return n;
}
const trySync = () => { try { const n = sync(); if (n) console.log(`worn: ${n} cosmetics files copied`); } catch (e) { console.error('worn: copy failed: ' + e.message); wait = setTimeout(trySync, 3000); } };
let wait; trySync();
fs.watchFile(MARK, { interval: 1000 }, s => { if (s.mtimeMs) { clearTimeout(wait); wait = setTimeout(trySync, 1500); } }); // the kit reloads the page after a copy

// ---------- the kit's dev server, in this process, on a free inner port ----------
const inner = await new Promise(ok => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
process.env.PUPKINS_NO_BROWSER = '1'; process.chdir(HERE);
const cli = path.join(KIT, 'create/cli.mjs'); process.argv = [process.argv[0], cli, 'dev', '--port', String(inner)];
await import(pathToFileURL(cli).href);
const up = () => new Promise(ok => { const r = http.get({ host: '127.0.0.1', port: inner, path: '/client/index.html', timeout: 2000 }, a => { a.resume(); ok(a.statusCode === 200); }); r.on('error', () => ok(false)); r.on('timeout', () => r.destroy()); });
for (let i = 0; !await up(); i++) { if (i > 80) die('the kit dev server did not start'); await new Promise(ok => setTimeout(ok, 250)); }

// ---------- the door: same files and headers as the kit sends, except who may show the page in a frame ----------
// The kit's CSP lets only its own hub do that (frame-ancestors http://localhost:<port>). Here it is the Asset Library page and nobody else.
const HOSTS = [`127.0.0.1:${PORT}`, `localhost:${PORT}`], FRAME = 'frame-ancestors http://127.0.0.1:4232 http://localhost:4232';
const OPEN = /^\/($|\?|client\/|assets\/|node_modules\/@pupkins\/create\/|__pupkins\/(live|live\.js|guard\.js|report)(\?|$))/;
const door = http.createServer((q, a) => {
  if (!HOSTS.includes(q.headers.host) || !OPEN.test(q.url) || !(q.method === 'GET' || q.method === 'HEAD' || q.url === '/__pupkins/report')) { a.writeHead(404).end('Not found'); return; }
  const r = http.request({ host: '127.0.0.1', port: inner, path: q.url, method: q.method, headers: { ...q.headers, host: `127.0.0.1:${inner}` } }, b => {
    const h = { ...b.headers }, csp = h['content-security-policy']; if (csp) h['content-security-policy'] = csp.replace(/frame-ancestors[^;]*/, FRAME);
    a.writeHead(b.statusCode, h); a.flushHeaders(); b.pipe(a);
  });
  r.on('error', () => { if (!a.headersSent) a.writeHead(502); a.end(); }); a.on('close', () => r.destroy()); q.pipe(r);
});
door.on('error', e => die(e.code === 'EADDRINUSE' ? `port ${PORT} is already in use` : e.message));
door.listen(PORT, '127.0.0.1', () => console.log(`worn ready http://127.0.0.1:${PORT}/client/index.html`));
