// Deck engine: 1920x1080 stage scaled to the window, slides with click steps, RSVP demo player, QR, battery plans, 3D viewers.
import { addViewer } from './scene.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const params = new URLSearchParams(location.search);
const PRINT = params.has('print');
const stage = $('#stage');
const slides = $$('.slide');
let cur = -1, step = 0, scale = 1;
const viewers = new Map(); // slide -> Viewer
const players = new Map(); // .rsvp element -> player
const flows = new Map(); // slide -> animated flow diagram

if (PRINT) document.body.classList.add('print');

/* ---------- fit ---------- */
function fit() {
  if (PRINT) return;
  scale = Math.min(innerWidth / 1920, innerHeight / 1080);
  stage.style.transform = `translate(${-960 * scale}px, ${-540 * scale}px) scale(${scale})`;
  const pr = Math.min(2, scale * (devicePixelRatio || 1));
  viewers.forEach((v) => v.setPixelRatio(pr));
}
addEventListener('resize', fit);

/* ---------- RSVP player (focal letter = optimal recognition point) ---------- */
const orp = (n) => (n <= 1 ? 0 : n <= 5 ? 1 : n <= 9 ? 2 : n <= 13 ? 3 : 4);
function makePlayer(el) {
  const words = el.dataset.text.trim().split(/\s+/);
  const wpm = +el.dataset.wpm || 300;
  const parts = ['l', 'f', 'r'].map((c) => Object.assign(document.createElement('span'), { className: c }));
  el.replaceChildren(...parts);
  const showWord = (w) => {
    const core = w.replace(/^[¿¡"«(]+|[.,;:!?"»)…]+$/g, '') || w;
    const start = w.indexOf(core), k = start + orp(core.length);
    parts[0].textContent = w.slice(0, k); parts[1].textContent = w[k] ?? ''; parts[2].textContent = w.slice(k + 1);
  };
  let i = 0, timer = 0;
  const delay = (w) => {
    const base = 60000 / wpm;
    const core = w.replace(/[.,;:!?"»)…]+$/g, '');
    const hold = /[.!?…]$/.test(w) ? 300 : /[,;:]$/.test(w) ? 200 : [...core].length > 8 ? 125 : 100;
    return (base * hold) / 100;
  };
  const tick = () => {
    showWord(words[i]);
    const d = delay(words[i]) + (i === words.length - 1 ? 900 : 0);
    i = (i + 1) % words.length;
    timer = setTimeout(tick, d);
  };
  showWord(words[+el.dataset.still || 0]);
  return { start() { if (!timer && !PRINT) tick(); }, stop() { clearTimeout(timer); timer = 0; i = 0; } };
}
$$('.rsvp').forEach((el) => players.set(el, makePlayer(el)));

/* ---------- QR (own rendering over the vendored generator) ---------- */
function drawQr(el, text) {
  const q = window.qrcode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount(), m = 2;
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + m},${r + m}h1v1h-1z`;
  el.innerHTML = `<svg viewBox="0 0 ${n + 2 * m} ${n + 2 * m}" shape-rendering="crispEdges" role="img" aria-label="Código QR de ${text}"><path d="${d}" fill="#1F1E1C"/></svg>`;
}
$$('[data-qr]').forEach((el) => drawQr(el, el.dataset.qr));

/* ---------- battery plans, drawn from layout.json (same numbers as the CAD) ---------- */
async function drawPlans() {
  const host = $('#plans'); if (!host) return;
  const { D, L } = await fetch('layout.json').then((r) => r.json());
  const S = 3.3, rr = (x) => x * S;
  const rect = (x0, y0, x1, y1, cls, rx = 3) => `<rect class="${cls}" x="${rr(Math.min(x0, x1))}" y="${rr(-Math.max(y0, y1))}" width="${rr(Math.abs(x1 - x0))}" height="${rr(Math.abs(y1 - y0))}" rx="${rx}"/>`;
  const txt = (x, y, s, anchor = 'middle') => `<text class="tx" x="${rr(x)}" y="${rr(-y)}" text-anchor="${anchor}">${s}</text>`;
  const svg = (w, h, yTop, yBot, inner) => `<svg width="${rr(w)}" height="${rr(h)}" viewBox="${-rr(w / 2)} ${-rr(yTop)} ${rr(w)} ${rr(h)}">${inner}</svg>`;
  const shell = (w, yTop, yBot, r) => `<rect class="sh" x="${-rr(w / 2)}" y="${-rr(yTop)}" width="${rr(w)}" height="${rr(yTop - yBot)}" rx="${rr(r)}"/>`;
  const board = `<rect class="bd" x="${-rr(D.pcb_w / 2)}" y="${-rr(D.pcb_h / 2)}" width="${rr(D.pcb_w)}" height="${rr(D.pcb_h)}"/>`;
  // A: first idea (commit 5914364): 62.6 x 94.4 case, a LiPo on edge at the top end, TP4056 on edge at the bottom end
  const aw = 62.6, ah = 94.4;
  const A = svg(aw, ah, ah / 2, -ah / 2,
    shell(aw, ah / 2, -ah / 2, 14) + board + rect(-24, 31, 24, 35, 'pt hl', 2) + rect(-14, -37, 14, -34, 'pt', 2) +
    txt(0, 38.5, 'LiPo 500 mAh (de canto)') + txt(0, -41, 'TP4056 (de canto)') + txt(0, 0, 'perfboard'));
  // B: final layout from layout.json: 18650 lying beside the ESP32
  const B = svg(L.hw * 2, L.length, L.y_top_out, L.y_bot_out,
    shell(L.hw * 2, L.y_top_out, L.y_bot_out, D.r_corner) + board +
    rect(-D.esp_w / 2, D.esp_y0, D.esp_w / 2, D.esp_y0 + D.esp_len, 'pt') +
    rect(L.cell_x0, -L.cell_y1, L.cell_x1, L.cell_y1, 'pt hl', 9) +
    rect(L.bst_x0, L.bst_y0, L.bst_x1, L.bst_y1, 'pt') + rect(L.tp_x0, L.tp_y0, L.tp_x1, L.tp_y1, 'pt') +
    txt(0, 0, 'ESP32-S3') + txt((L.cell_x0 + L.cell_x1) / 2, 0, '18650') + txt((L.bst_x0 + L.bst_x1) / 2, -19, 'SX1308') + txt((L.tp_x0 + L.tp_x1) / 2, -39.5, 'TP4056'));
  host.innerHTML = `
    <div class="plan st" data-step="1">${A}<h3>Primera idea</h3><p class="small">62,6 × 94,4 mm</p></div>
    <div class="big-arrow st" data-step="2"><svg viewBox="0 0 90 90"><path d="M10 45h66M52 21l24 24-24 24"/></svg></div>
    <div class="plan st" data-step="2">${B}<h3>18650 tumbada junto al ESP32</h3><p class="small">${(L.hw * 2).toFixed(1).replace('.', ',')} × ${L.length.toFixed(2).replace('.', ',')} mm</p></div>`;
}

/* ---------- animated flow diagrams (software slides), drawn from the specs below ---------- */
// Layout: 4 columns, 2 rows; row 0 runs left to right, row 1 right to left, so a flow reads as a snake.
// Every node is revealed at its own step and a packet travels along the edge that leads into it.
// Names, queue sizes and limits come from src/tasks.cpp, lib/app/messages.h and docs/WEB-API.md.
const COLS = [0, 455, 910, 1364], ROWS = [30, 330], NW = 300, NH = 170;
const FLOWS = {
  pulse: [
    ['Botón SELECT', ['GPIO 6, pulsador'], 'hw', '', 0, 0, ''],
    ['ISR', ['solo encola','el flanco'], '', 'interrupción', 1, 0, 'GPIO'],
    ['input', ['antirrebote y','pulsación larga'], 'c1', 'núcleo 1 · prio 4', 2, 0, 'edges · 16'],
    ['ui', ['máquina de estados','del menú'], 'c1', 'núcleo 1 · prio 3', 3, 0, 'ui_events · 16'],
    ['rsvp', ['pausa o reanuda','la lectura'], 'c1', 'núcleo 1 · prio 5', 3, 1, 'rsvp_cmds · 8'],
    ['ViewModel', ['estado compartido','protegido con mutex'], '', 'memoria', 2, 1, 'escribe'],
    ['display', ['única dueña del I²C'], 'c1', 'núcleo 1 · prio 2', 1, 1, 'avisa'],
    ['OLED', ['la pantalla cambia'], 'hw', '', 0, 1, 'I²C'],
  ],
  pdf: [
    ['Móvil', ['abre el PDF con pdf.js'], '', 'navegador', 0, 0, ''],
    ['Texto limpio', ['el PDF ya es texto'], '', 'navegador', 1, 0, 'texto'],
    ['Wi-Fi y PIN', ['POST /api/auth'], 'c0', 'núcleo 0 · red', 2, 0, 'Wi-Fi «Leeloo»'],
    ['Subida', ['POST /api/books', '≤ 1 MiB · máx. 20 libros'], 'c0', 'núcleo 0 · HTTP', 3, 0, 'con PIN'],
    ['Archivo temporal', ['en LittleFS'], 'hw', 'flash', 3, 1, 'escribe'],
    ['Renombrado', ['sustituye al anterior'], 'hw', 'flash', 2, 1, 'rename'],
    ['Posición', ['un .pos por libro'], 'hw', 'flash', 1, 1, 'guarda'],
    ['Lectura RSVP', ['retoma donde lo dejaste'], 'c1', 'núcleo 1', 0, 1, 'abre'],
  ],
  voice: [
    ['Micrófono', ['INMP441 · I²S', '16 kHz · 16 bits'], 'hw', '', 0, 0, ''],
    ['recording', ['WAV de 5 s a 10 min'], 'c1', 'núcleo 1', 1, 0, 'I²S'],
    ['Móvil', ['GET /api/recording', 'comprueba el archivo'], '', 'navegador', 2, 0, 'Wi-Fi'],
    ['Whisper', ['whisper-large-v3-turbo', 'español'], '', 'Groq', 3, 0, 'audio'],
    ['Resumen', ['openai/gpt-oss-20b'], '', 'Groq', 3, 1, 'texto'],
    ['Texto y resumen', ['se leen en el móvil'], '', 'navegador', 2, 1, 'resumen'],
    ['Confirmación', ['POST …/ack con los bytes'], '', 'navegador', 1, 1, 'ok'],
    ['Borrado', ['solo si coincide el tamaño'], 'c0', 'leeloo', 0, 1, 'ack'],
  ],
};

function buildFlow(host, spec) {
  const pos = spec.map(([, , , , c, r]) => ({ x: COLS[c], y: ROWS[r] }));
  let nodes = '', edges = '';
  spec.forEach(([t, sub, k, tag, , row, label], i) => {
    const { x, y } = pos[i];
    nodes += `<g class="nd ${k} st" data-step="${i}"><rect x="${x}" y="${y}" width="${NW}" height="${NH}" rx="14"/>` +
      (tag ? `<text class="tag ${k === 'c0' ? 'k0' : ''}" x="${x + 24}" y="${y + 34}">${tag}</text>` : '') +
      `<text class="nt" x="${x + 24}" y="${y + 78}">${t}</text>` +
      sub.map((l, j) => `<text class="ns" x="${x + 24}" y="${y + 112 + j * 28}">${l}</text>`).join('') + '</g>';
    if (i === 0) return;
    const a = pos[i - 1], b = pos[i], cy = (y) => y + NH / 2;
    let d, lx, ly, anchor = 'middle';
    if (a.y === b.y) {
      const right = b.x > a.x, x1 = right ? a.x + NW : a.x, x2 = right ? b.x : b.x + NW;
      d = `M${x1 + (right ? 6 : -6)},${cy(a.y)} L${x2 + (right ? -6 : 6)},${cy(a.y)}`; lx = (x1 + x2) / 2; ly = cy(a.y) - 18;
    } else { d = `M${a.x + NW / 2},${a.y + NH + 4} L${b.x + NW / 2},${b.y - 4}`; lx = a.x + NW / 2 + 22; ly = (a.y + NH + b.y) / 2 + 8; anchor = 'start'; }
    edges += `<g class="ed st" data-step="${i}"><path id="${host.dataset.flow}-e${i}" d="${d}"/><text x="${lx}" y="${ly}" text-anchor="${anchor}">${label}</text></g>`;
  });
  host.innerHTML = `<svg viewBox="0 0 1664 560">${edges}${nodes}<circle class="pkt" r="10"/></svg>`;
  const pkt = $('.pkt', host);
  return {
    run(n, prev) {
      pkt.style.opacity = 0;
      if (PRINT || prev == null || n !== prev + 1) return;
      const path = $(`#${host.dataset.flow}-e${n}`, host); if (!path) return;
      const L = path.getTotalLength(), t0 = performance.now();
      const tick = (now) => {
        const u = Math.min(1, (now - t0) / 800), p = path.getPointAtLength(L * u);
        pkt.setAttribute('cx', p.x); pkt.setAttribute('cy', p.y); pkt.style.opacity = u < 1 ? 1 : 0;
        if (u < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    },
  };
}
$$('[data-flow]').forEach((el) => flows.set(el.closest('.slide'), buildFlow(el, FLOWS[el.dataset.flow])));

