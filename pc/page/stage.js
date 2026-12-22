// three.js side: thumbnails (one shared renderer) and the big view.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const loader = new GLTFLoader(), draco = new DRACOLoader();
draco.setDecoderPath(new URL('vendor/addons/libs/draco/gltf/', import.meta.url).href);
loader.setDRACOLoader(draco); loader.setMeshoptDecoder(MeshoptDecoder);
const TL = window.makePawtyLook(THREE);
const url = p => '/file/' + p.split('/').map(encodeURIComponent).join('/');
export const load = (p, signal) => fetch(url(p), { signal }).then(r => { if (!r.ok) throw new Error('File not found'); return r.arrayBuffer(); }).then(b => loader.parseAsync(b, url(p).replace(/[^/]+$/, '')));

export function dispose(obj) {
  obj.traverse(n => { n.geometry?.dispose(); for (const m of [].concat(n.material || [])) { for (const v of Object.values(m)) if (v?.isTexture) { v.dispose(); v.source?.data?.close?.(); } m.dispose(); } n.skeleton?.dispose(); });
}
function make(canvas) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: !canvas });
  r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.05;
  const pm = new THREE.PMREMGenerator(r), env = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose();
  return { r, env };
}
const LIGHTS = {
  day: { env: .75, sky: '#ffffff', ground: '#d9c3a8', hemi: .7, sun: '#fff3df', sunI: 2.1, rim: '#cfe4ff', rimI: .9 },
  night: { env: .22, sky: '#8fa4ff', ground: '#3a2a55', hemi: .8, sun: '#ffd9a0', sunI: 1.7, rim: '#7f9bff', rimI: 2.2 },
};
function light(scene, env, mode, dir) {
  if (mode === 'game') { scene.environment = null; TL.lights(scene); return; }
  const L = LIGHTS[mode]; scene.environment = env; scene.environmentIntensity = L.env;
  scene.add(new THREE.HemisphereLight(L.sky, L.ground, L.hemi));
  const s = new THREE.DirectionalLight(L.sun, L.sunI); s.position.set(2.2, 4, 3.4); scene.add(s);
  const b = new THREE.DirectionalLight(L.rim, L.rimI); b.position.set(-3, 2.5, -3.5); scene.add(b);
}
const boxOf = o => { o.updateMatrixWorld(true); return new THREE.Box3().setFromObject(o, true); };
// camera a little to the side and above, distance from the real outline so small and flat things fill the picture too
function frame(cam, box, pad = 1.08) {
  const c = box.getCenter(new THREE.Vector3()), dir = new THREE.Vector3(.5, .34, 1).normalize(), up = new THREE.Vector3(0, 1, 0);
  const x = new THREE.Vector3().crossVectors(up, dir).normalize(), y = new THREE.Vector3().crossVectors(dir, x), t = Math.tan(cam.fov * Math.PI / 360);
  let d = 1e-4; for (let i = 0; i < 8; i++) { const v = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(c); d = Math.max(d, v.dot(dir) + Math.max(Math.abs(v.dot(x)) / cam.aspect, Math.abs(v.dot(y))) / t * pad); }
  cam.position.copy(c).addScaledVector(dir, d); cam.near = d / 200; cam.far = d * 60; cam.updateProjectionMatrix(); cam.lookAt(c); return c;
}

// soft round shadow on the floor under the model
let blob; function floor(box) {
  blob ??= (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 8, 64, 64, 64); g.addColorStop(0, 'rgba(24,12,30,.42)'); g.addColorStop(.55, 'rgba(24,12,30,.2)'); g.addColorStop(1, 'rgba(24,12,30,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
  const s = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3()), m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, toneMapped: false }));
  m.rotation.x = -Math.PI / 2; m.scale.set(s.x * 1.35, s.z * 1.35, 1); m.position.set(c.x, box.min.y - s.y * .004, c.z); return m;
}

let T = null;
export async function thumb(p, yaw) {
  T ??= (() => { const m = make(); m.r.setSize(360, 360, false); return { ...m, cam: new THREE.PerspectiveCamera(26, 1, .01, 1000) }; })();
  const g = await load(p), o = g.scene, scene = new THREE.Scene(); light(scene, T.env, 'day');
  o.rotation.y += yaw * Math.PI / 180; scene.add(o); const b = boxOf(o);
  if (b.isEmpty()) { dispose(o); return null; }
  scene.add(floor(b)); frame(T.cam, b, 1.04); T.r.render(scene, T.cam);
  const blob = await new Promise(ok => T.r.domElement.toBlob(ok, 'image/webp', .86)); dispose(o); T.r.renderLists.dispose(); return blob;
}

