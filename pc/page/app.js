import { Stage, thumb } from './stage.js';
const $ = s => document.querySelector(s), phone = matchMedia('(max-width:820px)');
const el = (t, a = {}, ...k) => { const e = Object.assign(document.createElement(t), a); e.append(...k.filter(x => x != null)); return e; };
const num = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(n < 1e4 ? 1 : 0) + 'k' : String(n);
const mb = b => b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
const KIND = { game: 'Game copy', master: 'Master', far: 'Far copy', old: 'Older try' };
const SLOT = { head: 'Hats', face: 'Face', neck: 'Neck', body: 'Tops', legs: 'Pants and skirts', onepiece: 'Suits', back: 'Back', feet: 'Shoes', tail: 'Tail', hand: 'In the paw' };
const label = (l, id) => l?.find(x => x.id === id)?.name || id[0].toUpperCase() + id.slice(1).replace(/_/g, ' ');
let ix, marks = {}, cards = [], shown = [], sel = null, st = { theme: '', col: 'all', cat: '', game: '', q: '', sort: 'new' };
const stage = new Stage($('#cv'));
const api = (p, o) => fetch(p, o).then(r => { if (!r.ok) throw new Error('The library server said no (' + r.status + ')'); return r.json(); });
let tt; const toast = m => { $('#toast').textContent = m; $('#toast').className = 'on'; clearTimeout(tt); tt = setTimeout(() => $('#toast').className = '', 2600); };

// ---------- data ----------
async function pull() {
  const [i, m] = await Promise.all([api('/api/index'), api('/api/marks')]); ix = i; marks = m.models; stage.pupPath = ix.pup;
  const own = w => ix.cards.find(c => c.col === 'wardrobe' && (c.files.some(f => w.master && f.p.endsWith('/cosmetics/' + w.master)) || c.name.toLowerCase() === w.name.toLowerCase())); // the model files behind a wardrobe item
  const wear = (ix.wardrobe?.items || []).map(w => ({ id: 'wear:' + w.id, name: w.name, col: 'wardrobe', kinds: [SLOT[w.slot] || w.slot], themes: (w.themes || []).map(t => label(ix.wardrobe.themes, t)), wear: w, m: Date.parse(w.added) || 0, extra: [w.outfit && label(ix.wardrobe.outfits, w.outfit), ...(w.tags || [])].join(' '), pic: '/file/' + ix.wardrobe.base + w.picture, worn: ix.wardrobe.worn[w.id], files: own(w)?.files || [] }));
  const inWear = new Set((ix.wardrobe?.items || []).map(own));
  for (const t of ix.thumbs) have.add(t);
  cards = [...wear, ...ix.cards.filter(c => !c.work && !(c.col === 'wardrobe' && inWear.has(c)))];
  for (const c of cards) c.kinds ??= [c.cat];
  for (const c of cards) c.s = (c.name + ' ' + c.kinds.join(' ') + ' ' + (c.themes || []).join(' ') + ' ' + (c.extra || '') + ' ' + colName(c.col) + ' ' + (c.files[0]?.p || '')).toLowerCase();
  draw();
}
const colName = id => ix.collections.find(c => c.id === id)?.name || '';
const isNew = c => Date.now() - c.m < 7 * 864e5;
function match(c, skip) {
  if (st.col && st.col !== 'all' && (st.col === 'fav' ? !marks[c.id]?.fav : st.col === 'marked' ? !marks[c.id]?.games.length : st.col === 'new' ? !isNew(c) : c.col !== st.col)) return false;
  if (st.cat && skip !== 'cat' && !c.kinds.includes(st.cat)) return false;
  if (st.theme && skip !== 'theme' && !c.themes?.includes(st.theme)) return false;
  if (st.game && !marks[c.id]?.games.includes(st.game)) return false;
  return st.q.toLowerCase().split(/\s+/).every(w => c.s.includes(w));
}

