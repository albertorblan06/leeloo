// 3D viewer: real enclosure STLs + procedural electronics, shared by the "closed" slide and the exploded-view slide.
import * as T from './vendor/three.module.js';
import { STLLoader } from './vendor/STLLoader.js';
import * as C from './components.js';

const W = 1920, H = 1080;
const KEYS = ['front_shell', 'back_cover', 'rocker', 'select_cap'];
let shared; // geometries + layout, loaded once

// Feature tour (slide 8): camera pose, OLED screen and highlighted button per step. screen() returns [kind, t, opts].
// px keeps the device on the right half of the stage, so the numbers move with the zoom.
const MENU = ['Leer', 'Biblioteca', 'Grabadora', 'Ajustes', 'Info'];
export const TOUR = [
  { ry: -0.7, rx: 0.28, px: 66, py: -4, dist: 330, hot: null, screen: (t) => ['word', t, { word: 'lectura' }] },
  { ry: -0.5, rx: 0.15, px: 62, py: -6, dist: 310, hot: null, screen: (t) => ['upload', t] },
  { ry: -0.45, rx: 0.12, px: 60, py: -6, dist: 300, hot: 'rocker', screen: (t) => ['library', t] },
  { ry: -0.3, rx: 0.08, px: 62, py: -8, dist: 320, hot: null, screen: (t) => ['read', t] },
  { ry: -0.55, rx: 0.1, px: 60, py: -4, dist: 300, hot: 'rocker', screen: (t) => ['pace', t] },
  { ry: -0.6, rx: 0.15, px: 60, py: -4, dist: 300, hot: 'select', screen: (t) => ['pause', t] },
  { ry: -0.75, rx: 0.3, px: 62, py: -4, dist: 310, hot: null, screen: (t) => ['rec', t] },
  { ry: -0.5, rx: 0.15, px: 62, py: -4, dist: 310, hot: null, screen: (t) => ['sent', t] },
  { ry: -0.3, rx: 0.1, px: 60, py: -6, dist: 310, hot: null, screen: (t) => (t % 6 < 4 ? ['bright', t] : ['off', t]) },
  { ry: -1.15, rx: 0.12, px: 52, py: -8, dist: 320, hot: null, screen: (t) => ['usb', t] },
];

async function loadShared() {
  if (shared) return shared;
  shared = (async () => {
    const loader = new STLLoader();
    const [layout, ...geos] = await Promise.all([
      fetch('layout.json').then((r) => { if (!r.ok) throw new Error('layout.json ' + r.status); return r.json(); }),
      ...KEYS.map((k) => loader.loadAsync(`models/${k}.stl.txt`)),
    ]);
    return { D: layout.D, L: layout.L, geo: Object.fromEntries(KEYS.map((k, i) => [k, geos[i]])) };
  })();
  return shared;
}

// The STLs are exported in print pose (build_enclosure.py: orient_stl_for_print): front shell, rocker and SELECT cap are
// rotated 180 deg about X and sit on z=0 with their outer face down; the back cover only drops to z=0. This puts them back in the
// assembly frame (perfboard top face at z=0, front = +z). Outer-face heights come from layout(): rim z_rim = -1.6, front shell 16.8 thick.
function stlMesh(geo, mat, flip, z) {
  const m = new T.Mesh(geo, mat);
  if (flip) m.rotation.x = Math.PI;
  m.position.z = z;
  return m;
}

export class Viewer {
  /** mode: 'closed' (slow turntable, device assembled) or 'explode' (stage-driven exploded view). */
  constructor(container, mode) {
    this.mode = mode;
    this.container = container;
    this.step = 0;
    this.running = false;
    this.time = 0;
    this.labels = [];
    this.renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setSize(W, H, false);
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.domElement.className = 'gl';
    container.prepend(this.renderer.domElement);
    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(28, W / H, 10, 3000);
    this.scene.add(new T.HemisphereLight('#fff8ee', '#8d8a82', 1.15));
    const key = new T.DirectionalLight('#ffffff', 2.6); key.position.set(-120, 220, 320); this.scene.add(key);
    const fill = new T.DirectionalLight('#dfe8ff', 0.9); fill.position.set(260, -80, 120); this.scene.add(fill);
    const rim = new T.DirectionalLight('#ffffff', 0.8); rim.position.set(0, 120, -300); this.scene.add(rim);
    this.root = new T.Group();
    this.scene.add(this.root);
    this.ready = this.build();
  }

