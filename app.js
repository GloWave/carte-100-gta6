'use strict';
/* Carte 100 % : suivi de complétion sur la carte de GTA 6.
   Source « gtadb » : 1 unité = 1 mètre du jeu (x vers l'est, y vers le nord), tuiles de map.gtadb.org (CC BY 4.0).
   Source « image » : 1 unité = 1 pixel de l'image chargée, étalonnage manuel. */

const SOURCE = localStorage.getItem('carte100:source') || 'gtadb';
const KEY = 'carte100:v2:' + SOURCE;
const GTADB = SOURCE === 'gtadb';
const RANK = { ville: 3, quartier: 2, batiment: 1 };
const TYPE_LABEL = { ville: 'Ville', quartier: 'Quartier', batiment: 'Bâtiment' };
const STATUS_LABEL = { todo: 'À faire', wip: 'En cours', done: 'Fait' };
const STATUS_COLOR = { todo: '#e5484d', wip: '#f5a524', done: '#30a46c' };
const TYPE_COLOR = { ville: '#c4a7ff', quartier: '#ffd166' };
const LIEU_TYPES = { residential: 'Résidentiel', retail: 'Commerce', transportation: 'Transport', demolished: 'Démoli', natural: 'Nature', industrial: 'Industriel', hotel: 'Hôtel', leisure: 'Loisirs', government: 'Administration', closed: 'Fermé', utilities: 'Services', landmark: 'Monument', public: 'Public', restaurant: 'Restaurant', construction: 'Chantier', office: 'Bureaux', agriculture: 'Agriculture', garage: 'Garage et station-service', enterable: 'On peut entrer', events: 'Événement', unconfirmed: 'À confirmer' };
const TOUCH = matchMedia('(pointer: coarse)').matches;
const HINTS = {
  nav: TOUCH ? 'Glisser pour se déplacer, pincer pour zoomer, toucher une zone ou un lieu pour le valider.' : 'Glisser pour se déplacer, molette pour zoomer, clic sur une zone ou un lieu pour le valider.',
  paint: (TOUCH ? 'Glisser le doigt' : 'Cliquer-glisser') + ' pour marquer les cases faites (repasser sur une case faite pour l’effacer). ' + (TOUCH ? 'Deux doigts = déplacer et zoomer.' : 'Espace maintenu = déplacer.'),
  exclude: (TOUCH ? 'Glisser le doigt' : 'Cliquer-glisser') + ' pour exclure (ou réinclure) des cases : elles ne comptent plus dans le %. ' + (TOUCH ? 'Deux doigts = déplacer et zoomer.' : 'Espace maintenu = déplacer.'),
  rect: (TOUCH ? 'Glisser le doigt' : 'Cliquer-glisser') + ' pour tracer une zone rectangulaire. Le type se choisit dans la liste en haut.',
  draw: 'Cliquer pour poser les points, double-clic ou Entrée pour fermer, Retour arrière = annuler un point, Échap = abandonner.',
  search: 'Choisis une catégorie où il te manque des objets : la carte montre où ils sont.',
  measure: 'Cliquer deux points pour mesurer la distance.' + (GTADB ? '' : ' Avec une distance connue en jeu, on étalonne l\'échelle.')
};

/* ---------- état ---------- */
function defaultState() {
  return {
    version: 2, source: SOURCE, image: null, mPerPx: GTADB ? 1 : null, style: 'day',
    grid: { cellPx: GTADB ? 100 : 64, done: [], excluded: [], waterApplied: false },
    zones: [], nextId: 1, showGrid: true, showLieux: true,
    lieuxDone: [], hiddenTypes: ['demolished', 'construction'],
    found: {}
  };
}
function loadState() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.version === 2) return s; } catch (e) {}
  return null;
}
let S = loadState() || defaultState();
if (GTADB) S.mPerPx = 1;
let done = new Set(S.grid.done), excluded = new Set(S.grid.excluded), lieuxDone = new Set(S.lieuxDone);
let saveTimer;
function snapshot() { S.grid.done = [...done]; S.grid.excluded = [...excluded]; S.lieuxDone = [...lieuxDone]; return S; }
function writeLocal() {
  try { localStorage.setItem(KEY, JSON.stringify(snapshot())); }
  catch (e) { toast('Sauvegarde impossible : ' + e.message); }
}
// save() = modification faite sur cet appareil : enregistrée en local puis envoyée à la synchro
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { S.updatedAt = Date.now(); writeLocal(); markDirty(); }, 250);
}
const newId = () => Date.now() * 1000 + Math.floor(Math.random() * 1000);
const touch = z => { z.u = Date.now(); };

/* ---------- IndexedDB pour l'image perso (trop lourde pour localStorage) ---------- */
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('carte100', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function idbOp(mode, fn) {
  const db = await idb();
  return new Promise((res, rej) => {
    const req = fn(db.transaction('files', mode).objectStore('files'));
    req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error);
  });
}
const idbGet = k => idbOp('readonly', s => s.get(k));
const idbSet = (k, v) => idbOp('readwrite', s => s.put(v, k));

/* ---------- utilitaires ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let toastTimer;
function toast(msg, act, fn) { // act : libellé d'un bouton facultatif (« Annuler »)
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  const hide = () => t.classList.remove('show');
  if (act) { const b = document.createElement('button'); b.textContent = act; b.onclick = () => { hide(); fn(); }; t.append(b); }
  clearTimeout(toastTimer); toastTimer = setTimeout(hide, act ? 6000 : 2600);
}
const pct = (a, b) => b ? Math.floor(a / b * 1000) / 10 : 0;
const fr = n => n.toLocaleString('fr-FR');
function fmtDist(u) {
  if (S.mPerPx) { const m = u * S.mPerPx; return m >= 1000 ? (m / 1000).toFixed(2).replace('.', ',') + ' km' : Math.round(m) + ' m'; }
  return Math.round(u) + ' px';
}
function fmtArea(u2) {
  if (S.mPerPx) { const m2 = u2 * S.mPerPx * S.mPerPx; return m2 >= 1e6 ? (m2 / 1e6).toFixed(2).replace('.', ',') + ' km²' : fr(Math.round(m2)) + ' m²'; }
  return fr(Math.round(u2)) + ' px²';
}

/* ---------- carte de test (mode image, si aucune image chargée) ---------- */
function makeTestMap() {
  return new Promise(res => {
    const W = 2048, H = 2048, c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = '#16587c'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#4c7a42'; g.beginPath(); g.ellipse(1000, 1050, 700, 850, .3, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,255,.6)'; g.font = 'bold 80px system-ui'; g.textAlign = 'center';
    g.fillText('IMAGE DE TEST', W / 2, 160); g.font = '36px system-ui';
    g.fillText('Réglages → Image de la carte pour charger la tienne', W / 2, 220);
    c.toBlob(b => res({ blob: b, w: W, h: H, name: 'Image de test' }), 'image/jpeg', .88);
  });
}

/* ---------- Leaflet ---------- */
const map = L.map('map', {
  crs: L.CRS.Simple, minZoom: GTADB ? -6 : -5, maxZoom: GTADB ? 3 : 4, zoomSnap: .25, zoomDelta: .5, wheelPxPerZoomLevel: 100,
  doubleClickZoom: false, boxZoom: false, preferCanvas: false
});
map.setView([0, 0], -5);
map.attributionControl.setPrefix(false);
map.createPane('base').style.zIndex = 150;
map.createPane('grid').style.zIndex = 350;
map.getPane('grid').style.pointerEvents = 'none';
map.createPane('lieux').style.zIndex = 620;
const lieuxRenderer = L.canvas({ pane: 'lieux', padding: .3 });
// le canvas des lieux capte les clics même vide : les points à trouver passent au-dessus de lui
map.createPane('find').style.zIndex = 630;
const findRenderer = L.svg({ pane: 'find', padding: .3 });

// origine et étendue de la grille (en unités de carte)
let X0 = 0, Y0 = 0, W = 0, H = 0, cols = 0, rows = 0;
let baseLayer = null, imgURL = null, DATA = null, WATER = null;

function computeGrid() { const cp = S.grid.cellPx; cols = Math.ceil(W / cp); rows = Math.ceil(H / cp); }
function cellAt(ll) {
  const cp = S.grid.cellPx, c = Math.floor((ll.lng - X0) / cp), r = Math.floor((ll.lat - Y0) / cp);
  return (c < 0 || r < 0 || c >= cols || r >= rows) ? null : [c, r];
}
const ck = (c, r) => c + ',' + r;