// ---------- pictures: visible cards first, two at a time, kept on the PC ----------
const queue = []; let running = 0;
const seen = new IntersectionObserver(es => { for (const e of es) { if (e.isIntersecting) { if (!queue.includes(e.target)) queue.push(e.target); } else { const i = queue.indexOf(e.target); if (i >= 0) queue.splice(i, 1); } } pump(); }, { rootMargin: '250px' });
const have = new Set();
async function pump() {
  while (running < 2 && queue.length) {
    const im = queue.shift(), c = im.card; if (!im.isConnected || im.src) continue; running++;
    (async () => {
      const f = c.files[0], u = '/thumb/' + f.t;
      if (!have.has(f.t)) { const b = await thumb(f.p, c.yaw); if (!b) throw 0; await fetch(u, { method: 'POST', body: b }); }
      have.add(f.t); im.src = u; seen.unobserve(im);
    })().catch(() => { im.classList.add('bad'); im.alt = 'No picture'; seen.unobserve(im); }).finally(() => { running--; pump(); });
  }
}
function pic(c) { const im = el('img', { alt: '', draggable: false }); im.card = c; im.onload = () => im.classList.add('on'); if (c.pic) im.src = c.pic; else seen.observe(im); return im; }

// ---------- cards and lists ----------
const dots = c => { const d = el('span', { className: 'dots' }); for (const g of marks[c.id]?.games || []) d.append(el('i', { className: 'g-' + g, title: ix.games.find(x => x.id === g)?.name })); return d; };
function card(c) {
  const b = el('button', { className: 'card' + (sel?.id === c.id ? ' sel' : ''), title: c.name, onclick: () => open(c) }, el('span', { className: 'pic' }, pic(c)), el('b', { textContent: c.name }), dots(c), c.wear?.status === 'test' ? el('span', { className: 'badge', textContent: 'Test' }) : null);
  if (marks[c.id]?.fav) b.classList.add('fav'); b.card = c; return b;
}
let more; const tail = new IntersectionObserver(e => e[0].isIntersecting && more?.(), { rootMargin: '900px' });
function grid(list, box) { const g = el('div', { className: 'grid' }), end = el('div'); let i = 0; box.append(g, end); tail.disconnect(); more = () => { g.append(...list.slice(i, i += 60).map(card)); if (i >= list.length) tail.disconnect(); else { tail.unobserve(end); tail.observe(end); } }; tail.observe(end); more(); }
function order(l) { return st.sort === 'name' ? [...l].sort((a, b) => a.name.localeCompare(b.name)) : st.sort === 'big' ? [...l].sort((a, b) => (b.files[0]?.tris || 0) - (a.files[0]?.tris || 0)) : [...l].sort((a, b) => b.m - a.m); }
const go = o => { Object.assign(st, o); draw(); scrollTo(0, 0); $('#main').scrollTo(0, 0); };
function rail() {
  const n = {}; for (const c of cards) n[c.col] = (n[c.col] || 0) + 1;
  const cols = [['all', 'Everything', cards.length], ['new', 'New', cards.filter(isNew).length], ['fav', 'Favourites', cards.filter(c => marks[c.id]?.fav).length], ['marked', 'Marked', cards.filter(c => marks[c.id]?.games.length).length], ...ix.collections.filter(c => n[c.id]).map(c => [c.id, c.name, n[c.id]])];
  $('#cols').replaceChildren(...cols.map(([id, name, k]) => el('button', { className: st.col === id ? 'on' : '', onclick: () => go({ col: id, cat: '', theme: '' }) }, name, k ? el('small', { textContent: k }) : null)));
}
function draw() {
  const list = $('#list'), chips = $('#chips'); rail();
  shown = order(cards.filter(c => match(c))); list.replaceChildren(); chips.replaceChildren();
  const cats = [...new Set(cards.filter(c => match(c, 'cat')).flatMap(c => c.kinds))].sort();
  if (cats.length > 1) chips.append(...['', ...cats].map(k => el('button', { className: 'chip' + (st.cat === k ? ' on' : ''), textContent: k || 'All kinds', onclick: () => go({ cat: k }) })));
  if ((st.col === 'marked' || st.game) && shown.length) list.append(el('div', { className: 'bar' }, shown.length + (shown.length === 1 ? ' model' : ' models'), el('button', { textContent: 'Copy this list', onclick: copyList })));
  if (shown.length) grid(shown, list); else list.append(el('p', { className: 'none', textContent: st.col === 'fav' ? 'No favourites yet. Open a model and press the heart.' : st.col === 'marked' || st.game ? 'Nothing marked here yet. Pick a model and press Den, LPS, Other game or Maybe.' : 'Nothing here matches. Try a shorter word or another collection.' }));
  const themes = st.col === 'wardrobe' ? [...new Set(cards.filter(c => match(c, 'theme')).flatMap(c => c.themes || []))].sort() : [];
  if (themes.length > 1 || st.theme) { const m = el('select', { id: 'theme', ariaLabel: 'Theme', onchange: e => go({ theme: e.target.value }) }, ...['', ...new Set([...themes, st.theme].filter(Boolean))].map(t => el('option', { value: t, textContent: t || 'All themes' }))); m.value = st.theme; chips.append(m); }
  chips.append(el('span', { className: 'gap' }), ...ix.games.map(g => el('button', { className: 'chip mark g-' + g.id + (st.game === g.id ? ' on' : ''), title: 'Show models marked for ' + g.name, onclick: () => go({ game: st.game === g.id ? '' : g.id }) }, el('i'), g.name)));
  if (!sel && shown.length && !phone.matches) open(shown[0]);
}

