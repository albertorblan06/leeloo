// Procedural models of the Leeloo electronics, in CAD millimetres (x right, y up the device, +z = front).
// Every builder takes the numbers from layout.json (D and L, dumped from hardware/enclosure/build_enclosure.py),
// so the parts sit exactly where the enclosure expects them. Details (chips, pins, LEDs) are visual only.
import * as T from './vendor/three.module.js';

const std = (color, rough = 0.6, metal = 0, extra = {}) => new T.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
export const MAT = {
  black: std('#1b1b1d', 0.5), plastic: std('#26262a', 0.55), dark: std('#101012', 0.7),
  white: std('#e9e6df', 0.45), red: std('#b3382c', 0.5),
  pcbGreen: std('#1f5a3a', 0.55), pcbBlue: std('#1d3f8f', 0.5), pcbPurple: std('#3b2a63', 0.5), pcbRed: std('#9c1f1f', 0.5),
  perf: std('#8a6a3a', 0.7), perfPad: std('#c9c4b8', 0.4, 0.8),
  steel: std('#b9bcc2', 0.3, 0.9), gold: std('#d1a93f', 0.3, 0.9), solder: std('#d6d6d6', 0.35, 0.9),
  cellWrap: std('#1e4f8a', 0.4, 0.1), cellLabel: std('#e9e6df', 0.5),
  ferrite: std('#2b2b2e', 0.55), ledRed: std('#ff3b30', 0.3, 0, { emissive: '#ff3b30', emissiveIntensity: 0.9 }),
  ledGreen: std('#31d158', 0.3, 0, { emissive: '#31d158', emissiveIntensity: 0.9 }), cap: std('#2a2a2d', 0.45),
};

const box = (w, h, d, mat, x = 0, y = 0, z = 0) => {
  const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
};
// cylinder with its axis along z (CAD front direction)
const cylZ = (r, len, mat, x = 0, y = 0, z = 0, seg = 28) => {
  const m = new T.Mesh(new T.CylinderGeometry(r, r, len, seg), mat);
  m.rotation.x = Math.PI / 2;
  m.position.set(x, y, z);
  return m;
};
const add = (g, ...ms) => { ms.forEach((m) => g.add(m)); return g; };

/** Box from (x0,y0,z0) to (x1,y1,z1) in CAD coordinates. */
const bx = (x0, y0, z0, x1, y1, z1, mat) => box(x1 - x0, y1 - y0, z1 - z0, mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);

function pcbWithHoles(w, h, t, holes, hd, mat) {
  const s = new T.Shape();
  s.moveTo(-w / 2, -h / 2); s.lineTo(w / 2, -h / 2); s.lineTo(w / 2, h / 2); s.lineTo(-w / 2, h / 2); s.closePath();
  for (const [x, y] of holes) { const p = new T.Path(); p.absarc(x, y, hd / 2, 0, Math.PI * 2, true); s.holes.push(p); }
  return new T.Mesh(new T.ExtrudeGeometry(s, { depth: t, bevelEnabled: false, curveSegments: 20 }), mat);
}