/* tuiles gtadb : niveau z (0..6) = 2^(z-5) px/m, 4×4 tuiles au niveau 0 centrées sur (0,0) → zoom Leaflet = z - 5 */
const GTADB_SETS = {
  day: { label: 'Carte du jeu', sea: '#2f90b0', ranges: { 0: [[0, 0], [2, 3]], 1: [[1, 1], [5, 6]], 2: [[2, 2], [10, 12]], 3: [[4, 4], [20, 25]], 4: [[8, 8], [41, 51]], 5: [[17, 17], [83, 103]], 6: [[34, 34], [167, 206]] } },
  'gtadb,1': { label: 'Carte gtadb (noms de rues)', sea: '#2c68a4', ranges: { 0: [[0, 0], [2, 3]], 1: [[1, 1], [5, 6]], 2: [[2, 2], [10, 12]], 3: [[5, 5], [20, 25]], 4: [[11, 11], [40, 50]], 5: [[22, 22], [80, 100]], 6: [[44, 44], [160, 200]] } }
};
const EMPTY = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
const GtadbLayer = L.TileLayer.extend({
  getTileUrl(c) {
    const set = this.options.set, z = c.z + 5, off = Math.pow(2, z + 1), x = c.x + off, y = c.y + off;
    const rg = GTADB_SETS[set].ranges[z];
    if (!rg || x < rg[0][0] || x > rg[1][0] || y < rg[0][1] || y > rg[1][1]) return EMPTY;
    return 'https://map.gtadb.org/tiles/6/' + set + '/' + z + '/' + z + ',' + y + ',' + x + '.jpg';
  }
});
function setStyle(style) {
  S.style = GTADB_SETS[style] ? style : 'day';
  if (baseLayer) baseLayer.remove();
  baseLayer = new GtadbLayer('', {
    set: S.style, pane: 'base', tileSize: 256, minZoom: -6, maxZoom: 3, minNativeZoom: -5, maxNativeZoom: 1, noWrap: true,
    bounds: L.latLngBounds([-16384, -16384], [16384, 16384]),
    attribution: '<a href="https://map.gtadb.org" target="_blank" rel="noopener">GTA VI Map Tiles &amp; Landmarks Data (CC BY 4.0) — map.gtadb.org</a> · <a href="https://github.com/fbritoferreira/gta6" target="_blank" rel="noopener">Open GTA 6 Map (CC BY 4.0)</a>'
  }).addTo(map);
  $('#map').style.background = GTADB_SETS[S.style].sea;
}

async function initGtadb() {
  DATA = await fetch('data/gta6.json?v=13').then(r => r.json());
  const [bx0, by0, bx1, by1] = DATA.bounds;
  X0 = bx0; Y0 = by0; W = bx1 - bx0; H = by1 - by0;
  setStyle(S.style);
  computeGrid();
  WATER = await loadWater();
  if (!S.grid.waterApplied) { applyWater(); S.grid.waterApplied = true; save(); }
  // cadrage d'abord, limites ensuite : l'inverse lance un glissement animé qui décale la carte après coup
  map.fitBounds(L.latLngBounds([by0, bx0], [by1, bx1]), { animate: false });
  map.setMaxBounds(L.latLngBounds([by0, bx0], [by1, bx1]).pad(.15));
  $('#mapName').textContent = 'GTA 6 · ' + fmtDist(W) + ' × ' + fmtDist(H) + ' · échelle 1/1 (mètres du jeu)';
  buildLieux();
  collectInit();
  checklistInit();
  gridLayer.redraw(); refreshAll();
}
function loadWater() {
  return new Promise(res => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data, m = new Uint8Array(c.width * c.height);
      for (let i = 0; i < m.length; i++) m[i] = d[i * 4] > 127 ? 1 : 0;
      res({ m, w: c.width, h: c.height, ...DATA.eau });
    };
    img.onerror = () => res(null);
    img.src = 'data/eau.png';
  });
}
// une case est « eau » si au moins 90 % de sa surface est de l'eau sur la carte
function applyWater() {
  if (!WATER) return 0;
  const cp = S.grid.cellPx, { m, w, h, x0, y1, mpp } = WATER; let n = 0;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const gx0 = X0 + c * cp, gy0 = Y0 + r * cp;
    const px0 = Math.max(0, Math.floor((gx0 - x0) / mpp)), px1 = Math.min(w - 1, Math.ceil((gx0 + cp - x0) / mpp) - 1);
    const py0 = Math.max(0, Math.floor((y1 - gy0 - cp) / mpp)), py1 = Math.min(h - 1, Math.ceil((y1 - gy0) / mpp) - 1);
    let wet = 0, tot = 0;
    for (let py = py0; py <= py1; py++) for (let px = px0; px <= px1; px++) { tot++; wet += m[py * w + px]; }
    if (!tot || wet / tot >= .9) { const k = ck(c, r); excluded.add(k); done.delete(k); n++; }
  }
  return n;
}

async function initImage() {
  let img = null;
  try { img = await idbGet('map'); } catch (e) {}
  if (!img) img = await makeTestMap();
  setImage(img, true);
}
function setImage(img, fit) {
  if (imgURL) URL.revokeObjectURL(imgURL);
  imgURL = URL.createObjectURL(img.blob);
  X0 = 0; Y0 = 0; W = img.w; H = img.h;
  const b = L.latLngBounds([0, 0], [H, W]);
  if (baseLayer) baseLayer.remove();
  baseLayer = L.imageOverlay(imgURL, b, { pane: 'base', interactive: false }).addTo(map);
  map.setMaxBounds(b.pad(.3));
  computeGrid(); cacheClear();
  if (fit) map.fitBounds(b);
  gridLayer.redraw();
  $('#mapName').textContent = img.name + ' · ' + W + ' × ' + H + ' px';
  refreshAll();
}

/* ---------- grille (canvas en tuiles, redessinée en place) ---------- */
const GridLayer = L.GridLayer.extend({
  createTile(coords) {
    const t = document.createElement('canvas'), sz = this.getTileSize();
    t.width = sz.x; t.height = sz.y; drawTile(t, coords); return t;
  }
});
const gridLayer = new GridLayer({ pane: 'grid', minZoom: -6, maxZoom: 4, tileSize: 256, noWrap: true, updateWhenZooming: false });
gridLayer.addTo(map);

function drawTile(canvas, coords) {
  const g = canvas.getContext('2d'), size = canvas.width;
  g.clearRect(0, 0, size, size);
  if (!cols) return;
  const sc = Math.pow(2, coords.z), ox = coords.x * size, oy = coords.y * size;
  const left = ox / sc, top = -oy / sc, right = (ox + size) / sc, bottom = -(oy + size) / sc;
  const cp = S.grid.cellPx, cs = cp * sc;
  const c0 = Math.max(0, Math.floor((left - X0) / cp)), c1 = Math.min(cols - 1, Math.floor((right - X0) / cp));
  const r0 = Math.max(0, Math.floor((bottom - Y0) / cp)), r1 = Math.min(rows - 1, Math.floor((top - Y0) / cp));
  if (c0 > c1 || r0 > r1) return;
  const X = c => (X0 + c * cp - left) * sc, Y = r => (top - Y0 - r * cp) * sc;
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    const k = ck(c, r), isD = done.has(k), isX = excluded.has(k);
    if (!isD && !isX) continue;
    if (isX && GTADB) continue; // l'eau reste visible, simplement non quadrillée
    g.fillStyle = isX ? 'rgba(8,10,14,.55)' : 'rgba(48,200,120,.45)';
    g.fillRect(X(c), Y(r + 1), cs + .5, cs + .5);
  }
  if (S.showGrid && cs >= 7) {
    g.strokeStyle = 'rgba(255,255,255,' + Math.min(.3, cs / 100) + ')'; g.lineWidth = 1; g.beginPath();
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      if (excluded.has(ck(c, r))) continue;
      g.rect(Math.round(X(c)) + .5, Math.round(Y(r + 1)) + .5, Math.round(cs), Math.round(cs));
    }
    g.stroke();
  }
}
let redrawPending = false;
function redrawGrid() {
  if (redrawPending) return; redrawPending = true;
  requestAnimationFrame(() => {
    redrawPending = false;
    for (const k in gridLayer._tiles) { const t = gridLayer._tiles[k]; drawTile(t.el, t.coords); }
  });
}