  async build() {
    if (this.mode === 'chip') return this.buildChipMode();
    if (this.mode === 'future') return this.buildFutureMode();
    const { D, L, geo } = await loadShared();
    this.D = D; this.L = L;
    const frontOut = L.z_rim + 16.8;             // outer face of the front plate
    const padTop = frontOut + D.pad_up;          // top of the two caps
    const shellMats = [];
    const ghost = (mat) => { const m = mat.clone(); m.transparent = true; shellMats.push(m); return m; };
    this.shellMats = shellMats;
    const P = (id, obj, poses, anchor) => {
      const holder = new T.Group();
      holder.add(obj);
      this.root.add(holder);
      const part = { id, holder, poses, cur: [0, 0], target: [0, 0], anchor: anchor ? new T.Vector3(...anchor) : null };
      this.parts[id] = part;
      return part;
    };
    this.parts = {};
    // poses[n-1] = [dy, dz] once step n is reached: step 1 opens the case, step 2 spreads the electronics and sends the shells away
    const selMat = ghost(C.MAT.red), rockMat = ghost(C.MAT.red);
    this.capMats = { select: selMat, rocker: rockMat };
    P('select', stlMesh(geo.select_cap, selMat, true, padTop), [[0, 92], [52, 112]]);
    P('rocker', stlMesh(geo.rocker, rockMat, true, padTop), [[0, 92], [78, 120]]);
    P('front', stlMesh(geo.front_shell, ghost(C.MAT.black), true, frontOut), [[0, 62], [52, 84]]);
    P('oled', C.buildOled(D), [[0, 0], [0, 46]], [-12, D.oled_y - 4, D.oled_z + D.oled_pcb_t + D.glass_t + 0.05]);
    P('board', C.buildPerfboard(D), [[0, 0], [0, 0]], [-20, -32, 0]);
    P('sw', new T.Group(), [[0, 0], [0, 0]], [D.sw12_pos[0][0], D.sw12_pos[0][1], D.sw12_total]);
    P('mic', C.buildMic(D), [[0, 0], [-50, -22]], [0, 6, -2.8]);
    P('esp', C.buildEsp(D), [[0, 0], [0, -48]], [-6, 6, L.z_rim - D.fheader_h + 0.1]);
    P('cell', C.buildCell(L), [[0, 0], [0, -88]], [(L.cell_x0 + L.cell_x1) / 2, 18, L.z_cell1 + 0.1]);
    P('boost', C.buildBooster(L), [[0, 0], [0, -88]], [L.bst_x0 + 4.5, L.bst_y1 - 5, L.z_in + 13.6]);
    P('tp', C.buildTp(L, D), [[0, 0], [0, -88]], [(L.tp_x0 + L.tp_x1) / 2 - 2, L.tp_y0, L.z_in + D.tp[2] - 1]);
    P('back', stlMesh(geo.back_cover, ghost(C.MAT.black), false, L.z_cov0), [[0, -100], [-52, -112]]);
    this.check(frontOut, padTop);
    this.setView();
    this.fade = 1; this.dist = this.mode === 'explode' ? 560 : 330;
    this.screen = this.parts.oled.holder.children[0].userData.screen;
    this.pose = { ...TOUR[0] }; this.poseT = { ...TOUR[0] };
    this.setStep(this.step, true); // a step requested before the STLs finished loading
    this.ready_ = true;
  }

  // Fails loudly when a transform above is wrong (STL frame vs layout()): the shells must meet at the board's back face.
  check(frontOut, padTop) {
    const bb = (p) => new T.Box3().setFromObject(this.parts[p].holder);
    const fr = bb('front'), bk = bb('back'), rk = bb('rocker'), sc = bb('select');
    const near = (a, b, tol, what) => { if (Math.abs(a - b) > tol) console.warn(`[scene] ${what}: ${a.toFixed(2)} != ${b.toFixed(2)}`); };
    near(fr.max.z, frontOut, 0.05, 'front shell outer face');
    near(fr.min.z, this.L.z_rim, 0.05, 'front shell rim at board back');
    near(bk.min.z, this.L.z_cov0, 0.05, 'back cover floor');
    near(bk.max.z, this.L.z_rim + 2.0, 0.05, 'back cover lip');
    near(rk.max.z, padTop, 0.05, 'rocker pad');
    near(sc.max.z, padTop, 0.05, 'select pad');
    near(fr.max.y - fr.min.y, this.L.length, 0.1, 'shell length');
  }