function perfTexture(w, h, pitch = 2.54) {
  const k = 12, c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  const g = c.getContext('2d');
  g.fillStyle = '#7d5f35'; g.fillRect(0, 0, c.width, c.height);
  const cols = Math.floor(w / pitch), rows = Math.floor(h / pitch);
  const ox = (w - (cols - 1) * pitch) / 2, oy = (h - (rows - 1) * pitch) / 2;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const x = (ox + i * pitch) * k, y = (oy + j * pitch) * k;
    g.fillStyle = '#cfc9bb'; g.beginPath(); g.arc(x, y, 0.95 * k, 0, 7); g.fill();
    g.fillStyle = '#1a1208'; g.beginPath(); g.arc(x, y, 0.5 * k, 0, 7); g.fill();
  }
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// Drawable OLED face (256x128, white on black like the real panel). draw(kind, t, o) repaints it; kinds are the screens
// the feature tour needs. The firmware's real menu items are Leer / Biblioteca / Grabadora / Ajustes / Info.
function makeScreen() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
  const INK = '#e8f1ff';
  const clear = () => { g.fillStyle = '#05060a'; g.fillRect(0, 0, 256, 128); g.fillStyle = INK; g.strokeStyle = INK; };
  const text = (s, x, y, px = 18, align = 'left', bold = false) => { g.font = `${bold ? 'bold ' : ''}${px}px system-ui, sans-serif`; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(s, x, y); };
  const bar = (x, y, w, h, f) => { g.strokeRect(x + 0.5, y + 0.5, w, h); g.fillRect(x + 2, y + 2, Math.max(0, (w - 3) * f), h - 3); };
  const word = (w) => {
    g.font = 'bold 40px Georgia, serif'; g.textBaseline = 'middle';
    const f = Math.floor(w.length / 3), l = w.slice(0, f), m = w[f] ?? '', r = w.slice(f + 1);
    const wL = g.measureText(l).width, wM = g.measureText(m).width;
    g.textAlign = 'left'; g.fillText(l, 128 - wM / 2 - wL, 64);
    g.fillStyle = '#fff'; g.fillText(m, 128 - wM / 2, 64); g.fillStyle = INK; g.fillText(r, 128 + wM / 2, 64);
    g.fillRect(127, 12, 2, 10); g.fillRect(127, 106, 2, 10); // focal ticks
  };
  const menu = (items, sel) => items.forEach((it, i) => {
    const y = 20 + i * 22;
    if (i === sel) { g.fillRect(8, y - 10, 240, 20); g.fillStyle = '#05060a'; text(it, 16, y, 17, 'left', true); g.fillStyle = INK; } else text(it, 16, y, 17);
  });
  const WORDS = ['Lee', 'sin', 'mover', 'los', 'ojos.', 'Una', 'palabra', 'cada', 'vez.'];
  const draw = (kind, t = 0, o = {}) => {
    clear();
    if (kind === 'word') word(o.word ?? 'lectura');
    else if (kind === 'read') { word(WORDS[Math.floor(t * 3.2) % WORDS.length]); }
    else if (kind === 'menu') menu(o.items, o.sel ?? 0);
    else if (kind === 'upload') {
      const f = (t * 0.45) % 1; text('Recibiendo', 128, 22, 17, 'center', true); text('libro.txt', 128, 46, 15, 'center');
      bar(24, 66, 208, 16, f); text(`${Math.round(f * 100)} %`, 128, 100, 16, 'center');
    } else if (kind === 'library') {
      const sel = Math.floor(t * 0.7) % 3, books = [['El Quijote', '42 %'], ['Platero y yo', '7 %'], ['Rimas', '88 %']];
      books.forEach(([n, p], i) => { const y = 24 + i * 34; if (i === sel) { g.fillRect(6, y - 14, 244, 28); g.fillStyle = '#05060a'; } text(n, 14, y, 17, 'left', i === sel); text(p, 242, y, 15, 'right'); g.fillStyle = INK; });
    } else if (kind === 'pace') {
      const steps = [300, 325, 350, 375, 400, 375, 350, 325], w = steps[Math.floor(t * 1.6) % steps.length];
      text('Velocidad', 128, 22, 15, 'center'); g.font = 'bold 44px Georgia, serif'; g.textAlign = 'center'; g.fillText(String(w), 128, 66);
      text('ppm', 128, 92, 15, 'center'); bar(24, 108, 208, 10, (w - 100) / 700);
    } else if (kind === 'pause') {
      text('en pausa', 128, 14, 13, 'center');
      ['Una palabra cada vez.', 'Siempre en el mismo sitio.'].forEach((l, i) => { text(l, 128, 48 + i * 24, 16, 'center', Math.floor(t * 0.8) % 2 === i); });
      text('\u25B2\u25BC  frase', 128, 112, 14, 'center');
    } else if (kind === 'rec') {
      const on = Math.floor(t * 2) % 2 === 0, s = Math.floor(t * 3);
      if (on) { g.beginPath(); g.arc(24, 24, 7, 0, 7); g.fill(); } text('REC', 40, 24, 18, 'left', true); text(`00:${String(s % 60).padStart(2, '0')}`, 240, 24, 18, 'right');
      for (let i = 0; i < 24; i++) { const h = 6 + Math.abs(Math.sin(t * 6 + i * 0.9) * Math.sin(t * 2.3 + i)) * 44; g.fillRect(14 + i * 10, 84 - h / 2, 6, h); }
    } else if (kind === 'sent') {
      text('Grabadora', 128, 26, 17, 'center', true); text('Nota lista', 128, 60, 20, 'center', true);
      text('Descárgala desde el móvil', 128, 90, 14, 'center'); bar(24, 108, 208, 10, 1);
    } else if (kind === 'bright') {
      const b = 0.1 + 0.9 * (0.5 + 0.5 * Math.sin(t * 1.6));
      word('lectura'); g.fillStyle = '#05060a'; g.globalAlpha = 1 - b; g.fillRect(0, 0, 256, 128); g.globalAlpha = 1; g.fillStyle = INK;
      text(`Brillo ${Math.round(b * 90 + 10)} %`, 128, 118, 13, 'center');
    } else if (kind === 'usb') { text('Cargando', 128, 52, 22, 'center', true); bar(48, 76, 160, 14, (t * 0.2) % 1); }
    // 'off' leaves the cleared panel
    tex.needsUpdate = true;
  };
  draw('word', 0, { word: 'lectura' });
  return { tex, draw };
}

