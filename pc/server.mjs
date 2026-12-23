// Asset Library, PC side: one small read-only server for this machine only (127.0.0.1). No packages needed.
// Reads the folders in roots.json (kept out of git), groups files into cards, tells open pages when files change.
// It never writes, renames or deletes a model. It writes only: .cache/ (pictures, header cache) and the marks file.
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CACHE = path.join(HERE, '.cache'), THUMBS = path.join(CACHE, 'thumbs');
fs.mkdirSync(THUMBS, { recursive: true });
const CFG = JSON.parse(fs.readFileSync(path.join(HERE, 'roots.json'), 'utf8'));
const PORT = CFG.port || 4232;
const ROOTS = Object.fromEntries(CFG.roots.map(r => [r.id, { ...r, dir: path.resolve(HERE, r.dir) }]));
const MARKS = path.resolve(HERE, CFG.marks);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.wasm': 'application/wasm', '.woff2': 'font/woff2' };
const SERVE = /\.(glb|gltf|bin|png|jpe?g|webp)$/i;

// ---------- header cache: triangles, animations, materials from the GLB's JSON part only ----------
const HEADS = path.join(CACHE, 'heads.json');
let heads = {}; try { heads = JSON.parse(fs.readFileSync(HEADS, 'utf8')); } catch { /* first run */ }
async function head(file, size, mtime) {
  const old = heads[file]; if (old && old.s === size && old.m === mtime) return old;
  const out = { s: size, m: mtime, tris: 0, anims: 0, mats: 0, skin: 0 };
  let fh; try {
    let j;
    if (/\.gltf$/i.test(file)) j = JSON.parse(await fsp.readFile(file, 'utf8'));
    else {
      fh = await fsp.open(file); const h = Buffer.alloc(20); await fh.read(h, 0, 20, 0);
      if (h.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB');
      const b = Buffer.alloc(h.readUInt32LE(12)); await fh.read(b, 0, b.length, 20); j = JSON.parse(b.toString('utf8'));
    }
    const per = (j.meshes || []).map(m => m.primitives.reduce((n, p) => { const a = j.accessors?.[p.indices ?? p.attributes.POSITION]; return n + (a ? a.count / 3 : 0); }, 0));
    out.tris = Math.round((j.nodes || []).reduce((n, o) => n + (o.mesh != null ? per[o.mesh] || 0 : 0), 0));
    out.anims = (j.animations || []).length; out.mats = (j.materials || []).length; out.skin = (j.skins || []).length;
  } catch (e) { out.bad = String(e.message || e); } finally { await fh?.close(); }
  return heads[file] = out;
}

// ---------- index ----------
const WORK = /(^|\/)(work|prev|raw(_r\d+)?|try|t\d+|partcolour[^/]*|out_recut|_[^/]*|[a-z]+_work|r\d+|v\d[^/]*|pilot|bench|tools|_work|beds_work)(\/|$)/i;
const GENERIC = /^(model|scene|item|mesh|index|lite|reuse|clips|run)$/i;
const CATS = [
  ['Trees & plants', /\b(tree|pine|palm|bush|flower|fern|grass|plant|mushroom|shroom|leaf|log|stump|cactus|tulip|daisy|willow|ivy|crop|hedge|garden)(s|es)?\b/],
  ['Rocks & ground', /\b(rock|stone|cliff|spire|crystal|tile|road|path|ground|isle|island|ice|terrain|bridge)(s|es)?\b/],
  ['Buildings', /\b(house|shop|tower|castle|cottage|wall|roof|door|gate|fence|window|mausoleum|building|kennel|windmill|tent|barn|stairs)(s|es)?\b/],
  ['Food & treats', /\b(treat|cookie|cake|donut|macaron|food|apple|fruit|pizza|cupcake|bowl|plate|bread|candy|drink|cup)(s|es)?\b/],
  ['Toys & games', /\b(toy|ball|plush|balloon|game|dice|puzzle|kite|train|car|kart)(s|es)?\b/],
  ['Furniture', /\b(bed|chair|table|sofa|lamp|shelf|bench|desk|rug|cabinet|bookcase|bath|tub|sink|mirror|lantern|kitchen|lounge|toilet|shower|stool|television|fridge)(s|es)?\b/],
];
const nice = s => { s = s.replace(/[_\-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/\s+/g, ' ').trim().toLowerCase(); return s ? s[0].toUpperCase() + s.slice(1) : s; };
const clean = n => n.replace(/\.(glb|gltf)$/i, '').replace(/\(.*?\)/g, '').replace(/\s*3d model\s*/i, '').replace(/^(\d+|[A-Z]\d+[a-z]?)_/, '').replace(/^(nature|mg[ab]|clothing|headacc|faceacc|hair)_/i, '').replace(/_(master|near|far|lite|game|hi|lo)$/i, '').trim();
function walk(dir, out = [], rel = '') {
  let list; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of list) {
    if (e.name.startsWith('.') || e.name === 'node_modules' || e.isSymbolicLink()) continue;
    const r = rel ? rel + '/' + e.name : e.name, p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out, r);
    else if (/\.(glb|gltf)$/i.test(e.name)) { const s = fs.statSync(p); out.push({ rel: r, abs: p, size: s.size, m: Math.round(s.mtimeMs) }); }
  }
  return out;
}
let last = ''; let index = { cards: [], roots: [], at: 0 }, first; const ready = new Promise(ok => { first = ok; });
async function build() {
  const t = Date.now(), cards = new Map(), seen = new Set(), roots = [];
  for (const r of Object.values(ROOTS)) {
    const on = fs.existsSync(r.dir), files = on ? walk(r.dir).filter(f => !(r.skip || []).some(x => f.rel.startsWith(x))) : [];
    roots.push({ id: r.id, name: r.name, on, files: files.length });
    let i = 0; const heavy = r.stream; // streamed folders (Drive): names and sizes only, nothing is pulled down
    await Promise.all(Array.from({ length: 16 }, async () => { while (i < files.length) { const f = files[i++]; f.h = heavy ? {} : await head(f.abs, f.size, f.m); } }));
    for (const f of files) {
      const base = f.rel.split('/').pop(), dup = base.toLowerCase() + '|' + f.size;
      if (heavy && seen.has(dup)) continue; seen.add(dup);
      const col = CFG.collections.find(c => c.root === r.id && f.rel.startsWith(c.path)) || { id: 'other', name: 'Other' };
      let nm = clean(base); if (GENERIC.test(nm)) nm = f.rel.split('/').slice(-3, -1).filter(s => !WORK.test(s)).pop() || nm;
      const dir = path.posix.dirname(f.rel);
      if (col.id === 'wardrobe') { const w = f.rel.slice(col.path.length).split('/'); if (w.length > 2 && !WORK.test(f.rel)) nm = /^batch/i.test(w[0]) ? (WORK.test(w[1] + '/') ? nm : w[1]) : w[0] + ' ' + w[1]; } // <outfit>/<item>/... or batch1/<item>/...
      const key = col.id + '|' + (col.merge ? '' : dir + '|') + nm.toLowerCase().replace(/[_\-\s]+/g, ' ');
      const old = WORK.test(f.rel.slice(col.path?.length || 0)), far = /_far\./i.test(base);
      const master = !old && (/_master\.|(^|\/)(masters|GLB|from_tripo)\//.test(f.rel) || (f.h.tris || 0) > 100000);
      const kind = old ? 'old' : far ? 'far' : master ? 'master' : 'game';
      const c = cards.get(key) || cards.set(key, { id: crypto.createHash('sha1').update(key).digest('hex').slice(0, 12), name: nice(nm), col: col.id, yaw: col.yaw || 0, cat: '', files: [] }).get(key);
      c.files.push({ p: r.id + '/' + f.rel, kind, size: f.size, m: f.m, tris: f.h.tris || 0, anims: f.h.anims || 0, skin: f.h.skin || 0, bad: f.h.bad, t: crypto.createHash('sha1').update(`3|${f.rel}|${f.size}|${f.m}`).digest('hex').slice(0, 16) });
    }
  }
  const rank = { game: 0, master: 1, far: 2, old: 3 };
  for (const c of cards.values()) {
    c.files.sort((a, b) => rank[a.kind] - rank[b.kind] || b.m - a.m);
    c.work = c.files[0].kind === 'old'; c.m = Math.max(...c.files.map(f => f.m)); c.t = c.files[0].t;
    c.cat = CFG.collections.find(x => x.id === c.col)?.cat || (c.files.some(f => f.skin) ? 'Characters' : CATS.find(([, re]) => re.test(c.name.toLowerCase()))?.[0] || 'Props');
  }
  index = { cards: [...cards.values()].sort((a, b) => b.m - a.m), collections: CFG.collections.filter((c, i, a) => a.findIndex(x => x.id === c.id) === i).map(({ id, name }) => ({ id, name })), games: CFG.games, pup: CFG.pup, roots, wardrobe: wardrobe(), thumbs: fs.readdirSync(THUMBS).map(f => f.slice(0, 16)), at: Date.now(), ms: Date.now() - t };
  fs.writeFileSync(HEADS, JSON.stringify(heads));
  try { relink(); } catch (e) { console.error('marks file:', e.message); }
  console.log(`index: ${index.cards.length} cards from ${roots.map(r => r.name + ' ' + r.files).join(' + ')} files in ${index.ms} ms`);
  const now = crypto.createHash('sha1').update(JSON.stringify([index.cards, index.wardrobe, index.roots])).digest('hex'); if (now === last) return; last = now; // same content: open pages stay as they are
  for (const s of clients) s.write(`data: ${index.at}\n\n`);
}
function wardrobe() {
  if (!CFG.wardrobe) return null;
  const { root, path: p } = CFG.wardrobe;
  try { const j = JSON.parse(fs.readFileSync(path.join(ROOTS[root].dir, p, 'items.json'), 'utf8')); return { base: root + '/' + p, items: j.items, themes: j.themes || [], outfits: j.outfits || [], worn: CFG.wardrobe.worn || {} }; } catch { return null; }
}
const clients = new Set(); let timer = 0, busy = false;
function again() { clearTimeout(timer); timer = setTimeout(async () => { if (busy) return again(); busy = true; try { await build(); } catch (e) { console.error(e); } busy = false; }, 1200); }
for (const r of Object.values(ROOTS)) if (!r.stream && fs.existsSync(r.dir)) fs.watch(r.dir, { recursive: true }, (_, f) => { if (!f || /\.(glb|gltf)$|items\.json$/i.test(f)) again(); }).on('error', e => console.error('watch', e.message));
// folders that come and go (Drive): look once a minute whether they appeared or left
setInterval(() => { if (index.roots.some(r => ROOTS[r.id].stream && fs.existsSync(ROOTS[r.id].dir) !== r.on)) again(); }, 60000).unref();

// ---------- marks (which model goes into which game) ----------
// models = what the page saves; byGame = the same, sorted per game, for the game chats to read. Paths start at the HQ folder.
const NOTE = 'Written by the Asset Library page: the owner decides there. Game chats: read byGame, never edit. cosmetic = item id in the wardrobe library.';
const hqPath = p => p.startsWith('pc/') ? 'Asset Library/' + p.slice(3) : p.replace(/^drive\//, 'Google Drive: 3D Assets/');
const readMarks = () => { if (!fs.existsSync(MARKS)) return { note: NOTE, byGame: {}, models: {} }; return JSON.parse(fs.readFileSync(MARKS, 'utf8')); }; // a broken file is an error, never silently replaced
function writeMarks(all) {
  all.byGame = Object.fromEntries(CFG.games.map(g => [g.id, Object.values(all.models).filter(m => m.games.includes(g.id)).map(({ name, path, cosmetic }) => ({ name, path, ...(cosmetic && { cosmetic }) })).sort((a, b) => a.name.localeCompare(b.name))]));
  fs.writeFileSync(MARKS + '.tmp', JSON.stringify({ note: NOTE, byGame: all.byGame, models: all.models }, null, 1)); fs.renameSync(MARKS + '.tmp', MARKS); return all;
}
const wearOf = id => id.startsWith('wear:') && index.wardrobe?.items.find(x => 'wear:' + x.id === id);
function setMark({ id, games, fav }) {
  id = String(id); const w = wearOf(id), c = w || index.cards.find(x => x.id === id); if (!c) throw new Error('unknown model');
  const all = readMarks(), ok = new Set(CFG.games.map(g => g.id)); games = (games || []).filter(g => ok.has(g));
  if (!games.length && !fav) delete all.models[id];
  else all.models[id] = { name: c.name, col: w ? 'wardrobe' : c.col, games, fav: !!fav, path: hqPath(w ? index.wardrobe.base + w.folder : c.files[0].p), ...(w && { cosmetic: w.id }), at: new Date().toISOString() };
  return writeMarks(all);
}
// a model that moved to another folder keeps its marks, if exactly one card has the same name in the same collection
function relink() {
  const all = readMarks(), ids = new Set(index.cards.map(c => c.id)); let n = 0;
  for (const [id, m] of Object.entries(all.models)) { if (id.startsWith('wear:')) continue; const c = ids.has(id) ? index.cards.find(x => x.id === id) : (l => l.length === 1 && !all.models[l[0].id] ? l[0] : null)(index.cards.filter(x => x.name === m.name && x.col === m.col)); if (!c) continue; const path = hqPath(c.files[0].p); if (c.id === id && m.path === path) continue; delete all.models[id]; all.models[c.id] = { ...m, path }; n++; }
  if (n) writeMarks(all);
}
function reveal(rel) { // show a file in Windows Explorer; only files the library already lists
  const known = index.cards.some(c => c.files.some(f => f.p === rel)) || index.wardrobe?.items.some(w => index.wardrobe.base + w.folder === rel); if (!known) throw new Error('unknown file');
  const i = rel.indexOf('/'), f = path.join(ROOTS[rel.slice(0, i)].dir, rel.slice(i + 1)), dir = fs.statSync(f).isDirectory();
  spawn('explorer.exe', [dir ? `"${f}"` : `/select,"${f}"`], { windowsVerbatimArguments: true, detached: true, stdio: 'ignore' }).unref();
}
// clothes in 3D: a page of the Pupkins kit (the class bodies may only be loaded there), started when it is first needed
let worn = null; const WORN = path.join(HERE, 'worn', 'start.mjs'), WPORT = PORT + 1;
const up = () => new Promise(ok => { const r = http.get({ host: '127.0.0.1', port: WPORT, path: '/client/index.html', timeout: 1500 }, x => { x.resume(); ok(x.statusCode === 200); }); r.on('error', () => ok(false)).on('timeout', () => { r.destroy(); ok(false); }); });
async function startWorn() {
  if (!fs.existsSync(WORN)) return { ok: false }; if (await up()) return { ok: true, port: WPORT };
  if (!worn) { worn = spawn(process.execPath, [WORN, String(WPORT), '--with-parent'], { stdio: ['pipe', 'inherit', 'inherit'], windowsHide: true, env: { ...process.env, WORN_LIBRARY: path.join(ROOTS[CFG.wardrobe.root].dir, CFG.wardrobe.path) } }); worn.on('exit', () => { worn = null; }); }
  for (let i = 0; i < 50; i++) { await new Promise(r => setTimeout(r, 400)); if (await up()) return { ok: true, port: WPORT }; }
  return { ok: false };
}
const bye = () => { worn?.kill(); process.exit(0); }; process.on('SIGINT', bye); process.on('SIGTERM', bye); process.on('exit', () => worn?.kill());

// ---------- http ----------
const body = (req, max) => new Promise((ok, no) => { const b = []; let n = 0; req.on('data', d => { n += d.length; if (n > max) { no(new Error('too big')); req.destroy(); } else b.push(d); }).on('end', () => ok(Buffer.concat(b))).on('error', no); });
function inside(root, rel) { // the real path, only if it stays inside root
  const p = path.resolve(root, rel); let real; try { real = fs.realpathSync(p); } catch { return null; }
  const base = fs.realpathSync(root) + path.sep; return real.startsWith(base) ? real : null;
}
function send(req, res, file, cache) {
  const s = fs.statSync(file); if (!s.isFile()) return res.writeHead(404).end();
  const tag = `"${s.size}-${Math.round(s.mtimeMs)}"`, h = { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': cache || 'no-cache', etag: tag, 'x-content-type-options': 'nosniff' };
  if (req.headers['if-none-match'] === tag) return res.writeHead(304, h).end();
  res.writeHead(200, { ...h, 'content-length': s.size }); if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
}
const HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);
http.createServer(async (req, res) => {
  try {
    if (!HOSTS.has(req.headers.host)) return res.writeHead(403).end(); // another site pointing its name at this PC
    const u = new URL(req.url, `http://${req.headers.host}`), p = decodeURIComponent(u.pathname);
    if (req.method === 'POST') {
      if (!HOSTS.has((req.headers.origin || '').replace('http://', ''))) return res.writeHead(403).end(); // only our own page
      if (p === '/api/mark') return res.writeHead(200, { 'content-type': TYPES['.json'] }).end(JSON.stringify(setMark(JSON.parse(await body(req, 1e4)))));
      if (p === '/api/reveal') { reveal(String(JSON.parse(await body(req, 1e4)).path)); return res.writeHead(200, { 'content-type': TYPES['.json'] }).end('{}'); }
      if (p === '/api/worn') return res.writeHead(200, { 'content-type': TYPES['.json'] }).end(JSON.stringify(await startWorn()));
      const m = /^\/thumb\/([0-9a-f]{16})$/.exec(p);
      if (m) { const b = await body(req, 4e5); if (b.toString('latin1', 8, 12) !== 'WEBP') return res.writeHead(400).end(); await fsp.writeFile(path.join(THUMBS, m[1] + '.webp'), b); return res.writeHead(204).end(); }
      return res.writeHead(404).end();
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end();
    if (p === '/api/index') await ready;
    if (p === '/api/index') return res.writeHead(200, { 'content-type': TYPES['.json'], 'cache-control': 'no-store' }).end(JSON.stringify(index));
    if (p === '/api/marks') return res.writeHead(200, { 'content-type': TYPES['.json'], 'cache-control': 'no-store' }).end(JSON.stringify(readMarks()));
    if (p === '/api/live') { res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }); res.write(': hi\n\n'); clients.add(res); return void req.on('close', () => clients.delete(res)); }
    let m = /^\/thumb\/([0-9a-f]{16})$/.exec(p);
    if (m) { const f = path.join(THUMBS, m[1] + '.webp'); return fs.existsSync(f) ? send(req, res, f, 'max-age=31536000') : res.writeHead(404).end(); }
    m = /^\/file\/([a-z]+)\/(.+)$/.exec(p);
    if (m) { const r = ROOTS[m[1]], f = r && SERVE.test(m[2]) && inside(r.dir, m[2]); return f ? send(req, res, f) : res.writeHead(404).end(); }
    const f = inside(path.join(HERE, 'page'), '.' + (p === '/' ? '/index.html' : p));
    return f ? send(req, res, f) : res.writeHead(404).end();
  } catch (e) { console.error(e.message); if (!res.headersSent) res.writeHead(500); res.end(); }
}).on('error', e => { console.error(e.code === 'EADDRINUSE' ? 'already running' : e); process.exit(e.code === 'EADDRINUSE' ? 0 : 1); }).listen(PORT, '127.0.0.1', () => { console.log(`Asset Library on http://127.0.0.1:${PORT}/`); first(build().catch(e => console.error(e))); });