/* ---------- modes ---------- */
const TOOL_LABEL = { paint: 'Peindre', exclude: 'Exclure', rect: 'Rectangle', draw: 'Polygone', measure: 'Mesurer' };
let mode = 'nav', spaceDown = false, hintTimer;
const pointers = new Set();
const el = map.getContainer();
function setMode(m) {
  if (mode === 'draw' && m !== 'draw') cancelDraw();
  if (mode === 'measure' && m !== 'measure') clearMeasure();
  mode = m; document.body.dataset.mode = m;
  document.querySelectorAll('#toolbar [data-mode]').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === m));
  $('#toolName').textContent = TOOL_LABEL[m] || ''; toolsMenu(false);
  (m === 'paint' || m === 'exclude' || m === 'rect') ? map.dragging.disable() : map.dragging.enable();
  el.classList.toggle('crosshair', m !== 'nav');
  const h = $('#hint'); h.textContent = HINTS[m]; h.classList.remove('fade');
  clearTimeout(hintTimer); hintTimer = setTimeout(() => h.classList.add('fade'), TOUCH ? 4000 : 9000);
  map.closePopup();
  renderPanel();
  collectModeChanged(m);
}
document.querySelectorAll('#toolbar [data-mode]').forEach(b => b.onclick = () => { closeSheet(); setMode(b.dataset.mode); });
function toolsMenu(open) { $('#toolbar').hidden = !open; $('#toolsBtn').setAttribute('aria-expanded', open); }
$('#toolsBtn').onclick = () => toolsMenu($('#toolbar').hidden);
$('#toolEnd').onclick = () => setMode('nav');
document.querySelectorAll('[data-layer]').forEach(b => b.onclick = () => {
  const l = b.dataset.layer;
  if (l === 'lieux') { FIND.focus = null; setTab('carte'); setMode('nav'); }
  else if (l === 'cartes') { setTab('carte'); showCards(); }
  else { if (isCards()) FIND.kinds = null; openFind(FIND.kinds); if (isMobile()) openSheet(); }
});

/* ---------- peinture ---------- */
let stroke = null, last = null, strokePointer = null;
function applyCell(c, r) {
  if (c < 0 || r < 0 || c >= cols || r >= rows) return;
  const k = ck(c, r);
  if (stroke === 'paint') { if (!excluded.has(k)) done.add(k); }
  else if (stroke === 'unpaint') done.delete(k);
  else if (stroke === 'exclude') { excluded.add(k); done.delete(k); }
  else if (stroke === 'unexclude') excluded.delete(k);
}
function applyBrush(c, r) {
  const b = +$('#brush').value;
  for (let dc = -b; dc <= b; dc++) for (let dr = -b; dr <= b; dr++)
    if (dc * dc + dr * dr <= b * b + b) applyCell(c + dc, r + dr);
}
const inControl = e => e.target.closest && e.target.closest('.leaflet-control, #toolbar, #hint, .leaflet-popup');

el.addEventListener('pointerdown', e => {
  if (e.isPrimary) pointers.clear();
  pointers.add(e.pointerId);
  if (pointers.size > 1) {
    if (stroke) { stroke = null; save(); refreshAll(); }
    if (rectDrag) { rectDrag = null; if (rectLayer) { rectLayer.remove(); rectLayer = null; } }
    if (strokePointer != null && el.hasPointerCapture(strokePointer)) el.releasePointerCapture(strokePointer);
    return;
  }
  if (spaceDown || e.button !== 0 || inControl(e)) return;
  if (mode === 'rect') { startRect(e); return; }
  if (mode !== 'paint' && mode !== 'exclude') return;
  const cell = cellAt(map.mouseEventToLatLng(e)); if (!cell) return;
  const k = ck(...cell);
  stroke = mode === 'paint' ? (done.has(k) ? 'unpaint' : 'paint') : (excluded.has(k) ? 'unexclude' : 'exclude');
  last = cell; strokePointer = e.pointerId;
  el.setPointerCapture(e.pointerId);
  applyBrush(...cell); redrawGrid();
  e.preventDefault(); e.stopPropagation();
}, true);

el.addEventListener('pointermove', e => {
  const ll = map.mouseEventToLatLng(e);
  $('#coords').textContent = GTADB
    ? 'x ' + Math.round(ll.lng) + ' · y ' + Math.round(ll.lat) + ' m'
    : 'x ' + Math.round(ll.lng) + ' · y ' + Math.round(H - ll.lat) + (S.mPerPx ? '  (' + fmtDist(ll.lng) + ', ' + fmtDist(H - ll.lat) + ')' : '');
  if (rectDrag) { moveRect(ll); return; }
  if (!stroke || e.pointerId !== strokePointer) return;
  const cp = S.grid.cellPx, c = Math.floor((ll.lng - X0) / cp), r = Math.floor((ll.lat - Y0) / cp);
  const steps = Math.max(Math.abs(c - last[0]), Math.abs(r - last[1]));
  for (let i = 1; i <= steps; i++) applyBrush(Math.round(last[0] + (c - last[0]) * i / steps), Math.round(last[1] + (r - last[1]) * i / steps));
  last = [c, r]; redrawGrid();
});
el.addEventListener('pointerup', e => {
  pointers.delete(e.pointerId);
  if (rectDrag) { endRect(map.mouseEventToLatLng(e)); return; }
  if (!stroke) return;
  stroke = null; save(); refreshAll();
});
el.addEventListener('pointercancel', e => { pointers.delete(e.pointerId); stroke = null; rectDrag = null; if (rectLayer) { rectLayer.remove(); rectLayer = null; } });

/* ---------- géométrie ---------- */
function pip(x, y, pts) { // point dans polygone, pts = [[lat,lng],…]
  let ins = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const yi = pts[i][0], xi = pts[i][1], yj = pts[j][0], xj = pts[j][1];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}
const cache = new Map();
function cacheClear(id) { id == null ? cache.clear() : cache.delete(id); }
function geom(z) {
  let g = cache.get(z.id); if (g) return g;
  const p = z.pts; let a = 0, cx = 0, cy = 0, minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const f = p[j][1] * p[i][0] - p[i][1] * p[j][0];
    a += f; cx += (p[j][1] + p[i][1]) * f; cy += (p[j][0] + p[i][0]) * f;
    minX = Math.min(minX, p[i][1]); maxX = Math.max(maxX, p[i][1]); minY = Math.min(minY, p[i][0]); maxY = Math.max(maxY, p[i][0]);
  }
  a /= 2;
  g = { area: Math.abs(a), cen: a ? [cy / (6 * a), cx / (6 * a)] : p[0], bbox: [minX, minY, maxX, maxY], cells: null, lieux: null };
  cache.set(z.id, g); return g;
}
const inBox = (g, x, y) => x >= g.bbox[0] && x <= g.bbox[2] && y >= g.bbox[1] && y <= g.bbox[3];
function zoneCells(z) {
  const g = geom(z); if (g.cells) return g.cells;
  const cp = S.grid.cellPx, [minX, minY, maxX, maxY] = g.bbox, out = [];
  for (let c = Math.max(0, Math.floor((minX - X0) / cp)); c <= Math.min(cols - 1, Math.floor((maxX - X0) / cp)); c++)
    for (let r = Math.max(0, Math.floor((minY - Y0) / cp)); r <= Math.min(rows - 1, Math.floor((maxY - Y0) / cp)); r++)
      if (pip(X0 + (c + .5) * cp, Y0 + (r + .5) * cp, z.pts)) out.push(ck(c, r));
  return (g.cells = out);
}
function zoneLieux(z) {
  const g = geom(z); if (g.lieux) return g.lieux;
  return (g.lieux = LIEUX.filter(l => inBox(g, l.x, l.y) && pip(l.x, l.y, z.pts)));
}
function contains(outer, inner) { const c = geom(inner).cen; return inBox(geom(outer), c[1], c[0]) && pip(c[1], c[0], outer.pts); }