export function buildPerfboard(D) {
  const g = new T.Group();
  const w = D.pcb_w, h = D.pcb_h, t = D.pcb_t;
  const tex = perfTexture(w, h);
  const top = new T.MeshStandardMaterial({ map: tex, roughness: 0.7 });
  const side = MAT.perf;
  // BoxGeometry face order: +x, -x, +y, -y, +z, -z
  const board = new T.Mesh(new T.BoxGeometry(w, h, t), [side, side, side, side, top, top]);
  board.position.z = -t / 2;
  g.add(board);
  // M2 corner holes: dark discs on both faces
  const ix = w / 2 - D.pcb_hole_inset, iy = h / 2 - D.pcb_hole_inset;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    for (const z of [0.02, -t - 0.02]) {
      const d = new T.Mesh(new T.CircleGeometry(D.pcb_hole_d / 2, 24), MAT.dark);
      d.position.set(sx * ix, sy * iy, z);
      if (z < 0) d.rotation.y = Math.PI;
      g.add(d);
    }
  }
  // female header for the OLED (4 pins, 8.1 mm)
  g.add(box(10.16, 2.54, D.fheader_h, MAT.black, 0, D.fheader_y, D.fheader_h / 2));
  // ESP32 female header strips (back side)
  const pz = -t;
  for (const s of [-1, 1]) g.add(bx(s * D.hdr_x - 1.27, D.hdr_y0, pz - D.fheader_h, s * D.hdr_x + 1.27, D.hdr_y1, pz, MAT.black));
  // tact switches
  for (const [x, y] of D.sw12_pos) {
    g.add(bx(x - 6, y - 6, 0, x + 6, y + 6, D.sw12_body, MAT.steel));
    g.add(cylZ(D.sw12_act_d / 2, D.sw12_total - D.sw12_body, MAT.black, x, y, (D.sw12_total + D.sw12_body) / 2));
  }
  const [x6, y6] = D.sw6_pos;
  g.add(bx(x6 - 3, y6 - 3, 0, x6 + 3, y6 + 3, D.sw6_body, MAT.steel));
  g.add(cylZ(D.sw6_act_d / 2, D.sw6_total - D.sw6_body, MAT.red, x6, y6, (D.sw6_total + D.sw6_body) / 2));
  return g;
}

export function buildOled(D) {
  const g = new T.Group();
  const w = D.oled_pcb_w, h = D.oled_pcb_h, t = D.oled_pcb_t;
  const hx = D.oled_hole_dx / 2, hy = D.oled_hole_dy / 2;
  const pcb = pcbWithHoles(w, h, t, [[hx, hy], [-hx, hy], [hx, -hy], [-hx, -hy]], D.oled_hole_d, MAT.pcbBlue);
  g.add(pcb);
  const gtop = h / 2 - D.glass_top_from_pcb_top;
  g.add(bx(-D.glass_w / 2, gtop - D.glass_h, t, D.glass_w / 2, gtop, t + D.glass_t, std('#0b0c10', 0.15, 0.2)));
  const atop = gtop - D.active_top_from_glass_top, abot = atop - D.active_h;
  const screen = makeScreen();
  g.userData.screen = screen;
  const scr = new T.Mesh(new T.PlaneGeometry(D.active_w, D.active_h), new T.MeshBasicMaterial({ map: screen.tex }));
  scr.position.set(0, (atop + abot) / 2, t + D.glass_t + 0.03);
  g.add(scr);
  // male header with 4 gold pins under the module
  g.add(box(10.16, 2.54, D.mheader_h, MAT.black, 0, h / 2 - 1.35, -D.mheader_h / 2));
  for (let i = 0; i < 4; i++) g.add(box(0.64, 0.64, 3.2, MAT.gold, -3.81 + i * 2.54, h / 2 - 1.35, -D.mheader_h / 2 - 0.4));
  // SH1106 driver chip bonded on the glass edge (visual only)
  g.add(box(14, 2.2, 0.35, MAT.dark, 0, h / 2 - 2.5, t + 0.18));
  g.position.set(0, D.oled_y, D.oled_z);
  return g;
}

