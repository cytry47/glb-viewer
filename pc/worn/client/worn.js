// Shows one cosmetic on all 6 classes. ?item=<id>&colour=<id>, or window messages { type: 'wear', item, colour } from the library page.
// Bodies come only from the kit's loadAvatar; nothing here saves or exports them.
import * as THREE from 'three';
import { loadAvatar, toonifyTree } from '@pupkins/create/avatars';
import { openWardrobe } from './cosmetics/wear.js';

const NAMES = ['Akita', 'Doberman', 'Schiffy', 'Weiner', 'Maltese', 'Chihuahua'], RUN = 4.2, FOV = 22, ROOM = 2; // ROOM: each pup may draw past its own place
const PARENTS = ['http://127.0.0.1:4232', 'http://localhost:4232'], $ = s => document.querySelector(s), box = $('#pups'), say = $('#say');
const still = matchMedia('(prefers-reduced-motion: reduce)');
let want = null, turn = 0, one = null, yaw = 0, aim = 0, tilt = .1, zoom = 1, size = { w: 1, h: 1.3 }, ready = false, pups = [], wardrobe, places = [];

function tell(msg) {
  if (parent === window) return; const from = location.ancestorOrigins?.[0] ?? (document.referrer && new URL(document.referrer).origin);
  for (const o of PARENTS.includes(from) ? [from] : from ? [] : PARENTS) parent.postMessage(msg, o);
}
function fail(text) { say.textContent = text; say.className = 'bad'; say.hidden = false; tell({ type: 'worn-error', text }); }
addEventListener('message', e => {
  if (!PARENTS.includes(e.origin) || e.source !== parent || e.data?.type !== 'wear') return;
  const id = v => typeof v === 'string' && v ? v : null; want = { item: id(e.data.item), colour: id(e.data.colour) };
  const u = new URL(location.href); for (const k of ['item', 'colour']) want[k] ? u.searchParams.set(k, want[k]) : u.searchParams.delete(k);
  history.replaceState(null, '', u); if (ready) wear(); // the address keeps the choice when the page reloads
});

// ---------- places: one button per class ----------
const cells = NAMES.map((n, i) => {
  const b = document.createElement('button'); b.innerHTML = '<span class="pic"></span><span class="name"></span><span class="no"></span>'; b.children[1].textContent = n;
  b.onclick = e => { if (e.detail && moved) return; show(one === null ? i : null); }; box.append(b); return b;
});
function show(i) { one = i; zoom = 1; box.classList.toggle('one', i !== null); cells.forEach((c, k) => { c.hidden = i !== null && k !== i; }); $('#all').hidden = i === null; place(); }
$('#all').onclick = () => show(null); addEventListener('keydown', e => { if (e.key === 'Escape') show(null); });
function place() {
  const w = innerWidth, h = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(w, h, false);
  places = cells.map(c => { if (c.hidden) return null; const r = c.firstChild.getBoundingClientRect(); return { x: r.x + r.width / 2, y: h - r.y - r.height / 2, w: r.width, h: r.height }; });
}

// ---------- turn, zoom, buttons ----------
let hold = null, moved = false;
box.addEventListener('pointerdown', e => { if (e.button) return; hold = { id: e.pointerId, x: e.clientX, y: e.clientY }; moved = false; });
addEventListener('pointermove', e => {
  if (!hold || e.pointerId !== hold.id) return; const x = e.clientX - hold.x, y = e.clientY - hold.y; if (!moved && Math.hypot(x, y) < 6) return;
  moved = true; box.classList.add('drag'); aim += x * .01; yaw = aim; tilt = THREE.MathUtils.clamp(tilt + y * .004, -.05, .7); hold.x = e.clientX; hold.y = e.clientY; light('turn', null);
});
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => { if (e.pointerId === hold?.id) { hold = null; box.classList.remove('drag'); } });
addEventListener('wheel', e => { e.preventDefault(); zoom = THREE.MathUtils.clamp(zoom * Math.exp(-e.deltaY * .0012), .7, one === null ? 1.8 : 4); }, { passive: false });
const light = (k, v) => document.querySelectorAll(`[data-${k}]`).forEach(b => { b.classList.toggle('on', b.dataset[k] === v); b.setAttribute('aria-pressed', b.dataset[k] === v); });
document.querySelectorAll('[data-move]').forEach(b => { b.onclick = () => { light('move', b.dataset.move); for (const p of pups) p.setSpeed(b.dataset.move === 'run' ? RUN : 0); }; });
document.querySelectorAll('[data-turn]').forEach(b => { b.onclick = () => { light('turn', b.dataset.turn); const T = Math.PI * 2, to = b.dataset.turn === 'back' ? Math.PI : 0; tilt = .1; aim = to + Math.round((yaw - to) / T) * T; }; });
light('move', 'stand'); light('turn', 'front');