/* ---------- lieux gtadb ---------- */
let LIEUX = [];
const lieuMarkers = new Map();
let lieuxGroup = L.layerGroup();
const lieuRadius = () => Math.max(1.5, Math.min(7, 2 + (map.getZoom() + 4) * 1.3));
map.on('zoomend', () => { for (const [id, m] of lieuMarkers) m.setRadius(lieuxDone.has(id) ? lieuRadius() * .8 : lieuRadius()); });
const lieuVisible = l => !l.t.some(t => S.hiddenTypes.includes(t));
function buildLieux() {
  if (!DATA) return;
  LIEUX = DATA.lieux.map(([id, n, x, y, t]) => ({ id, n: n || 'Lieu sans nom', x, y, t }));
  renderLieux(); renderTypeFilters();
}
function lieuStyle(l) {
  const d = lieuxDone.has(l.id), r = lieuRadius();
  return { radius: d ? r * .8 : r, color: d ? '#0b3d22' : '#fff', weight: 1.2, fillColor: d ? '#30a46c' : '#ff4fa3', fillOpacity: d ? .75 : .95 };
}
function renderLieux() {
  lieuxGroup.clearLayers(); lieuMarkers.clear();
  if (!S.showLieux) { lieuxGroup.remove(); return; }
  for (const l of LIEUX) {
    if (!lieuVisible(l)) continue;
    const m = L.circleMarker([l.y, l.x], { renderer: lieuxRenderer, ...lieuStyle(l) });
    m.on('click', e => { if (mode !== 'nav') return; L.DomEvent.stop(e); openLieu(l, true); });
    m.bindTooltip(esc(l.n.split(',')[0]), { direction: 'top', offset: [0, -4] });
    lieuMarkers.set(l.id, m); lieuxGroup.addLayer(m);
  }
  if (mode !== 'search') lieuxGroup.addTo(map);
}
function openLieu(l, quick) {
  if (quick && !lieuxDone.has(l.id)) setLieu(l, true); else quick = false;
  const d = document.createElement('div'), isD = lieuxDone.has(l.id);
  const parts = l.n.split(',').map(s => s.trim());
  d.innerHTML = '<img class="lieu-photo" loading="lazy" alt="" src="https://raw.githubusercontent.com/rolux/gtadb.org/main/map/photos/6/' + encodeURIComponent(l.id.split('.')[0]) + ',ig.jpg">' +
    '<b>' + esc(parts[0]) + '</b><div class="small muted">' + esc(parts.slice(1).join(', ')) + '</div>' +
    '<div class="small muted">' + l.t.map(t => LIEU_TYPES[t] || t).join(' · ') + ' · ' + l.id + ' · x ' + Math.round(l.x) + ', y ' + Math.round(l.y) + '</div>' +
    (quick ? '<div class="done-msg">Marqué fait</div>' : '') +
    '<div class="status-btns"><button data-v="todo" class="' + (isD ? '' : 'on') + '">' + (quick ? 'Annuler' : 'À faire') + '</button><button data-v="done" class="' + (isD ? 'on' : '') + '">Fait</button></div>';
  d.querySelector('img').onerror = e => e.target.remove();
  d.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { setLieu(l, b.dataset.v === 'done'); map.closePopup(); });
  L.popup({ autoPan: true, maxWidth: 260 }).setLatLng([l.y, l.x]).setContent(d).openOn(map);
}
function setLieu(l, d) {
  d ? lieuxDone.add(l.id) : lieuxDone.delete(l.id);
  const m = lieuMarkers.get(l.id); if (m) m.setStyle(lieuStyle(l));
  save(); restyle(); renderTree(); renderProgress(); renderPanel();
}
function renderTypeFilters() {
  const box = $('#typeFilters'); if (!box) return;
  const count = {}; LIEUX.forEach(l => l.t.forEach(t => count[t] = (count[t] || 0) + 1));
  box.innerHTML = Object.keys(count).sort((a, b) => count[b] - count[a]).map(t =>
    '<label class="small"><input type="checkbox" data-type="' + t + '"' + (S.hiddenTypes.includes(t) ? '' : ' checked') + '> ' + (LIEU_TYPES[t] || t) + ' <span class="muted">' + count[t] + '</span></label>').join('');
  box.querySelectorAll('[data-type]').forEach(i => i.onchange = () => {
    const t = i.dataset.type; S.hiddenTypes = S.hiddenTypes.filter(x => x !== t); if (!i.checked) S.hiddenTypes.push(t);
    save(); renderLieux(); refreshAll();
  });
}
// nom proposé d'après les lieux gtadb (« Nom, Quartier, Ville »)
function suggestName(type, pts) {
  if (!LIEUX.length) return null;
  const tmp = { id: -1, pts }; cache.delete(-1);
  const g = geom(tmp), inside = zoneLieux(tmp); cache.delete(-1);
  const near = inside.length ? inside : LIEUX.filter(l => Math.hypot(l.x - g.cen[1], l.y - g.cen[0]) < 80);
  if (!near.length) return null;
  const idx = { batiment: 0, quartier: 1, ville: 2 }[type], tally = {};
  near.forEach(l => { const p = l.n.split(',').map(s => s.trim()); const v = p[Math.min(idx, p.length - 1)]; if (v) tally[v] = (tally[v] || 0) + 1; });
  if (type === 'batiment' && inside.length !== 1) {
    if (!inside.length) { const l = near.sort((a, b) => Math.hypot(a.x - g.cen[1], a.y - g.cen[0]) - Math.hypot(b.x - g.cen[1], b.y - g.cen[0]))[0]; return l.n.split(',')[0].trim(); }
  }
  return Object.entries(tally).sort((a, b) => b[1] - a[1])[0][0];
}

/* ---------- zones ---------- */
const layers = new Map();
let selected = null;
const zoneById = id => S.zones.find(z => z.id === id);

function buildTree() {
  const parent = new Map(), kids = new Map();
  for (const z of S.zones) {
    let best = null;
    for (const o of S.zones) if (RANK[o.type] > RANK[z.type] && contains(o, z) && (!best || geom(o).area < geom(best).area)) best = o;
    parent.set(z.id, best ? best.id : null);
  }
  for (const z of S.zones) { const p = parent.get(z.id); if (!kids.has(p)) kids.set(p, []); kids.get(p).push(z); }
  for (const arr of kids.values()) arr.sort((a, b) => RANK[b.type] - RANK[a.type] || a.name.localeCompare(b.name, 'fr', { numeric: true }));
  return { parent, kids };
}
function stats(z) {
  if (z.type === 'batiment') return null;
  const cells = zoneCells(z).filter(k => !excluded.has(k));
  const cd = cells.reduce((n, k) => n + (done.has(k) ? 1 : 0), 0);
  const bats = S.zones.filter(b => b.type === 'batiment' && contains(z, b));
  const bd = bats.filter(b => b.status === 'done').length;
  const li = zoneLieux(z).filter(lieuVisible), ld = li.filter(l => lieuxDone.has(l.id)).length;
  return { cells: cells.length, cd, bats: bats.length, bd, lieux: li.length, ld, pct: pct(cd + bd + ld, cells.length + bats.length + li.length) };
}

function styleOf(z) {
  const sel = z.id === selected;
  if (z.type === 'batiment') return { color: sel ? '#fff' : STATUS_COLOR[z.status], weight: sel ? 3 : 1.5, fillColor: STATUS_COLOR[z.status], fillOpacity: z.status === 'done' ? .55 : .3 };
  return { color: sel ? '#fff' : TYPE_COLOR[z.type], weight: (z.type === 'ville' ? 3 : 2) + (sel ? 1.5 : 0), dashArray: z.type === 'quartier' ? '8 5' : null, fillColor: TYPE_COLOR[z.type], fillOpacity: .05 };
}
function tipOf(z) { const s = stats(z); return '<b>' + esc(z.name) + '</b> · ' + (s ? s.pct + ' %' : STATUS_LABEL[z.status]); }
function renderZones() {
  layers.forEach(l => l.remove()); layers.clear();
  const hide = $('#hideDone').checked;
  [...S.zones].sort((a, b) => RANK[b.type] - RANK[a.type]).forEach(z => {
    if (hide && z.type === 'batiment' && z.status === 'done') return;
    const l = L.polygon(z.pts, styleOf(z)).addTo(map);
    l.bindTooltip(tipOf(z), { sticky: true, direction: 'top' });
    l.on('click', e => { if (mode !== 'nav') return; L.DomEvent.stop(e); select(z.id); openPopup(z, e.latlng); });
    layers.set(z.id, l);
  });
}
function restyle() { for (const z of S.zones) { const l = layers.get(z.id); if (l) { l.setStyle(styleOf(z)); l.setTooltipContent(tipOf(z)); } } }
const statusBtns = z => '<div class="status-btns">' + ['todo', 'wip', 'done'].map(v => '<button data-v="' + v + '" class="' + (z.status === v ? 'on' : '') + '">' + STATUS_LABEL[v] + '</button>').join('') + '</div>';
const statLines = s => '<div class="stat"><span>Exploration</span><span>' + fr(s.cd) + ' / ' + fr(s.cells) + ' cases</span></div>' +
  '<div class="stat"><span>Bâtiments</span><span>' + s.bd + ' / ' + s.bats + '</span></div>' +
  (LIEUX.length ? '<div class="stat"><span>Lieux</span><span>' + s.ld + ' / ' + s.lieux + '</span></div>' : '');