export function buildEsp(D) {
  const g = new T.Group();
  const pz = -D.pcb_t, ez1 = pz - D.fheader_h, ez0 = ez1 - D.esp_t;
  const y0 = D.esp_y0, y1 = D.esp_y0 + D.esp_len, w = D.esp_w;
  g.add(bx(-w / 2, y0, ez0, w / 2, y1, ez1, MAT.pcbBlack ?? std('#12141a', 0.45)));
  // gold pin tips along both edges (headers sit on the front, tips poke through)
  for (const s of [-1, 1]) for (let y = D.hdr_y0 + 1.27; y < D.hdr_y1; y += 2.54) g.add(box(0.64, 0.64, 2.6, MAT.gold, s * D.hdr_x, y, ez1 + 1.0));
  // WROOM-1 module: metal can + antenna keep-out, on the back side of the devkit
  const canY1 = D.esp_mod_y1 - 7;
  g.add(bx(-D.esp_mod_w / 2, D.esp_mod_y0, ez0 - D.esp_mod_h, D.esp_mod_w / 2, canY1, ez0, MAT.steel));
  g.add(bx(-D.esp_mod_w / 2, canY1, ez0 - 0.8, D.esp_mod_w / 2, D.esp_mod_y1, ez0, std('#14452c', 0.5)));
  for (let i = 0; i < 6; i++) g.add(box(D.esp_mod_w - 3, 0.35, 0.1, MAT.gold, 0, canY1 + 1 + i * 0.95, ez0 - 0.85)); // meander antenna
  // two USB-C ports on the free end
  for (const s of [-1, 1]) g.add(bx(s * D.usb_x - D.usb_w / 2, y0, ez0 - D.usb_h, s * D.usb_x + D.usb_w / 2, y0 + D.usb_len, ez0, MAT.steel));
  // BOOT / RST buttons and RGB LED
  for (const s of [-1, 1]) g.add(bx(s * 10 - 2, y0 + 10, ez0 - 1.6, s * 10 + 2, y0 + 13, ez0, MAT.black));
  g.add(bx(-1, y0 + 17, ez0 - 0.8, 1, y0 + 19, ez0, MAT.white));
  return g;
}

export function buildMic(D) {
  // INMP441 I2S microphone breakout on the perfboard, under the ESP32 (position approximate: the CAD has no model of it)
  const g = new T.Group();
  const pz = -D.pcb_t, hdrH = 2.5, t = 1.2, s = 14;
  g.add(box(15.24, 2.54, hdrH, MAT.black, 0, 0, pz - hdrH / 2));
  for (let i = 0; i < 6; i++) g.add(box(0.64, 0.64, hdrH + 2, MAT.gold, -6.35 + i * 2.54, 0, pz - hdrH / 2 + 0.5));
  const zt = pz - hdrH - t / 2;
  g.add(box(s, s, t, MAT.pcbPurple, 0, 8, zt));
  g.add(box(4.7, 3.8, 1.0, MAT.steel, 0, 8, zt - t / 2 - 0.5));
  g.add(cylZ(0.5, 1.05, MAT.dark, 0, 8, zt - t / 2 - 0.5));
  g.position.set(0, 4, 0);
  return g;
}