// ---------- stage ----------
const renderer = new THREE.WebGLRenderer({ canvas: $('#cv'), antialias: true, alpha: true }); renderer.autoClear = false;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(FOV, 1, .1, 100), clock = new THREE.Clock();
scene.add(new THREE.HemisphereLight(0xffffff, 0xb8a8d0, 2.1)); for (const [c, i, x, y, z] of [[0xfff4e0, 2.2, 2, 4, 5], [0xcfd8ff, 1.4, -2, 3, -5]]) { const l = new THREE.DirectionalLight(c, i); l.position.set(x, y, z); scene.add(l); }
const floor = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, 'rgba(20,10,40,.75)'); g.addColorStop(.5, 'rgba(20,10,40,.4)'); g.addColorStop(1, 'rgba(20,10,40,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, toneMapped: false })); m.rotation.x = -Math.PI / 2; m.position.y = .002; m.renderOrder = -1; return m;
})();
scene.add(floor);
function measure() { // one scale for all six, so their real size difference shows
  let w = 0, h = 0; for (const p of pups) { p.root.rotation.y = 0; p.root.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(p.root, true); w = Math.max(w, 2 * Math.max(b.max.x, -b.min.x)); h = Math.max(h, b.max.y); } size = { w, h };
}
function draw() {
  requestAnimationFrame(draw); const dt = Math.min(.1, clock.getDelta()); yaw = still.matches ? aim : yaw + (aim - yaw) * (1 - Math.exp(-dt * 9));
  renderer.setViewport(0, 0, innerWidth, innerHeight); renderer.clear(); if (!ready) return;
  pups.forEach((p, i) => {
    p.update(dt); const q = places[i]; p.root.visible = !!q; if (!q) return;
    for (const o of pups) o.root.visible = o === p; p.root.rotation.y = yaw;
    const see = Math.max(size.h * 1.12, size.w * 1.04 * q.h / q.w) / zoom, d = see / 2 / Math.tan(FOV * Math.PI / 360), W = q.w * ROOM, H = q.h * ROOM, mid = Math.min(1, Math.max(0, (zoom - 1) * 2)), y = THREE.MathUtils.lerp(see / 2 - size.h * .1, size.h * .5, mid); // feet near the name, closer up the middle
    cam.fov = 2 * Math.atan(see * ROOM / 2 / d) * 180 / Math.PI; cam.aspect = W / H; cam.updateProjectionMatrix();
    cam.position.set(0, y + Math.sin(tilt) * d, Math.cos(tilt) * d); cam.lookAt(0, y, 0); floor.scale.setScalar(size.h * .85);
    renderer.setViewport(q.x - W / 2, q.y - H / 2, W, H); renderer.clearDepth(); renderer.render(scene, cam);
  });
}

// ---------- the item ----------
const has = (p, id) => { let yes = false; p.root.traverse(o => { yes ||= o.name.startsWith(`cosmetic:${id}:`); }); return yes; };
async function wear() {
  const my = ++turn, { item: id, colour } = want, it = id && wardrobe.items.find(i => i.id === id); say.hidden = true;
  const dressAll = o => Promise.all(pups.map((p, c) => wardrobe.dress(p.root, c, o && wardrobe.fits(id, c) ? o : null)));
  const missing = () => pups.some((p, c) => wardrobe.fits(id, c) && !has(p, id));
  if (it) {
    const form = it.colours?.some(c => c.id === colour) ? { id, colour } : id;
    await dressAll({ [it.slot]: form }); if (my !== turn) return;
    if (form !== id && missing()) { await dressAll({ [it.slot]: id }); if (my !== turn) return; } // a wear.js that has no colours yet
  } else { await dressAll(null); if (my !== turn) return; }
  cells.forEach((c, i) => { c.lastChild.textContent = it && !wardrobe.fits(id, i) ? 'does not fit' : ''; });
  measure(); if (id && !it) fail('This item is not in the library.'); else if (it && missing()) fail('This item could not be put on.');
}
try {
  place(); addEventListener('resize', place); document.fonts.ready.then(place); draw(); const q = new URLSearchParams(location.search); want ??= { item: q.get('item'), colour: q.get('colour') };
  [wardrobe, ...pups] = await Promise.all([openWardrobe('./cosmetics/', { toon: toonifyTree }), ...NAMES.map((_, c) => loadAvatar(`pupkin#1.${c}`))]);
  if (pups.some(p => p.fellBack)) throw new Error('fell back');
  pups.forEach((p, i) => { p.root.visible = false; scene.add(p.root); p.setSpeed(0); for (let k = 0; k <= i * 40; k++) p.update(1 / 30); }); // not all in step
  let first; do { first = want; await wear(); } while (first !== want); ready = true; tell({ type: 'worn-ready' });
} catch (e) { console.error(e); fail('The Pupkins could not load. Check the internet connection and the kit sign-in.'); }