export class Stage {
  constructor(canvas) {
    Object.assign(this, make(canvas)); this.canvas = canvas; this.r.setPixelRatio(Math.min(devicePixelRatio, 2)); this.r.shadowMap.enabled = true;
    this.cam = new THREE.PerspectiveCamera(28, 1, .01, 1000); this.ctl = new OrbitControls(this.cam, canvas); this.ctl.enableDamping = true; this.ctl.autoRotateSpeed = 1.6;
    this.ctl.addEventListener('start', () => { this.ctl.autoRotate = false; }); this.clock = new THREE.Clock(); this.opt = { light: 'day', wire: false, pup: false, clip: 0 };
    new ResizeObserver(() => this.size()).observe(canvas.parentElement);
    const tick = () => { requestAnimationFrame(tick); if (!this.obj || document.hidden || !canvas.clientWidth) return; const dt = Math.min(.1, this.clock.getDelta()); this.mix?.update(dt); this.ctl.update(); this.r.render(this.scene, this.cam); }; tick();
  }
  size() { const e = this.canvas.parentElement, w = e.clientWidth, h = e.clientHeight; if (!w || !h) return; this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.setViewOffset(w, h, 0, 26, w, h); }
  clear() { this.abort?.abort(); if (this.obj) dispose(this.obj); this.obj = this.mix = null; this.r.clear(); }
  async show(file, yaw, keep) {
    this.clear(); const a = this.abort = new AbortController(); let g;
    try { g = await load(file.p, a.signal); } catch (e) { if (a.signal.aborted) return null; throw e; }
    if (a.signal.aborted) { dispose(g.scene); return null; }
    this.args = [file, yaw]; this.obj = new THREE.Group(); g.scene.rotation.y += (yaw || 0) * Math.PI / 180; this.obj.add(g.scene); this.model = g.scene; this.clips = g.animations; this.size();
    this.box = boxOf(g.scene); this.scene = new THREE.Scene(); light(this.scene, this.env, this.opt.light); if (this.opt.light === 'game') TL.look(g.scene);
    this.scene.add(this.obj, floor(this.box)); this.wire(); if (g.animations.length) { this.mix = new THREE.AnimationMixer(g.scene); this.play(Math.min(this.opt.clip, g.animations.length - 1)); }
    this.pupBox = this.pairBox = null; if (this.opt.pair && this.opt.pair.p !== file.p) await this.addPair(a); if (a.signal.aborted) return null;
    if (this.opt.pup) await this.addPup(a); if (a.signal.aborted) return null;
    if (!keep) { this.fit(); this.ctl.autoRotate = !matchMedia('(prefers-reduced-motion: reduce)').matches; }
    return { size: this.box.getSize(new THREE.Vector3()).toArray(), clips: g.animations.map(c => c.name) };
  }
  fit() { const b = this.box.clone(); for (const x of [this.pupBox, this.pairBox]) if (x) b.union(x); this.ctl.target.copy(frame(this.cam, b, 1.2)); this.ctl.update(); }
  play(i) { this.opt.clip = Math.max(0, i); if (!this.mix) return; this.mix.stopAllAction(); if (i >= 0) this.mix.clipAction(this.clips[i]).play(); }
  wire() { for (const o of [this.model, this.opt.pair && this.pair]) o?.traverse(n => { if (n.isMesh) for (const m of [].concat(n.material)) m.wireframe = this.opt.wire; }); }
  async addPair(a) { // a second model on the right, both in their real size
    const f = this.opt.pair, g = await load(f.p); if (a.signal.aborted) return dispose(g.scene); const o = g.scene; o.rotation.y += (f.yaw || 0) * Math.PI / 180; const b = boxOf(o), w = this.box.max.x - this.box.min.x;
    o.position.x += this.box.max.x - b.min.x + Math.max(w, b.max.x - b.min.x) * .15; o.position.y += this.box.min.y - b.min.y; o.position.z += (this.box.min.z + this.box.max.z) / 2 - (b.min.z + b.max.z) / 2;
    if (this.opt.light === 'game') TL.look(o); this.obj.add(o); this.pair = o; this.pairBox = boxOf(o); this.scene.add(floor(this.pairBox)); this.wire();
  }
  async addPup(a) { // Schiffy at 1.6 units, the height of a Pupkin in our games, standing next to the model
    const g = await load(this.pupPath); if (a.signal.aborted) return dispose(g.scene); const p = g.scene, b0 = boxOf(p), k = 1.6 / (b0.max.y - b0.min.y); p.scale.multiplyScalar(k); const b = boxOf(p);
    p.position.x += this.box.min.x - b.max.x - .25; p.position.y += this.box.min.y - b.min.y; p.position.z += (this.box.min.z + this.box.max.z) / 2 - (b.min.z + b.max.z) / 2; if (this.opt.light === 'game') TL.look(p);
    this.obj.add(p); this.pupBox = boxOf(p); this.scene.add(floor(this.pupBox));
  }
  async set(k, v) { this.opt[k] = v; if (!this.obj) return; if (k === 'wire') return this.wire(); if (k === 'light' || k === 'pup' || k === 'pair') { const r = await this.show(...this.args, true); if (r && k !== 'light') this.fit(); } }
}