export function buildCell(L) {
  const g = new T.Group();
  const cx = (L.cell_x0 + L.cell_x1) / 2, cz = (L.z_cell0 + L.z_cell1) / 2, len = 2 * L.cell_y1;
  const cell = new T.Group();
  const r = 9.1, body = len - 6;
  const wrap = new T.Mesh(new T.CylinderGeometry(r, r, body, 40), MAT.cellWrap);
  const label = new T.Mesh(new T.CylinderGeometry(r + 0.05, r + 0.05, body * 0.55, 40, 1, true, 0.2, 2.2), MAT.cellLabel);
  const capP = new T.Mesh(new T.CylinderGeometry(r - 0.2, r - 0.2, 1.2, 40), MAT.steel); capP.position.y = body / 2 + 0.6;
  const nub = new T.Mesh(new T.CylinderGeometry(2.6, 2.6, 1.2, 24), MAT.steel); nub.position.y = body / 2 + 1.8;
  const capN = new T.Mesh(new T.CylinderGeometry(r - 0.2, r - 0.2, 1.2, 40), MAT.steel); capN.position.y = -body / 2 - 0.6;
  add(cell, wrap, label, capP, nub, capN);
  // nickel tabs
  cell.add(box(5, 6, 0.3, MAT.solder, 0, body / 2 + 3.5, r - 0.2));
  cell.add(box(5, 6, 0.3, MAT.solder, 0, -body / 2 - 3.5, r - 0.2));
  cell.position.set(cx, 0, cz);
  g.add(cell);
  return g;
}

export function buildBooster(L) {
  // SX1308 step-up module: flat PCB with inductor, trimmer, diode and the +470 uF output capacitor
  const g = new T.Group();
  const x0 = L.bst_x0, x1 = L.bst_x1, y0 = L.bst_y0, y1 = L.bst_y1, z0 = L.z_in + 2.0;
  g.add(bx(x0, y0, z0, x1, y1, z0 + 1.2, MAT.pcbBlue));
  const zt = z0 + 1.2, cx = (x0 + x1) / 2;
  g.add(bx(cx - 3.2, y0 + 7, zt, cx + 3.2, y0 + 13, zt + 3.4, MAT.ferrite));        // 4.7 uH inductor
  g.add(bx(x1 - 6, y0 + 15, zt, x1 - 2, y0 + 19, zt + 4.5, std('#2a56b8', 0.4)));    // multiturn trimmer
  g.add(bx(cx - 1, y0 + 2, zt, cx + 1, y0 + 4, zt + 0.9, MAT.dark));                 // SX1308 IC
  g.add(bx(x0 + 2, y0 + 3, zt, x0 + 4, y0 + 5, zt + 1.2, MAT.black));
  const cap = new T.Mesh(new T.CylinderGeometry(3.2, 3.2, 10, 28), MAT.cap);          // output capacitor (planned)
  cap.rotation.x = Math.PI / 2; cap.position.set(x0 + 4.5, y1 - 5, zt + 5.2);
  g.add(cap);
  g.add(box(2, 2, 0.1, MAT.steel, x0 + 4.5, y1 - 5, zt + 10.3));
  return g;
}

export function buildTp(L, D) {
  // TP4056 USB-C charger on edge: PCB in the XZ plane, thickness along Y, USB-C towards +X
  const g = new T.Group();
  const [lx, , lz] = D.tp;
  const x0 = L.tp_x0, x1 = L.tp_x1, y0 = L.tp_y0, z0 = L.z_in, z1 = z0 + lz;
  g.add(bx(x0, y0, z0, x1, y0 + D.tp_pcb_t, z1, MAT.pcbBlue));
  const yt = y0 + D.tp_pcb_t;
  g.add(bx(x1 - D.tp_usb_len, yt, L.tp_zc - D.tp_usb_w / 2, x1, L.tp_y1, L.tp_zc + D.tp_usb_w / 2, MAT.steel));
  g.add(bx(x0 + 8, yt, L.tp_zc - 2.5, x0 + 13, yt + 1.5, L.tp_zc + 2.5, MAT.dark));         // TP4056 SOP-8
  g.add(bx(x0 + 8, yt, L.tp_zc + 4, x0 + 10, yt + 0.8, L.tp_zc + 5.5, MAT.black));          // DW01
  g.add(bx(x0 + 12, yt, L.tp_zc + 4, x0 + 16, yt + 0.8, L.tp_zc + 6, MAT.black));          // FS8205
  g.add(bx(x0 + 3, yt, L.tp_zc + 5.5, x0 + 4.6, yt + 0.8, L.tp_zc + 6.5, MAT.ledRed));
  g.add(bx(x0 + 3, yt, L.tp_zc + 7.5, x0 + 4.6, yt + 0.8, L.tp_zc + 8.5, MAT.ledGreen));
  for (const dz of [-6, -3, 3, 6]) g.add(bx(x0 + 0.4, y0 - 0.1, L.tp_zc + dz - 0.6, x0 + 2.2, yt + 0.1, L.tp_zc + dz + 0.6, MAT.gold)); // B+ B- OUT+ OUT- pads
  return g;
}