  setView() {
    if (this.mode === 'future') { this.camera.position.set(0, 0, 640); this.camera.lookAt(0, 0, 0); this.applyRotation(0); return; }
    if (this.mode === 'chip') { this.camera.position.set(0, 0, 640); this.camera.lookAt(0, 0, 0); this.applyRotation(0); return; }
    if (this.mode === 'closed' || this.mode === 'tour') {
      this.root.position.set(0, 0, 0);
      this.camera.position.set(0, 0, 330);
    } else {
      this.camera.position.set(0, 0, 560);
    }
    this.camera.lookAt(0, 0, 0);
    this.applyRotation(0);
  }

  applyRotation(t) {
    if (this.mode === 'future') {
      const f = this.fut, sway = this.staticFrame ? 0 : Math.sin(t * 0.45) * 0.12;
      const alone = f.a < 0.5 && !this.staticFrame ? t * 0.55 : -0.45 + sway; // the bare board turns so both faces show
      this.root.rotation.set(0.12 + 0.2 * f.x, f.face ? -0.2 + sway * 0.5 : f.tX ? -1.0 + sway : alone, 0, 'YXZ');
      f.group.scale.setScalar(2.5 - 0.5 * f.x);
      this.root.position.set(135, -4 - 22 * f.x, 0);
      return;
    }
    if (this.mode === 'chip') {
      this.root.rotation.set(-0.8, -0.4 + (this.staticFrame ? 0 : Math.sin(t * 0.35) * 0.1), 0, 'YXZ'); // tilt the plate back, then turn it
      this.root.position.set(108, -8, 0);
    } else if (this.mode === 'tour') {
      const p = this.pose ?? TOUR[0], sway = this.staticFrame ? 0 : Math.sin(t * 0.5) * 0.04;
      this.root.rotation.set(p.rx, p.ry + sway, 0, 'YXZ');
      this.root.position.set(p.px, p.py, 0);
    } else if (this.mode === 'closed') {
      this.root.rotation.set(0.28, -0.7 + Math.sin(t * 0.4) * 0.35, 0, 'YXZ'); // rocks instead of spinning: the back has no detail worth showing
      this.root.position.set(66, -4, 0);
    } else {
      const sway = this.staticFrame ? 0 : Math.sin(t * 0.5) * 0.05;
      this.root.rotation.set(0.3, -0.85 + sway, 0, 'YXZ');
      this.root.position.set(4, -16, 0); // centre of the exploded stack (z from about -97 to +82)
    }
  }

  setStep(n, instant = false) {
    this.step = n;
    if (this.mode === 'future') { this.futureStep(n, instant); this.syncLabels(); return; }
    if (this.mode === 'chip') { this.chipStep(n, instant); this.syncLabels(); return; }
    if (this.mode === 'tour' && this.pose) {
      const k = Math.min(n, TOUR.length - 1);
      this.poseT = { ...TOUR[k] };
      if (instant) this.pose = { ...TOUR[k] };
    }
    for (const p of Object.values(this.parts || {})) {
      p.target = this.mode === 'explode' && n >= 1 ? p.poses[Math.min(n, 2) - 1] : [0, 0];
      if (instant) { p.cur = [...p.target]; this.place(p); }
    }
    this.fadeT = this.mode === 'explode' && n >= 3 ? 0 : 1; // shells leave once the labels start
    this.distT = this.mode === 'explode' ? (n >= 3 ? 440 : 560) : this.mode === 'tour' ? TOUR[Math.min(n, TOUR.length - 1)].dist : 330;
    if (instant && this.shellMats) { this.fade = this.fadeT; this.dist = this.distT; this.applyFade(); }
    this.syncLabels();
  }

  applyFade() {
    for (const m of this.shellMats) m.opacity = this.fade;
    for (const k of ['select', 'rocker', 'front', 'back']) this.parts[k].holder.visible = this.fade > 0.02;
    this.camera.position.z = this.dist;
  }