const where = p => p.startsWith('pc/') ? 'Asset Library/' + p.slice(3) : p;
const pathOf = c => where(c.wear ? ix.wardrobe.base + c.wear.folder : c.files[0].p);
const copy = (t, ok) => navigator.clipboard.writeText(t).then(() => toast(ok), () => toast('The browser blocked copying'));
const copyList = () => copy(shown.map(c => `${c.name} [${(marks[c.id]?.games || []).map(g => ix.games.find(x => x.id === g)?.name).join(', ')}] ${pathOf(c)}`).join('\n'), 'List copied');

// ---------- clothes on the six pups (a kit page in a frame) ----------
let frame = null, wornUp = null;
async function wearIt(c, colour) {
  wornUp ??= api('/api/worn', { method: 'POST', body: '{}' }).catch(() => ({ ok: false })); $('#load').textContent = 'Getting the pups ready'; const r = await wornUp; if (sel?.id !== c.id || cur) return; $('#load').textContent = '';
  if (!r.ok) { wornUp = null; const w = $('#worn'); w.hidden = false; w.src = c.worn ? '/file/' + c.worn : c.pic; return; }
  const msg = { type: 'wear', item: c.wear.id, colour };
  if (frame) { frame.hidden = false; frame.contentWindow.postMessage(msg, frame.org); }
  else { frame = el('iframe', { title: 'Worn by all six pups' }); frame.org = `http://127.0.0.1:${r.port}`; frame.src = `${frame.org}/client/index.html?item=${encodeURIComponent(c.wear.id)}${colour ? '&colour=' + encodeURIComponent(colour) : ''}`; $('#stage').append(frame); }
}
addEventListener('message', e => { if (frame && e.source === frame.contentWindow && e.data?.type === 'worn-error') toast(String(e.data.text).slice(0, 120)); });

// ---------- one model ----------