// ---- ESP32-S3 as a schematic package for the "two cores" slide. The die art is invented; the task layout is real
// (src/tasks.cpp): core 1 runs rsvp 5 / input 4 / ui 3 / display 2 / recording 2, core 0 runs net 2 plus the Wi-Fi and HTTP tasks.
function labelTexture(lines, bg, fg = '#f2f0eb', w = 256, h = 128) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach(([s, px, bold], i) => { g.font = `${bold ? 'bold ' : ''}${px}px system-ui, sans-serif`; g.fillText(s, w / 2, h / 2 + (i - (lines.length - 1) / 2) * (px * 1.25)); });
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export function buildChip() {
  const g = new T.Group();
  const tiles = [], cores = [], movers = [];
  const slab = box(236, 236, 12, std('#17181c', 0.5), 0, 0, 6);
  g.add(slab);
  const pins = new T.Group();
  for (let i = 0; i < 16; i++) for (const [x, y, w, h] of [[-118 - 5, -105 + i * 14, 10, 5], [118 + 5, -105 + i * 14, 10, 5], [-105 + i * 14, -118 - 5, 5, 10], [-105 + i * 14, 118 + 5, 5, 10]]) pins.add(box(w, h, 3, MAT.gold, x, y, 2));
  g.add(pins);
  const core = (id, x, color, title, sub) => {
    const m = std(color, 0.55);
    const geo = new T.BoxGeometry(100, 212, 6); geo.translate(0, 0, 3);
    const cv = document.createElement('canvas'); cv.width = 200; cv.height = 424;
    const cg = cv.getContext('2d'); cg.fillStyle = color; cg.fillRect(0, 0, 200, 424); cg.fillStyle = '#f2f0eb'; cg.textAlign = 'center';
    cg.font = 'bold 30px system-ui, sans-serif'; cg.fillText(title, 100, 46); cg.font = '20px system-ui, sans-serif'; cg.fillText(sub, 100, 78);
    const dt = new T.CanvasTexture(cv); dt.colorSpace = T.SRGBColorSpace; dt.anisotropy = 8;
    const mesh = new T.Mesh(geo, [m, m, m, m, new T.MeshBasicMaterial({ map: dt }), m]);
    mesh.position.set(x, 0, 12); mesh.scale.z = 0.001; g.add(mesh); cores.push({ id, mesh, t: 0 });
  };
  core(0, -57, '#55534e', 'NÚCLEO 0', 'radio y red');
  core(1, 57, '#8f2f26', 'NÚCLEO 1', 'aplicación');
  const tile = (core, name, sub, x, y, h, color, delay, w = 84, d = 30) => {
    const m = std(color, 0.5), geo = new T.BoxGeometry(w, d, h); geo.translate(0, 0, h / 2);
    const mesh = new T.Mesh(geo, [m, m, m, m, new T.MeshBasicMaterial({ map: labelTexture([[name, 34, true], [sub, 20]], color, '#1f1e1c') }), m]);
    mesh.position.set(x, y, 18); mesh.scale.z = 0.001; g.add(mesh);
    const o = { id: name, core, mesh, mat: m, base: new T.Color(color), h, delay, t: 0, top: new T.Vector3(x, y, 18 + h) };
    tiles.push(o); return o;
  };
  // core 1: the taller the tile, the higher the priority
  const rsvp = tile(1, 'rsvp', 'prioridad 5', 57, 62, 40, '#d9d6cd', 0);
  const input = tile(1, 'input', 'prioridad 4', 57, 28, 32, '#cfcbc0', 0.15);
  const ui = tile(1, 'ui', 'prioridad 3', 57, -6, 24, '#c4c0b4', 0.3);
  const display = tile(1, 'display', 'prioridad 2', 57, -40, 16, '#b9b5a8', 0.45);
  const rec = tile(1, 'recording', 'prioridad 2', 57, -74, 16, '#b9b5a8', 0.6);
  // core 0: only net is ours; the other two are system tasks, so no priority is claimed for them
  const net = tile(0, 'net', 'prioridad 2', -57, 62, 16, '#d9d6cd', 0);
  const http = tile(0, 'HTTP', 'servidor', -57, 28, 16, '#cfcbc0', 0.15);
  const wifi = tile(0, 'Wi-Fi', 'pila de red', -57, -6, 16, '#c4c0b4', 0.3);
  // shared bus between the cores: the queues cross here
  const busMat = new T.MeshBasicMaterial({ color: '#e0a030', transparent: true, opacity: 0.25 });
  const bus = new T.Mesh(new T.BoxGeometry(8, 206, 2), busMat); bus.position.set(0, 0, 13.5); bus.visible = false; g.add(bus);
  // die traces: faint lines on the silicon so the chip reads as a chip, not a box
  const trace = new T.MeshBasicMaterial({ color: '#3a3f48' });
  for (let i = -4; i <= 4; i++) { g.add(box(2, 226, 0.6, trace, i * 25, 0, 12.3)); g.add(box(226, 2, 0.6, trace, 0, i * 25, 12.3)); }
  // messages: small beads sliding along a chain of tiles; a tile glows while one is near
  const bead = (nodes, speed, color = '#ffd9d2') => {
    const m = new T.Mesh(new T.SphereGeometry(5, 16, 12), new T.MeshBasicMaterial({ color }));
    m.visible = false; g.add(m);
    movers.push({ m, nodes, path: nodes.map((n) => n.top.clone().add(new T.Vector3(0, 0, 8))), speed });
  };
  bead([input, ui, rsvp, display], 0.3);
  bead([net, ui], 0.4, '#cfe6ff');
  bead([rsvp, display], 0.7, '#ffffff');
  bead([rec, ui], 0.25, '#bff0d0');
  return { group: g, tiles, cores, movers, pins, slab, bus };
}