  // ---- feature tour: camera pose, OLED content and a pulse on the button being explained
  tourTick(dt) {
    const k = 1 - Math.exp(-dt * 3), p = this.pose, q = this.poseT;
    for (const key of ['ry', 'rx', 'px', 'py']) p[key] += (q[key] - p[key]) * k;
    this.paintTour();
  }

  paintTour() {
    const sc = TOUR[Math.min(this.step, TOUR.length - 1)];
    if (this.time - (this.lastPaint ?? -1) > 0.06) {
      this.lastPaint = this.time;
      this.screen.draw(...sc.screen(this.time));
    }
    const pulse = 0.35 + 0.3 * Math.sin(this.time * 6);
    for (const [name, m] of Object.entries(this.capMats)) { m.emissive.set('#ffffff'); m.emissiveIntensity = sc.hot === name || sc.hot === 'both' ? pulse : 0; }
  }

  // ---- future PCB and slim device: step 0-1 bare board, 2 closed, 3 exploded, 4+ closed face-on
  async buildFutureMode() {
    const { geo } = await loadShared();
    this.fut = C.buildFuture(geo); this.fut.a = 0; this.fut.x = 0; this.fut.face = false;
    this.fut.group.scale.setScalar(2.5);
    this.root.add(this.fut.group);
    this.setView();
    this.ready_ = true;
    this.futureStep(this.step, true);
  }

  futureStep(n, instant) {
    const f = this.fut; if (!f) return;
    f.tA = n >= 2 ? 1 : 0; f.tX = n === 3 ? 1 : 0; f.face = n >= 4;
    if (instant) this.futureTick(10, true);
  }

  futureTick(dt, snap = false) {
    const f = this.fut, k = snap ? 1 : 1 - Math.exp(-dt * 3.5);
    f.a += (f.tA - f.a) * k; f.x += (f.tX - f.x) * k;
    for (const m of f.mats) m.opacity = f.a;
    const vis = f.a > 0.02;
    f.frontShell.visible = f.backShell.visible = f.batt.visible = vis;
    f.frontShell.position.z = 24 * f.x; f.batt.position.z = -12 * f.x; f.backShell.position.z = -26 * f.x;
    f.pcb.position.z = 0;
  }

  // ---- two-cores chip
  async buildChipMode() {
    this.chip = C.buildChip();
    this.root.add(this.chip.group);
    this.setView();
    this.ready_ = true;
    this.chipStep(this.step, true);
  }

  chipStep(n, instant) {
    const c = this.chip; if (!c) return;
    c.target = { cores: n >= 1, core1: n >= 2, core0: n >= 3, owners: n >= 4, beads: n >= 3 };
    if (instant) this.chipTick(10, true);
  }

  chipTick(dt, snap = false) {
    const c = this.chip, g = c.target, k = snap ? 1 : 1 - Math.exp(-dt * 4);
    for (const o of c.cores) { o.t += ((g.cores ? 1 : 0) - o.t) * k; o.mesh.scale.z = Math.max(0.001, o.t); }
    const owners = { display: '#4a7fd1', net: '#e0a030', recording: '#3fa66b' };
    for (const t of c.tiles) {
      const on = t.core === 1 ? g.core1 : g.core0;
      if (on) t.wait = (t.wait ?? 0) + dt; else t.wait = 0;
      const up = on && (snap || t.wait >= t.delay) ? 1 : 0;
      t.t += (up - t.t) * k; t.mesh.scale.z = Math.max(0.001, t.t);
    }
    for (const t of c.tiles) t.flash = 0;
    for (const m of c.movers) {
      m.m.visible = g.beads && !this.staticFrame;
      const u = (this.time * m.speed) % 1, segs = m.path.length - 1, f = u * segs, i = Math.min(segs - 1, Math.floor(f));
      m.m.position.lerpVectors(m.path[i], m.path[i + 1], f - i);
      if (!m.m.visible) continue;
      for (const n of [m.nodes[i], m.nodes[i + 1]]) n.flash = Math.max(n.flash, 1 - Math.abs(f - i - (n === m.nodes[i] ? 0 : 1)) * 2.2);
    }
    c.bus.visible = g.beads && g.core0;
    for (const t of c.tiles) {
      const col = owners[t.id], base = col && g.owners ? col : '#000000', fl = Math.max(0, t.flash);
      t.mat.emissive.set(fl > 0.05 && !(col && g.owners) ? '#ffffff' : base);
      t.mat.emissiveIntensity = (col && g.owners ? 0.45 : 0) + fl * 0.55;
    }
  }