function openPopup(z, ll) {
  let quick = false;
  if (z.type === 'batiment' && z.status !== 'done') { z.status = 'done'; touch(z); save(); refreshAll(); quick = true; }
  const d = document.createElement('div'), s = stats(z);
  d.innerHTML = '<b>' + esc(z.name) + '</b><div class="small muted">' + TYPE_LABEL[z.type] + ' · ' + fmtArea(geom(z).area) + '</div>' +
    (s ? '<div class="small" style="margin-top:6px">' + statLines(s) + '<b>' + s.pct + ' %</b></div>' : (quick ? '<div class="done-msg">Marqué fait</div>' : '') + statusBtns(z)) +
    '<div class="row" style="margin-top:6px;flex-wrap:nowrap"><button class="edit-btn" style="flex:1">Modifier…</button></div>';
  d.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { setStatus(z, b.dataset.v); map.closePopup(); });
  d.querySelector('.edit-btn').onclick = () => { map.closePopup(); select(z.id); openSheet(); };
  L.popup({ autoPan: false }).setLatLng(ll).setContent(d).openOn(map);
}
function setStatus(z, v) { z.status = v; touch(z); save(); refreshAll(); }

function select(id, fly) {
  if (id != null) setTab('carte');
  selected = id; restyle(); renderTree(); renderPanel();
  const z = zoneById(id);
  if (z && fly) map.flyToBounds(L.latLngBounds(z.pts), { maxZoom: 1, duration: .5 });
}
function addZone(pts) {
  const type = $('#zoneType').value;
  const n = S.zones.filter(z => z.type === type).length + 1;
  const name = suggestName(type, pts.map(p => [p.lat, p.lng])) || TYPE_LABEL[type] + ' ' + n;
  const z = { id: newId(), u: Date.now(), name, type, status: 'todo', note: '', pts: pts.map(p => [Math.round(p.lat * 10) / 10, Math.round(p.lng * 10) / 10]) };
  S.zones.push(z); save(); refreshAll(); select(z.id);
  if (isMobile()) openSheet();
  setTimeout(() => { const i = $('#zName'); if (i) { i.focus(); i.select(); } }, 30);
}
function deleteZone(z) {
  if (!confirm('Supprimer « ' + z.name + ' » ?')) return;
  S.zones = S.zones.filter(o => o.id !== z.id); cacheClear(z.id);
  (S.deletedZones = S.deletedZones || []).push(z.id);
  if (selected === z.id) selected = null;
  save(); refreshAll();
}

/* rectangle */
let rectDrag = null, rectLayer = null;
function startRect(e) { rectDrag = map.mouseEventToLatLng(e); el.setPointerCapture(e.pointerId); e.preventDefault(); e.stopPropagation(); }
function moveRect(ll) {
  const b = L.latLngBounds(rectDrag, ll);
  if (!rectLayer) rectLayer = L.rectangle(b, { color: '#ff4fa3', weight: 2, fillOpacity: .15, interactive: false }).addTo(map);
  else rectLayer.setBounds(b);
}
function endRect(ll) {
  const a = rectDrag; rectDrag = null;
  if (rectLayer) { rectLayer.remove(); rectLayer = null; }
  const pa = map.latLngToContainerPoint(a), pb = map.latLngToContainerPoint(ll);
  if (Math.abs(pa.x - pb.x) < 4 || Math.abs(pa.y - pb.y) < 4) return;
  addZone([L.latLng(a.lat, a.lng), L.latLng(a.lat, ll.lng), L.latLng(ll.lat, ll.lng), L.latLng(ll.lat, a.lng)]);
}

/* polygone */
let drawPts = [], drawLine = null, drawGuide = null;
function cancelDraw() { drawPts = []; if (drawLine) drawLine.remove(); if (drawGuide) drawGuide.remove(); drawLine = drawGuide = null; }
function finishDraw() {
  const pts = drawPts.filter((p, i) => i === 0 || map.latLngToContainerPoint(p).distanceTo(map.latLngToContainerPoint(drawPts[i - 1])) > 3);
  cancelDraw();
  if (pts.length < 3) { toast('Il faut au moins 3 points.'); return; }
  addZone(pts);
}
function drawClick(ll) {
  if (drawPts.length >= 3 && map.latLngToContainerPoint(ll).distanceTo(map.latLngToContainerPoint(drawPts[0])) < 10) { finishDraw(); return; }
  drawPts.push(ll);
  if (!drawLine) drawLine = L.polyline(drawPts, { color: '#ff4fa3', weight: 2, interactive: false }).addTo(map);
  else drawLine.setLatLngs(drawPts);
}
map.on('mousemove', e => {
  if (mode !== 'draw' || !drawPts.length) return;
  const g = [drawPts[drawPts.length - 1], e.latlng, drawPts[0]];
  if (!drawGuide) drawGuide = L.polyline(g, { color: '#ff4fa3', weight: 1, dashArray: '4 4', interactive: false }).addTo(map);
  else drawGuide.setLatLngs(g);
});
map.on('dblclick', () => { if (mode === 'draw') finishDraw(); });

/* mesure / étalonnage */
let mPts = [], mLayer = null, mDist = 0;
function clearMeasure() { mPts = []; if (mLayer) mLayer.remove(); mLayer = null; mDist = 0; }
function measureClick(ll) {
  if (mPts.length === 2) clearMeasure();
  mPts.push(ll);
  if (mPts.length === 2) {
    mDist = Math.hypot(mPts[0].lat - mPts[1].lat, mPts[0].lng - mPts[1].lng);
    mLayer = L.polyline(mPts, { color: '#ff4fa3', weight: 3, interactive: false }).addTo(map)
      .bindTooltip(fmtDist(mDist), { permanent: true, className: 'measure-label', direction: 'center' }).openTooltip();
  } else {
    mLayer = L.circleMarker(ll, { radius: 4, color: '#ff4fa3', interactive: false }).addTo(map);
  }
  renderPanel();
}

map.on('click', e => {
  if (!$('#toolbar').hidden) { toolsMenu(false); return; }
  if (sheetOpen()) { closeSheet(); return; }
  if (mode === 'draw') drawClick(e.latlng);
  else if (mode === 'measure') measureClick(e.latlng);
  else if (mode === 'search') { const i = findNear(e.containerPoint); if (i) openZone(i, findPos(i)); }
  else if (mode === 'nav') { // le canvas des lieux recouvre les zones tracées : on retrouve la plus petite sous le doigt
    const z = S.zones.filter(z => layers.has(z.id) && inBox(geom(z), e.latlng.lng, e.latlng.lat) && pip(e.latlng.lng, e.latlng.lat, z.pts))
      .sort((a, b) => RANK[a.type] - RANK[b.type])[0];
    if (z) { select(z.id); openPopup(z, e.latlng); } else if (selected != null) select(null);
  }
});

/* ---------- panneau latéral ---------- */
function renderProgress() {
  let total = 0; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (!excluded.has(ck(c, r))) total++;
  const cd = done.size;
  const bats = S.zones.filter(z => z.type === 'batiment'), bd = bats.filter(z => z.status === 'done').length;
  const li = LIEUX.filter(lieuVisible), ld = li.filter(l => lieuxDone.has(l.id)).length;
  
  const ck1 = checklistStats(), ct = SLOTS.length ? cardsTotals() : null;
  $('#progress').innerHTML =
    '<div class="row start"><span class="big">' + String(ck1.pct).replace('.', ',') + ' %</span><span class="muted">des objectifs du jeu</span></div>' +
    '<div class="bar"><i style="width:' + ck1.pct + '%"></i></div>' +
    (ct ? '<div class="stat"><span>Cartes à collectionner</span><span>' + ct.found + ' / ' + ct.total + '</span></div>' : '') +
    '<div class="stat"><span>Exploration</span><span>' + fr(cd) + ' / ' + fr(total) + ' cases · ' + pct(cd, total) + ' %</span></div>' +
    '<div class="stat"><span>Bâtiments tracés</span><span>' + bd + ' / ' + bats.length + '</span></div>' +
    (LIEUX.length ? '<div class="stat"><span>Lieux gtadb</span><span>' + fr(ld) + ' / ' + fr(li.length) + ' · ' + pct(ld, li.length) + ' %</span></div>' : '');
  renderChecklist();
}