async function open(c, file) {
  if (phone.matches && !document.body.classList.contains('viewing')) history.pushState({ model: 1 }, '');
  if (sel?.id !== c.id) hue = c.wear?.colours?.[0]?.id || ''; sel = c; document.body.classList.add('viewing'); document.querySelectorAll('.card.sel').forEach(e => e.classList.remove('sel')); const me = [...document.querySelectorAll('.card')].find(e => e.card.id === c.id); me?.classList.add('sel');
  const worn = c.wear && !file; dims = '…'; info(c, worn ? null : file || c.files[0]); $('#worn').hidden = true; if (frame) frame.hidden = true; $('#tools').hidden = $('#cv').hidden = !!worn;
  if (worn) { stage.clear(); return wearIt(c, hue); }
  file ||= c.files[0]; $('#load').textContent = 'Loading ' + mb(file.size);
  try { const r = await stage.show({ ...file, yaw: c.yaw }, c.yaw); if (!r) return; $('#load').textContent = ''; tools(r); dims = r.size.map(v => v < 10 ? v.toFixed(2) : v.toFixed(0)).join(' × '); if ($('#dims')) $('#dims').textContent = dims; }
  catch (e) { $('#load').textContent = 'This file does not open: ' + e.message; }
}
function close(fromHistory) { if (!document.body.classList.contains('viewing')) return; sel = null; stage.clear(); document.body.classList.remove('viewing'); if (fromHistory !== true && history.state?.model) history.back(); }
addEventListener('popstate', () => phone.matches && close(true));
function step(d) { const i = shown.findIndex(c => c.id === sel?.id), c = shown[i + d]; if (c) { open(c); [...document.querySelectorAll('.card')].find(e => e.card.id === c.id)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } }
function tools(r) {
  const t = (label, on, fn, key) => el('button', { className: on ? 'on' : '', title: key ? `${label} (${key})` : label, textContent: label, onclick: fn }), o = stage.opt, redo = (k, v) => stage.set(k, v).then(() => tools(r));
  const l = el('span', { className: 'seg' }, ...[['day', 'Day'], ['night', 'Night'], ['game', 'Game']].map(([k, n]) => t(n, o.light === k, () => redo('light', k))));
  const kids = [l, ix.pup && t('Pup for size', o.pup, () => redo('pup', !o.pup), 'P'), t('Compare', !!o.pair, () => pair(o.pair ? null : sel), 'C'), t('Wires', o.wire, () => redo('wire', !o.wire), 'W')];
  if (r.clips.length) { const s = el('select', { ariaLabel: 'Animation', onchange: e => stage.play(+e.target.value) }, el('option', { value: -1, textContent: 'Stand still' }), ...r.clips.map((n, i) => el('option', { value: i, textContent: n || 'Clip ' + (i + 1) }))); s.value = Math.min(o.clip, r.clips.length - 1); kids.push(s); }
  $('#tools').replaceChildren(...kids.filter(Boolean));
}
function pair(c) { // hold this model on the right, then pick any other one (or another version of it)
  stage.opt.pair = c ? { ...cur, yaw: c.yaw, name: c.name } : null; if (sel) open(sel, cur);
}
async function mark(c, ch) {
  const m = { games: [], fav: false, ...marks[c.id], ...ch };
  try { marks = (await api('/api/mark', { method: 'POST', body: JSON.stringify({ id: c.id, games: m.games, fav: m.fav }) })).models; } catch (e) { return toast('Not saved: ' + e.message); }
  rail(); if (sel?.id === c.id) info(c, cur); for (const e of document.querySelectorAll('.card')) if (e.card.id === c.id) { e.querySelector('.dots').replaceWith(dots(c)); e.classList.toggle('fav', !!marks[c.id]?.fav); }
}
let cur, hue = '', dims = '…';
function info(c, f) {
  cur = f; const m = marks[c.id] || { games: [] }, tog = g => mark(c, { games: m.games.includes(g) ? m.games.filter(x => x !== g) : [...m.games, g] });
  const fact = (k, v, id) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: v, id: id || '' }));
  const path = !f ? ix.wardrobe.base + c.wear.folder : f.p, cl = c.wear?.colours || [];
  const P = stage.opt.pair, pb = $('#pair'); pb.hidden = !P || !f; if (P && f) pb.replaceChildren(el('span', { textContent: P.p === f.p ? 'Now pick the model to compare' : P.name === c.name ? `${KIND[f.kind]} and ${KIND[P.kind].toLowerCase()}` : `${c.name} and ${P.name}` }), el('button', { textContent: 'Stop', onclick: () => pair(null) }));
  $('#info').replaceChildren(
    el('div', { className: 'title' }, el('h1', { textContent: c.name }), el('button', { className: 'heart' + (m.fav ? ' on' : ''), ariaLabel: 'Favourite', title: 'Favourite (F)', onclick: () => mark(c, { fav: !m.fav }) }, '♥')),
    el('p', { className: 'where', textContent: c.wear ? [...c.kinds, ...c.themes, c.wear.outfit && label(ix.wardrobe.outfits, c.wear.outfit) + ' outfit'].filter(Boolean).join(', ') : colName(c.col) + (colName(c.col).toLowerCase().includes(c.cat.toLowerCase()) ? '' : ', ' + c.cat.toLowerCase()) }),
    el('h3', { textContent: 'Goes into' }), el('div', { className: 'games' }, ...ix.games.map((g, i) => el('button', { className: 'game g-' + g.id + (m.games.includes(g.id) ? ' on' : ''), ariaPressed: m.games.includes(g.id), title: `Key ${i + 1}`, onclick: () => tog(g.id) }, el('i'), g.name))),
    !f ? el('dl', {}, fact('Triangles', num(c.wear.triangles)), fact('Size', c.wear.kb + ' KB'), fact('Fits', c.wear.classes.length + ' of 6')) : el('dl', {}, fact('Triangles', num(f.tris)), fact('File', mb(f.size)), fact('Size', dims, 'dims')),
    cl.length > 1 ? el('div', {}, el('h3', { textContent: 'Colours' }), el('div', { className: 'cols' }, ...cl.map(k => el('button', { className: hue === k.id ? 'on' : '', title: k.name, ariaLabel: k.name, style: `background:linear-gradient(135deg,${CSS.supports('color', k.main) ? k.main : '#888'} 62%,${CSS.supports('color', k.trim) ? k.trim : '#ccc'} 62%)`, onclick: () => { hue = k.id; open(c); } })))) : '',
    c.files.length > (c.wear ? 0 : 1) ? el('div', { className: 'vers' }, el('h3', { textContent: 'Versions' }), c.wear ? el('button', { className: f ? '' : 'on', onclick: () => open(c) }, el('span', { textContent: 'Worn by all six' })) : '', ...c.files.slice(0, 6).map(v => el('button', { className: v === f ? 'on' : '', onclick: () => open(c, v) }, el('span', { textContent: KIND[v.kind] }), el('small', { textContent: num(v.tris) + ' triangles' })))) : '',
    el('div', { className: 'acts' }, el('button', { textContent: 'Copy path', onclick: () => copy(where(path), 'Path copied') }), el('button', { textContent: 'Open folder', onclick: () => api('/api/reveal', { method: 'POST', body: JSON.stringify({ path }) }).catch(e => toast(e.message)) }), !f ? '' : el('a', { textContent: 'Download', href: '/file/' + f.p.split('/').map(encodeURIComponent).join('/'), download: f.p.split('/').pop() })));
}