  syncLabels() {
    for (const el of this.container.querySelectorAll('[data-step]')) el.classList.toggle('on', this.step >= +el.dataset.step);
  }

  frame(dt) {
    if (!this.ready_) return;
    this.time += dt;
    if (this.mode === 'future') { this.futureTick(dt); this.applyRotation(this.time); this.draw(); return; }
    if (this.mode === 'chip') { this.chipTick(dt); this.draw(); return; }
    if (this.mode === 'tour') this.tourTick(dt);
    const kk = 1 - Math.exp(-dt * 3);
    this.fade += (this.fadeT - this.fade) * kk; this.dist += (this.distT - this.dist) * kk;
    this.applyFade();
    this.applyRotation(this.time);
    const k = 1 - Math.exp(-dt * 4.5);
    for (const p of Object.values(this.parts)) {
      p.cur = p.cur.map((c, i) => c + (p.target[i] - c) * k);
      this.place(p);
    }
    this.draw();
  }

  place(p) { p.holder.position.set(0, p.cur[0], p.cur[1]); }

  draw() {
    this.root.updateMatrixWorld(true);
    this.renderer.render(this.scene, this.camera);
    this.placeLabels();
  }

  /** Leader lines: from each label box to its anchor on the (moving) part, in stage pixels. */
  placeLabels() {
    const v = new T.Vector3();
    for (const lab of this.container.querySelectorAll('.lab[data-anchor]')) {
      const part = this.parts[lab.dataset.anchor];
      if (!part || !part.anchor) continue;
      v.copy(part.anchor);
      part.holder.localToWorld(v);
      v.project(this.camera);
      const ax = (v.x * 0.5 + 0.5) * W, ay = (0.5 - v.y * 0.5) * H;
      const e = lab.dataset.edge;
      let lx, ly, d;
      if (e === 'r' || e === 'l') {
        lx = lab.offsetLeft + (e === 'r' ? lab.offsetWidth : 0); ly = lab.offsetTop + 30;
        d = `M${lx},${ly} L${lx + (e === 'r' ? 40 : -40)},${ly} L${ax},${ay}`;
      } else {
        lx = lab.offsetLeft + lab.offsetWidth / 2; ly = lab.offsetTop + (e === 't' ? lab.offsetHeight : 0);
        d = `M${lx},${ly} L${ax},${ay}`;
      }
      const line = this.container.querySelector(`.leaders [data-anchor="${lab.dataset.anchor}"]`);
      if (line) {
        line.querySelector('path').setAttribute('d', d);
        const dot = line.querySelector('circle');
        dot.setAttribute('cx', ax); dot.setAttribute('cy', ay);
        if (location.search.includes('dbg')) console.log('ANCHOR', lab.dataset.anchor, Math.round(ax), Math.round(ay));
      }
    }
  }

  setPixelRatio(pr) { this.renderer.setPixelRatio(pr); this.renderer.setSize(W, H, false); }

  /** Final state as a still, for the PDF: no animation, no sway. */
  async freeze() {
    await this.ready;
    this.staticFrame = true;
    this.running = false;
    this.setStep(this.mode === 'closed' ? 0 : 99, true);
    if (this.mode === 'tour') { this.time = 2.5; this.paintTour(); }
    if (this.mode === 'chip') this.chipTick(10, true);
    if (this.mode === 'future') this.futureTick(10, true);
    this.applyRotation(this.mode === 'closed' ? 1.2 : 0);
    this.draw();
    const img = new Image();
    img.className = 'gl';
    img.src = this.renderer.domElement.toDataURL('image/png');
    await img.decode();
    this.renderer.domElement.replaceWith(img);
  }
}

const viewers = [];
export function addViewer(container, mode) {
  const v = new Viewer(container, mode);
  viewers.push(v);
  return v;
}

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  for (const v of viewers) if (v.running) v.frame(dt);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