function renderPanel() {
  const p = $('#panel');
  if (renderSearchPanel(p)) return;
  if (mode === 'measure') {
    p.innerHTML = '<h2>Mesure</h2>' + (mDist
      ? '<p>Distance : <b>' + fmtDist(mDist) + '</b>' + (GTADB ? '' : ' (' + Math.round(mDist) + ' px)') + '</p>' +
        (GTADB ? '' : '<div class="field"><label>Distance réelle dans le jeu (mètres) pour étalonner l\'échelle</label><div class="row"><input type="number" id="calM" min="0" step="any" placeholder="ex. 850"><button id="calOk">Étalonner</button></div></div>')
      : '<p class="small muted">Clique deux points sur la carte.</p>');
    const ok = $('#calOk');
    if (ok) ok.onclick = () => {
      const m = +$('#calM').value; if (!(m > 0)) { toast('Entre une distance en mètres.'); return; }
      S.mPerPx = m / mDist; save(); toast('Échelle : 1 px = ' + S.mPerPx.toFixed(3) + ' m'); clearMeasure(); refreshAll();
    };
    return;
  }
  const z = zoneById(selected);
  if (!z) { p.innerHTML = '<h2>Lieux</h2><p class="small muted">' + (S.zones.length ? 'Clique une zone pour la modifier.' : 'Touche un lieu (point rose) pour le valider. Pour voir où chercher tes cartes, choisis « Cartes à trouver » en haut de la carte.') + '</p>'; return; }
  const s = stats(z);
  p.innerHTML =
    '<div class="row"><h2>' + esc(z.name) + '</h2><span class="tag">' + TYPE_LABEL[z.type] + '</span></div>' +
    '<div class="field"><label>Nom</label><input type="text" id="zName" value="' + esc(z.name) + '"></div>' +
    '<div class="field"><label>Type</label><select class="f" id="zType">' + Object.keys(TYPE_LABEL).map(t => '<option value="' + t + '"' + (t === z.type ? ' selected' : '') + '>' + TYPE_LABEL[t] + '</option>').join('') + '</select></div>' +
    (s ? statLines(s) + '<div class="bar"><i style="width:' + s.pct + '%"></i></div>' : statusBtns(z)) +
    '<div class="stat small muted"><span>Surface</span><span>' + fmtArea(geom(z).area) + '</span></div>' +
    '<div class="field"><label>Note</label><textarea id="zNote" placeholder="Ce qu\'il reste à faire, objets trouvés…">' + esc(z.note || '') + '</textarea></div>' +
    '<div class="row"><button id="zFly">Centrer</button>' + (s ? '<button id="zFill">Tout marquer fait</button>' : '') + '<button id="zDel" class="danger" style="margin:0">Supprimer</button></div>';
  $('#zName').oninput = e => { z.name = e.target.value || 'Sans nom'; touch(z); save(); restyle(); renderTree(); };
  $('#zType').onchange = e => { z.type = e.target.value; touch(z); save(); refreshAll(); };
  $('#zNote').oninput = e => { z.note = e.target.value; touch(z); save(); };
  p.querySelectorAll('[data-v]').forEach(b => b.onclick = () => setStatus(z, b.dataset.v));
  $('#zFly').onclick = () => select(z.id, true);
  $('#zDel').onclick = () => deleteZone(z);
  const f = $('#zFill');
  if (f) f.onclick = () => {
    if (!confirm('Marquer toutes les cases, bâtiments et lieux de « ' + z.name + ' » comme faits ?')) return;
    zoneCells(z).forEach(k => { if (!excluded.has(k)) done.add(k); });
    S.zones.filter(b => b.type === 'batiment' && contains(z, b)).forEach(b => { b.status = 'done'; touch(b); });
    zoneLieux(z).forEach(l => lieuxDone.add(l.id));
    save(); redrawGrid(); renderLieux(); refreshAll();
  };
}

function renderTree() {
  const { kids } = buildTree(), q = $('#filter').value.trim().toLowerCase(), hide = $('#hideDone').checked;
  const match = z => !q || z.name.toLowerCase().includes(q);
  const visible = z => z.type === 'batiment' ? match(z) && !(hide && z.status === 'done') : match(z) || (kids.get(z.id) || []).some(visible);
  const node = z => {
    const s = stats(z), ch = (kids.get(z.id) || []).filter(visible);
    return '<div class="node' + (z.id === selected ? ' sel' : '') + '" data-id="' + z.id + '">' +
      (z.type === 'batiment' ? '<input type="checkbox" data-chk="' + z.id + '"' + (z.status === 'done' ? ' checked' : '') + '>' : '<span class="dot" style="background:' + TYPE_COLOR[z.type] + '"></span>') +
      '<span class="nm">' + esc(z.name) + '</span><span class="pc">' + (s ? s.pct + ' %' : (z.status === 'wip' ? 'en cours' : '')) + '</span></div>' +
      (ch.length ? '<div class="kids">' + ch.map(node).join('') + '</div>' : '');
  };
  const roots = (kids.get(null) || []).filter(visible);
  let html = roots.length ? roots.map(node).join('') : (q ? '' : '<p class="small muted">Aucune zone tracée pour l\'instant.</p>');
  if (q.length >= 2 && LIEUX.length) {
    const hits = LIEUX.filter(l => lieuVisible(l) && l.n.toLowerCase().includes(q) && !(hide && lieuxDone.has(l.id)));
    html += '<h3 style="margin-top:10px">Lieux (' + hits.length + ')</h3>' + hits.slice(0, 40).map(l =>
      '<div class="node" data-lieu="' + l.id + '"><input type="checkbox" data-lchk="' + l.id + '"' + (lieuxDone.has(l.id) ? ' checked' : '') + '><span class="nm" title="' + esc(l.n) + '">' + esc(l.n) + '</span></div>').join('') +
      (hits.length > 40 ? '<p class="small muted">… affine la recherche pour voir la suite.</p>' : '');
  }
  if (!html) html = '<p class="small muted">Aucun résultat.</p>';
  $('#tree').innerHTML = html;
}
$('#tree').addEventListener('click', e => {
  const chk = e.target.closest('[data-chk]');
  if (chk) { setStatus(zoneById(+chk.dataset.chk), chk.checked ? 'done' : 'todo'); return; }
  const lchk = e.target.closest('[data-lchk]');
  if (lchk) { setLieu(LIEUX.find(l => l.id === lchk.dataset.lchk), lchk.checked); return; }
  const ln = e.target.closest('[data-lieu]');
  if (ln && isMobile()) closeSheet();
  if (ln) { const l = LIEUX.find(x => x.id === ln.dataset.lieu); setMode('nav'); map.flyTo([l.y, l.x], 1, { duration: .5 }); map.once('moveend', () => openLieu(l)); return; }
  const n = e.target.closest('.node'); if (n) { if (isMobile()) closeSheet(); select(+n.dataset.id, true); }
});
$('#filter').oninput = renderTree;
$('#hideDone').onchange = () => { renderZones(); renderTree(); };

function renderSettings() {
  const cp = S.grid.cellPx;
  $('#source').value = SOURCE;
  $('#gtadbSet').hidden = !GTADB; $('#imageSet').hidden = GTADB; $('#calibSet').hidden = GTADB;
  if (GTADB) $('#mapStyle').value = S.style;
  $('#cellUnit').textContent = S.mPerPx ? 'm' : 'px';
  $('#cellSize').value = S.mPerPx ? Math.round(cp * S.mPerPx * 10) / 10 : cp;
  $('#gridInfo').textContent = fr(cols * rows) + ' cases de ' + fmtDist(cp) + ' de côté, dont ' + fr(excluded.size) + ' exclues (eau, hors carte).';
  $('#calibInfo').textContent = S.mPerPx
    ? '1 px = ' + S.mPerPx.toFixed(3) + ' m. Image entière : ' + fmtDist(W) + ' × ' + fmtDist(H) + '.'
    : 'Pas encore étalonnée : utilise l’outil Mesurer entre deux points dont tu connais la distance en jeu.';
  $('#showGrid').checked = S.showGrid !== false;
  $('#showLieux').checked = S.showLieux !== false;
}

function refreshAll() { renderZones(); renderTree(); renderProgress(); renderPanel(); renderSettings(); collectRefresh(); }