// ---------- keys and wiring ----------
$('#q').oninput = e => { st.q = e.target.value.trim(); draw(); }; $('#sort').onchange = e => go({ sort: e.target.value }); $('#home').onclick = () => { $('#q').value = ''; go({ col: 'all', theme: '', cat: '', game: '', q: '' }); };
$('#close').onclick = () => close(); $('#prev').onclick = () => step(-1); $('#next').onclick = () => step(1);
addEventListener('keydown', e => {
  if (/INPUT|SELECT/.test(e.target.tagName)) { if (e.key === 'Escape') e.target.blur(); return; } if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === '/') { e.preventDefault(); return $('#q').focus(); } if (!sel) return; const k = e.key.toLowerCase(), g = ix.games[+k - 1];
  if (k === 'escape') { if (phone.matches) close(); else if (stage.opt.pair) pair(null); } else if (k === 'arrowright' || k === 'arrowdown') { e.preventDefault(); step(1); } else if (k === 'arrowleft' || k === 'arrowup') { e.preventDefault(); step(-1); }
  else if (g) $('#info').querySelector('.game.g-' + g.id).click(); else if (k === 'f') $('.heart').click(); else if ('pwc'.includes(k)) [...$('#tools').children].find(b => b.title.endsWith(`(${k.toUpperCase()})`))?.click();
});
pull().then(() => { let at = ix.at; new EventSource('/api/live').onmessage = async e => { if (+e.data !== at) { at = +e.data; const n = cards.length, m = $('#main'), y = [m.scrollTop, scrollY], k = document.querySelectorAll('.card').length; await pull(); while (document.querySelectorAll('.card').length < Math.min(k, shown.length)) more(); m.scrollTop = y[0]; scrollTo(0, y[1]); if (cards.length > n) toast(cards.length - n === 1 ? '1 new model' : cards.length - n + ' new models'); } }; }).catch(e => $('#list').append(el('p', { className: 'none', textContent: 'The library is not answering: ' + e.message })));
window.lib = { open: n => open(cards.find(c => c.name.toLowerCase() === n.toLowerCase())), go, stage, idle: () => !running && !queue.length && !$('#load').textContent, cards: () => cards };