// ---- future hardware: a custom PCB and the slim finished device (illustrative, not CAD: sizes are a plausible target)
function rrShape(w, h, r) {
  const s = new T.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
// beveled extrusion: the outline is inset by the bevel so the finished part keeps its nominal size
const extrude = (w, h, r, depth, mat, z0, hole, b = 0.45) => {
  const sh = rrShape(w - 2 * b, h - 2 * b, Math.max(0.5, r - b));
  if (hole) sh.holes.push(rrShape(hole[0] + 2 * b, hole[1] + 2 * b, Math.max(0.5, hole[2] + b)));
  const m = new T.Mesh(new T.ExtrudeGeometry(sh, { depth: depth - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 3, curveSegments: 12 }), mat);
  m.position.z = z0 + b; return m;
};

// Final product, illustrative: about 50 x 75 x 9.5 mm. Real SELECT and rocker STLs, scaled to the smaller body.
export function buildFuture(geo) {
  const g = new T.Group();
  const mats = [];
  const fade = (m) => { const c = m.clone(); c.transparent = true; mats.push(c); return c; };
  // --- PCB 42 x 66 x 1 (front = +z), centred on z = 0
  const pcb = new T.Group();
  const mask = std('#10241f', 0.45);
  pcb.add(box(42, 66, 1, mask, 0, 0, 0));
  const put = (...a) => pcb.add(box(...a));
  put(30, 27, 1, std('#1d3f8f', 0.5), 0, 13, 1);            // OLED module
  put(27, 18, 1.2, MAT.dark, 0, 15, 2.1);                   // glass
  for (const [x, y] of [[-10.16, -14.73], [13.97, -21.4], [13.97, -6.16]]) { put(6, 6, 2.2, MAT.steel, x, y, 1.6); put(3.2, 3.2, 0.8, MAT.black, x, y, 3.1); }
  put(3.8, 2.7, 1, MAT.steel, 2.5, -30, 0.8);               // microphone
  // back (-z): ESP32-S3 module whose antenna reaches the board edge, USB-C, charger and boost kept in the top band
  put(18, 22, 2.4, MAT.steel, 0, 22, -1.7);
  put(18, 6, 0.4, std('#c9a24a', 0.4, 0.7), 0, 30, -3.0);
  put(9, 7.3, 3.2, MAT.steel, 0, -29.6, -1.8);
  put(5, 4, 1.5, MAT.black, -14, 30, -1.25); put(4, 4, 2, MAT.ferrite, 14, 28, -1.5); put(4, 3, 1.4, MAT.black, 14, 21, -1.2);
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 22; i++) put(1.2, 0.7, 0.5, MAT.perfPad, -17 + rnd() * 34, -26 + rnd() * 30, -0.75);
  g.add(pcb);
  // --- shell: matte black, bevelled, with a dark parting line
  const shellM = fade(std('#1b1b1d', 0.62));
  const seamM = fade(std('#050506', 0.8));
  const frontShell = new T.Group(), backShell = new T.Group();
  const W = 50, Hh = 75, R = 8, wall = 1.2, inner = [W - 2 * wall, Hh - 2 * wall, R - wall];
  frontShell.add(extrude(W, Hh, R, 4.1, shellM, -0.6, inner), extrude(W, Hh, R, 1.0, shellM, 3.5));
  backShell.add(extrude(W, Hh, R, 4.15, shellM, -5.0 + 1.0, inner), extrude(W, Hh, R, 1.0, shellM, -5.0));
  const seam = extrude(W - 0.3, Hh - 0.3, R, 0.3, seamM, -0.85, [W - 2 * wall - 0.3, Hh - 2 * wall - 0.3, R - wall], 0.05);
  backShell.add(seam);
  // real cap STLs, flattened a little so the stem stays inside the thin body
  const redM = fade(MAT.red);
  const cap = (stl, cx, cy) => {
    const holder = new T.Group(), m = new T.Mesh(stl, redM);
    m.rotation.x = Math.PI; m.position.set(-cx, -cy, 0); holder.add(m);
    holder.position.set(cx, cy, 5.8); holder.scale.set(0.7, 0.7, 0.3);
    return holder;
  };
  if (geo) frontShell.add(cap(geo.select_cap, -10.16, -14.73), cap(geo.rocker, 13.97, -14.93));
  // display: recessed bezel frame, glass with the reading screen and a soft highlight
  const cv = document.createElement('canvas'); cv.width = 520; cv.height = 360;
  const cg = cv.getContext('2d'); cg.fillStyle = '#000'; cg.fillRect(0, 0, 520, 360);
  cg.font = '600 92px Georgia, serif'; cg.textBaseline = 'middle'; cg.textAlign = 'left';
  const parts = [['lec', '#e9e6df'], ['t', '#e8574a'], ['ura', '#e9e6df']];
  let px = 260 - parts.reduce((n, [t]) => n + cg.measureText(t).width, 0) / 2;
  for (const [t, col] of parts) { cg.fillStyle = col; cg.fillText(t, px, 190); px += cg.measureText(t).width; }
  const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
  const scrM = new T.MeshBasicMaterial({ map: tex, transparent: true }); mats.push(scrM);
  const frameM = fade(std('#0b0b0c', 0.3, 0.2));
  const frame = extrude(33, 23.5, 3, 0.7, frameM, 4.5, [30, 20.5, 2], 0.2); frame.position.set(0, 14, frame.position.z);
  const scr = new T.Mesh(new T.PlaneGeometry(30, 20.5), scrM); scr.position.set(0, 14, 5.22);
  frontShell.add(frame, scr);
  const hole = new T.Mesh(new T.CircleGeometry(0.55, 16), fade(MAT.dark)); hole.position.set(2.5, -32.5, 4.52); frontShell.add(hole); // mic port
  // USB-C opening on the bottom edge, with its metal tongue
  const slot = new T.Mesh(new T.BoxGeometry(9.6, 2.4, 3.4), fade(MAT.dark)); slot.position.set(0, -37.1, -1.8); backShell.add(slot);
  const tongue = new T.Mesh(new T.BoxGeometry(7.6, 0.6, 1.2), fade(MAT.steel)); tongue.position.set(0, -35.9, -1.8); backShell.add(tongue);
  // flat LiPo behind the board, clear of the antenna band
  const batt = new T.Group();
  const battM = fade(std('#bfc4cf', 0.4, 0.5));
  const cell = new T.Mesh(new T.BoxGeometry(36, 40, 3.2), battM); cell.position.set(0, -8, -2.3); batt.add(cell);
  g.add(frontShell, backShell, batt);
  return { group: g, pcb, frontShell, backShell, batt, mats, scrM };
}