/* ---------- réglages ---------- */
$('#source').onchange = e => { localStorage.setItem('carte100:source', e.target.value); location.reload(); };
$('#mapStyle').onchange = e => { setStyle(e.target.value); save(); };
$('#applyCell').onclick = () => {
  const v = +$('#cellSize').value; if (!(v > 0)) return;
  const px = Math.max(2, Math.round(S.mPerPx ? v / S.mPerPx : v));
  if (px === S.grid.cellPx) return;
  if (GTADB && px < 20) { toast('Minimum 20 m par case.'); return; }
  if (done.size && !confirm('Changer la taille des cases efface les cases peintes (' + fr(done.size) + '). Les zones et les lieux sont conservés. Continuer ?')) return;
  S.grid.cellPx = px; done.clear(); excluded.clear(); computeGrid(); cacheClear();
  if (GTADB) applyWater();
  save(); gridLayer.redraw(); refreshAll();
};
$('#autoWater').onclick = () => { const n = applyWater(); save(); redrawGrid(); refreshAll(); toast(fr(n) + ' cases d\'eau exclues.'); };
$('#showGrid').onchange = e => { S.showGrid = e.target.checked; save(); redrawGrid(); };
$('#showLieux').onchange = e => { S.showLieux = e.target.checked; save(); renderLieux(); };

$('#imgFile').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  const bmp = await createImageBitmap(f).catch(() => null);
  if (!bmp) { toast('Image illisible.'); return; }
  const img = { blob: f, w: bmp.width, h: bmp.height, name: f.name };
  await idbSet('map', img); S.image = { w: img.w, h: img.h, name: img.name }; save();
  setImage(img, true); toast('Image chargée : ' + img.w + ' × ' + img.h + ' px');
  e.target.value = '';
};

$('#export').onclick = () => {
  S.grid.done = [...done]; S.grid.excluded = [...excluded]; S.lieuxDone = [...lieuxDone];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(S)], { type: 'application/json' }));
  a.download = 'carte100-' + SOURCE + '-' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$('#import').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const s = JSON.parse(await f.text());
    if (s.version !== 2 || !s.grid || !Array.isArray(s.zones)) throw new Error('format inconnu');
    if ((s.source || 'gtadb') !== SOURCE) throw new Error('ce fichier est pour l\'autre source de carte');
    if (!confirm('Remplacer la progression actuelle par celle du fichier ?')) return;
    s.updatedAt = Date.now(); localStorage.setItem(KEY, JSON.stringify(s));
    if (SY) { SY.dirty = true; saveSync(); }
    location.reload();
  } catch (err) { toast('Import impossible : ' + err.message); }
  e.target.value = '';
};
$('#resetAll').onclick = () => {
  if (!confirm('Effacer toutes les zones, les cases peintes et les lieux validés ? C\'est définitif (pense à exporter avant).')) return;
  localStorage.removeItem(KEY); localStorage.removeItem(SYNC_KEY); location.reload();
};


/* ---------- synchronisation entre appareils (gist GitHub privé) ----------
   Chaque appareil garde sa copie locale ; elle est fusionnée avec le gist :
   cases, lieux validés et zones sont réunis (la modification la plus récente d'une zone gagne,
   une zone supprimée reste supprimée). Une case effacée sur un appareil peut revenir si l'autre
   l'avait encore cochée avant la synchro. */
const SYNC_KEY = 'carte100:sync:' + SOURCE;
const GIST_DESC = 'Carte 100 % GTA 6 · progression (synchronisée par l’app)';
const GIST_FILE = 'carte100-' + SOURCE + '.json';
let SY = null;
try { SY = JSON.parse(localStorage.getItem(SYNC_KEY)); } catch (e) {}
let syncBusy = null, syncTimer = null, syncMsg = '', syncErr = false, lastSyncAt = 0;
const saveSync = () => { if (SY) localStorage.setItem(SYNC_KEY, JSON.stringify(SY)); else localStorage.removeItem(SYNC_KEY); };

function markDirty() {
  if (!SY) return;
  SY.dirty = true; saveSync();
  clearTimeout(syncTimer); syncTimer = setTimeout(syncNow, 3000);
  setSyncState('Modifications en attente d’envoi…');
}
function setSyncState(msg, err) {
  syncMsg = msg; syncErr = !!err;
  const b = $('#syncBadge');
  if (b) { b.textContent = SY ? (err ? 'Synchro en erreur' : SY.dirty ? 'Synchro en attente' : 'Synchronisé') : ''; b.classList.toggle('err', !!err); }
  $('#tabSync').hidden = !(SY && err);
  const st = $('#syncStatus'); if (st) { st.textContent = msg; st.classList.toggle('err', !!err); }
}
async function gh(path, opt = {}) {
  const r = await fetch('https://api.github.com' + path, {
    ...opt, cache: 'no-store',
    headers: { Authorization: 'Bearer ' + SY.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(opt.body ? { 'Content-Type': 'application/json' } : {}) }
  });
  if (r.status === 401) throw new Error('jeton refusé par GitHub (expiré ou mal copié)');
  if (r.status === 403 || r.status === 404) throw new Error('le jeton n’a pas la permission « Gists : lecture et écriture »');
  if (!r.ok) throw new Error('GitHub a répondu ' + r.status);
  return r.json();
}
async function findGist() {
  for (let page = 1; page <= 10; page++) {
    const list = await gh('/gists?per_page=100&page=' + page);
    const g = list.find(x => x.description === GIST_DESC);
    if (g) return g.id;
    if (list.length < 100) break;
  }
  const g = await gh('/gists', { method: 'POST', body: JSON.stringify({ description: GIST_DESC, public: false, files: { [GIST_FILE]: { content: JSON.stringify(snapshot()) } } }) });
  SY.base = S.updatedAt || 0; SY.dirty = false;
  return g.id;
}
async function readRemote() {
  const g = await gh('/gists/' + SY.gistId);
  const f = g.files[GIST_FILE];
  if (!f) return null;
  const txt = f.truncated ? await fetch(f.raw_url, { cache: 'no-store' }).then(r => r.text()) : f.content;
  return JSON.parse(txt);
}
function mergeStates(loc, rem) {
  if (loc.grid.cellPx !== rem.grid.cellPx) return (loc.updatedAt || 0) >= (rem.updatedAt || 0) ? loc : rem;
  const out = JSON.parse(JSON.stringify((loc.updatedAt || 0) >= (rem.updatedAt || 0) ? loc : rem));
  const uni = (a, b) => [...new Set([...(a || []), ...(b || [])])];
  out.grid.done = uni(loc.grid.done, rem.grid.done);
  out.grid.excluded = uni(loc.grid.excluded, rem.grid.excluded);
  out.lieuxDone = uni(loc.lieuxDone, rem.lieuxDone);
  out.deletedZones = uni(loc.deletedZones, rem.deletedZones);
  const del = new Set(out.deletedZones), zs = new Map();
  for (const z of [...(rem.zones || []), ...(loc.zones || [])]) {
    if (del.has(z.id)) continue;
    const o = zs.get(z.id);
    if (!o || (z.u || 0) > (o.u || 0)) zs.set(z.id, z);
  }
  out.zones = [...zs.values()];
  const ex = new Set(out.grid.excluded); out.grid.done = out.grid.done.filter(k => !ex.has(k));
  out.found = { ...(rem.found || {}) }; // valeur > 0 = trouvé, < 0 = remis ; la date la plus récente gagne
  for (const [k, v] of Object.entries(loc.found || {})) if (Math.abs(v) >= Math.abs(out.found[k] || 0)) out.found[k] = v;
  delete out.hints; delete out.searched; delete out.extras; delete out.countedKinds; // restes de l'ancienne fouille par îlot
  out.check = { ...(rem.check || {}) };
  for (const [k, v] of Object.entries(loc.check || {})) out.check[k] = Math.max(v, out.check[k] || 0);
  out.checkTarget = { ...(rem.checkTarget || {}), ...(loc.checkTarget || {}) };
  out.updatedAt = Math.max(loc.updatedAt || 0, rem.updatedAt || 0, Date.now());
  return out;
}
function applyState(n) {
  S = n; if (GTADB) S.mPerPx = 1;
  done = new Set(S.grid.done); excluded = new Set(S.grid.excluded); lieuxDone = new Set(S.lieuxDone || []);
  if (selected != null && !zoneById(selected)) selected = null;
  writeLocal(); computeGrid(); cacheClear();
  if (GTADB) setStyle(S.style);
  gridLayer.redraw(); renderLieux(); refreshAll();
}
function syncNow() {
  if (!SY || !SY.token) return Promise.resolve();
  if (syncBusy) return syncBusy;
  if (stroke || rectDrag) { clearTimeout(syncTimer); syncTimer = setTimeout(syncNow, 1500); return Promise.resolve(); }
  setSyncState('Synchronisation…');
  syncBusy = (async () => {
    try {
      if (!SY.gistId) { SY.gistId = await findGist(); saveSync(); }
      const rem = await readRemote();
      const loc = snapshot();
      let push = false;
      if (!rem) push = true;
      else if ((rem.updatedAt || 0) === SY.base) push = SY.dirty;           // rien de neuf à distance
      else if (!SY.dirty) { applyState(rem); SY.base = rem.updatedAt || 0; }  // l'autre appareil a avancé
      else { applyState(mergeStates(loc, rem)); push = true; toast('Progression fusionnée avec ton autre appareil.'); }
      if (push) {
        const body = snapshot(); body.updatedAt = body.updatedAt || Date.now();
        await gh('/gists/' + SY.gistId, { method: 'PATCH', body: JSON.stringify({ files: { [GIST_FILE]: { content: JSON.stringify(body) } } }) });
        SY.base = body.updatedAt;
      }
      SY.dirty = false; saveSync(); lastSyncAt = Date.now();
      setSyncState('Synchronisé à ' + new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) + '.');
    } catch (e) {
      console.warn(e); setSyncState('Synchro impossible : ' + e.message, true);
    } finally { syncBusy = null; renderSyncPanel(); }
  })();
  return syncBusy;
}
function renderSyncPanel() {
  const box = $('#syncBox'); if (!box) return;
  if (!SY) {
    box.innerHTML = '<p class="small">Pour retrouver ta progression sur le téléphone et l’ordi, elle est rangée dans un <b>gist privé</b> de ton compte GitHub.</p>' +
      '<ol class="small steps"><li>Crée un jeton sur <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">github.com → jetons</a> : expiration au choix, permission de compte <b>Gists : lecture et écriture</b>, rien d’autre.</li>' +
      '<li>Colle-le ci-dessous, sur chaque appareil.</li></ol>' +
      '<div class="row"><input type="password" id="syncToken" placeholder="github_pat_…" autocomplete="off" spellcheck="false"><button id="syncConnect">Connecter</button></div>' +
      '<p class="small" id="syncStatus"></p><p class="small muted">Le jeton reste dans ce navigateur. Il ne donne accès qu’à tes gists.</p>';
    $('#syncConnect').onclick = async () => {
      const t = $('#syncToken').value.trim(); if (!t) return;
      SY = { token: t, gistId: null, base: null, dirty: true }; saveSync();
      await syncNow();
      if (syncErr) { const m = syncMsg; SY = null; saveSync(); renderSyncPanel(); setSyncState(m, true); }
      else toast('Synchronisation activée sur cet appareil.');
    };
    setSyncState('');
    return;
  }
  box.innerHTML = '<p class="small" id="syncStatus"></p><div class="row"><button id="syncGo">Synchroniser maintenant</button><button id="syncOff" class="ghost">Déconnecter cet appareil</button></div>';
  $('#syncGo').onclick = () => syncNow();
  $('#syncOff').onclick = () => { if (!confirm('Arrêter la synchro sur cet appareil ? La progression locale et le gist sont conservés.')) return; SY = null; saveSync(); renderSyncPanel(); };
  setSyncState(syncMsg || 'Connecté.', syncErr);
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && SY && Date.now() - lastSyncAt > 5000) syncNow(); });
setInterval(() => { if (SY && document.visibilityState === 'visible') syncNow(); }, 60000);