/* ---------- steps ---------- */
const maxStep = (s) => Math.max(+s.dataset.steps || 0, ...$$('[data-step]', s).map((e) => +e.dataset.step));
function applyStep(s, n, prev) {
  $$('[data-step]', s).forEach((e) => e.classList.toggle('on', n >= +e.dataset.step));
  $$('[data-at]', s).forEach((e) => e.classList.toggle('at', e.dataset.at.split(' ').includes(String(n))));
  viewers.get(s)?.setStep(n);
  flows.get(s)?.run(n, prev);
}

function activate(i, st) {
  const prev = slides[cur];
  if (prev) {
    prev.classList.remove('active');
    viewers.get(prev) && (viewers.get(prev).running = false);
    $$('.rsvp', prev).forEach((e) => players.get(e).stop());
  }
  cur = i; step = st;
  const s = slides[i];
  s.classList.add('active');
  applyStep(s, st);
  const v = viewers.get(s);
  if (v) { v.setStep(st, true); v.running = true; }
  $$('.rsvp', s).forEach((e) => players.get(e).start());
  $('#prog').style.width = `${((i + 1) / slides.length) * 100}%`;
  history.replaceState(null, '', `#s${i + 1}`);
}
const go = (i, st = 0) => { if (i >= 0 && i < slides.length) activate(i, st); };
const next = () => (step < maxStep(slides[cur]) ? (step++, applyStep(slides[cur], step, step - 1)) : go(cur + 1, 0));
const prev = () => (step > 0 ? (step--, applyStep(slides[cur], step, step + 1)) : go(cur - 1, maxStep(slides[cur - 1] ?? slides[0])));

addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) { e.preventDefault(); next(); }
  else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) { e.preventDefault(); prev(); }
  else if (e.key === 'Home') go(0);
  else if (e.key === 'End') go(slides.length - 1);
  else if (e.key === 'f') document.fullscreenElement ? document.exitFullscreen?.() : document.documentElement.requestFullscreen?.().catch(() => {});
});
addEventListener('click', (e) => { if (!PRINT && !e.target.closest('a')) (e.clientX < innerWidth * 0.18 ? prev : next)(); });

/* ---------- boot ---------- */
async function boot() {
  await drawPlans();
  for (const s of slides) {
    const holder = $('[data-viewer]', s);
    if (!holder) continue;
    try { viewers.set(s, addViewer(holder, holder.dataset.viewer)); }
    catch (err) { console.warn('WebGL unavailable', err); holder.classList.add('nogl'); }
  }
  fit();
  if (PRINT) {
    for (const [s] of viewers) applyStep(s, 99);
    $$('[data-step]').forEach((e) => e.classList.add('on'));
    for (const sl of slides) $$('[data-at]', sl).forEach((e) => e.classList.toggle('at', e.dataset.at.split(' ').includes(String(maxStep(sl)))));
    await Promise.all([...viewers.values()].map((v) => v.freeze()));
    document.body.dataset.ready = '1';
    return;
  }
  const first = Math.max(0, Math.min(slides.length - 1, (parseInt((location.hash.match(/s(\d+)/) || [])[1], 10) || 1) - 1));
  activate(first, +params.get('step') || 0);
  if (params.has('still')) viewers.forEach((v) => { v.staticFrame = true; });
  document.body.dataset.ready = '1';
}
boot();