/* ---------- tiroir mobile ---------- */
const isMobile = () => matchMedia('(max-width: 800px)').matches;
const side = $('#side');
const sheetOpen = () => isMobile() && side.classList.contains('open');
/* onglets : sur téléphone, « Carte » montre la carte (son panneau est un tiroir), les autres occupent l'écran */
function setTab(t) {
  document.body.dataset.tab = t;
  document.querySelectorAll('#tabs [data-tab]').forEach(b => b.dataset.tab === t ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  side.classList.remove('open'); side.style.transform = ''; toolsMenu(false);
}
document.querySelectorAll('#tabs [data-tab]').forEach(b => b.onclick = () => {
  if (document.body.dataset.tab === b.dataset.tab) document.querySelector('.view[data-view=' + b.dataset.tab + ']').scrollTo({ top: 0, behavior: 'smooth' });
  setTab(b.dataset.tab);
});
function openSheet() { setTab('carte'); side.classList.add('open'); }
function closeSheet() { if (isMobile()) setTab('carte'); }
$('#sheetClose').onclick = closeSheet;
{ // glisser la poignée vers le bas pour fermer
  const h = $('#handle'); let y0 = null, dy = 0;
  h.addEventListener('pointerdown', e => { y0 = e.clientY; dy = 0; side.classList.add('dragging'); h.setPointerCapture(e.pointerId); });
  h.addEventListener('pointermove', e => { if (y0 == null) return; dy = Math.max(0, e.clientY - y0); side.style.transform = 'translateY(' + dy + 'px)'; });
  const end = () => { if (y0 == null) return; y0 = null; side.classList.remove('dragging'); side.style.transform = ''; if (dy > 70) closeSheet(); };
  h.addEventListener('pointerup', end); h.addEventListener('pointercancel', end);
}

/* ---------- clavier ---------- */
document.addEventListener('keydown', e => {
  if ($('#cardDlg').open || $('#shotDlg').open) return;
  if (e.target.matches('input, textarea, select')) { if (e.key === 'Escape') e.target.blur(); return; }
  const k = e.key.toLowerCase();
  if (e.key === ' ') {
    if (e.target.closest('button, summary, a')) return;
    if (!spaceDown) { spaceDown = true; map.dragging.enable(); el.classList.add('grab'); }
    e.preventDefault(); return;
  }
  if (mode === 'draw') {
    if (e.key === 'Enter') { finishDraw(); return; }
    if (e.key === 'Escape') { cancelDraw(); return; }
    if (e.key === 'Backspace') { drawPts.pop(); if (drawLine) drawLine.setLatLngs(drawPts); e.preventDefault(); return; }
  }
  const m = { n: 'nav', o: 'search', p: 'paint', x: 'exclude', r: 'rect', z: 'draw', m: 'measure' }[k];
  if (m && !e.metaKey && !e.ctrlKey) { setMode(m); return; }
  if (k === 'b') { const s = $('#brush'); s.selectedIndex = (s.selectedIndex + 1) % s.options.length; toast('Pinceau : ' + s.options[s.selectedIndex].text); return; }
  if (e.key === 'Escape' && !$('#toolbar').hidden) { toolsMenu(false); return; }
  if (e.key === 'Escape' && sheetOpen()) { closeSheet(); return; }
  if (e.key === 'Escape') { if (mode !== 'nav') setMode('nav'); else select(null); return; }
  const z = zoneById(selected);
  if (z && k === 'f' && z.type === 'batiment') setStatus(z, z.status === 'done' ? 'todo' : 'done');
  if (z && (e.key === 'Delete' || e.key === 'Backspace')) deleteZone(z);
});
document.addEventListener('keyup', e => {
  if (e.key === ' ' && spaceDown) {
    spaceDown = false; el.classList.remove('grab');
    if (mode === 'paint' || mode === 'exclude' || mode === 'rect') map.dragging.disable();
  }
});

/* ---------- démarrage ---------- */
setTab('carte');
setMode('nav');
(GTADB ? initGtadb() : initImage()).then(() => { renderSyncPanel(); if (SY) syncNow(); }).catch(err => { console.error(err); toast('Erreur de chargement : ' + err.message); });

/* ---------- mise à jour automatique ----------
   GitHub Pages laisse le navigateur garder l'ancienne page une dizaine de minutes : on compare le numéro ?v= en ligne
   à celui des scripts chargés. À l'ouverture on recharge aussitôt, ensuite on propose, pour ne rien interrompre. */
const appVersion = t => +(/app\.js\?v=(\d+)/.exec(t) || [])[1] || 0;
async function checkUpdate(auto) {
  try {
    const mine = appVersion(document.querySelector('script[src*="app.js"]').src);
    const last = appVersion(await fetch('index.html?t=' + Date.now(), { cache: 'no-store' }).then(r => r.text()));
    if (last <= mine) return;
    const go = () => location.replace(location.pathname + '?maj=' + last);
    if (auto && !location.search.includes('maj=' + last)) go(); else if (!auto) toast('Nouvelle version disponible', 'Mettre à jour', go);
  } catch (e) { /* hors ligne : on garde la version chargée */ }
}
checkUpdate(true);
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkUpdate(false); });
