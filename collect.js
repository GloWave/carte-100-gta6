'use strict';
/* Objets du 100 % cachés : fouille par secteur, verdict ✅ / « il manque », indices progressifs.
   Chargé avant app.js : uniquement des déclarations ici, tout s'exécute après collectInit(). */

const KIND_FR = {
  flamingo: 'Cocaine Flamingos', card: 'Cartes à collectionner', waink: 'Scans WAiNK', magazine: 'Magazines, livres et comics',
  meditation: 'Méditation', underwater: 'Découvertes sous-marines', kenton: 'Sets Kenton', playlist: 'Playlists uniques',
  hoop: 'Paniers de basket', bret: 'Cibles de Bret', stunt: 'Cascades et sauts', race: 'Courses', drone: 'Contre-la-montre en drone',
  range: 'Stands de tir', arcade: 'Jeux vidéo, billard, mini-golf', gang: 'Opérations de gang', bank: 'Banques et coffres',
  smash: 'Smash ’n’ Grab', store: 'Magasins à braquer', fence: 'Receleurs et Pay ’n’ Spray', other: 'Autres',
  package: 'Colis cachés', meteorite: 'Météorites', treasure: 'Trésors', bottle: 'Messages dans une bouteille',
  bookswap: 'Échanges de livres', mural: 'Fresques 1010', streetart: 'Street art Ahol', vehicle: 'Véhicules remarquables',
  bridge: 'Passages sous les ponts', knife: 'Knife flights', basejump: 'BASE jumps et parachute', fishing: 'Spots de pêche',
  hunting: 'Chasse', event: 'Événements aléatoires', safe: 'Coffres-forts', towatm: 'Distributeurs à remorquer',
  payday: 'Prêts sur salaire', weapon: 'Armes à ramasser'
};
const GROUP_FR = { Collectibles: 'Objets à collectionner', Activities: 'Activités', Crime: 'Crime', Other: 'Autres' };
const DEFAULT_OFF = ['event', 'other', 'fishing', 'hunting', 'weapon', 'fence'];
const ILOT = 250; // côté d'un îlot de fouille, en mètres

let CO = null, coLayer = null, hintLayer = null, selLayer = null, ilotLayer = null;
let curSector = null, showTypes = false, countedCache = null;
const zoneItemsCache = new Map();

/* ---------- chargement du fichier caché ---------- */
async function collectInit() {
  try {
    const txt = await fetch('data/collectibles.dat').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); });
    const bin = Uint8Array.from(atob(txt.trim()), c => c.charCodeAt(0));
    const json = await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('deflate'))).text();
    const d = JSON.parse(json);
    CO = {
      kinds: d.kinds, shotBase: d.shotBase, generated: d.generated, source: d.source, regions: d.regions,
      items: d.items.map(([id, k, x, y, n, t, desc, s]) => ({ id, k: d.kinds[k].key, x, y, n, t, d: desc, s }))
    };
    CO.kindByKey = Object.fromEntries(CO.kinds.map(k => [k.key, k]));
    CO.byId = new Map(CO.items.map(i => [i.id, i]));
    CO.byIlot = new Map();
    for (const it of CO.items) { const k = ilotKeyAt(it.x, it.y); if (k) { if (!CO.byIlot.has(k)) CO.byIlot.set(k, []); CO.byIlot.get(k).push(it); } }
    for (const f of ['found', 'searched', 'extras', 'hints']) S[f] = S[f] || {};
    coLayer = L.layerGroup().addTo(map); hintLayer = L.layerGroup().addTo(map); selLayer = L.layerGroup().addTo(map);
    ilotLayer = new IlotGrid({ pane: 'grid', minZoom: -6, maxZoom: 4, tileSize: 256, noWrap: true });
    renderKindFilters(); collectRefresh(); renderProgress();
  } catch (e) { console.warn(e); toast('Objets du 100 % indisponibles : ' + e.message); }
}

/* ---------- catégories comptées ---------- */
const isCounted = k => S.countedKinds ? S.countedKinds.includes(k) : !DEFAULT_OFF.includes(k);
const kindLabel = k => (CO.kindByKey[k] ? CO.kindByKey[k].icon + ' ' : '') + (KIND_FR[k] || (CO.kindByKey[k] || {}).name || k);
function countedItems() {
  const sig = JSON.stringify(S.countedKinds);
  if (!countedCache || countedCache.sig !== sig) countedCache = { sig, items: CO.items.filter(i => isCounted(i.k)) };
  return countedCache.items;
}
function renderKindFilters() {
  const box = $('#kindFilters'); if (!box || !CO) return;
  const n = {}; CO.items.forEach(i => n[i.k] = (n[i.k] || 0) + 1);
  box.innerHTML = CO.kinds.filter(k => n[k.key]).map(k =>
    '<label class="small"><input type="checkbox" data-kind="' + k.key + '"' + (isCounted(k.key) ? ' checked' : '') + '> ' + esc(kindLabel(k.key)) + ' <span class="muted">' + n[k.key] + '</span></label>').join('');
  box.querySelectorAll('[data-kind]').forEach(i => i.onchange = () => {
    S.countedKinds = [...box.querySelectorAll('[data-kind]:checked')].map(x => x.dataset.kind);
    save(); collectRefresh(); renderProgress(); renderPanel();
  });
  $('#collectInfo').textContent = 'Base « Open GTA 6 Map » du ' + CO.generated.split('-').reverse().join('/') + ' : ' + fr(CO.items.length) +
    ' objets connus, positions cachées. Elle est encore incomplète : ✅ veut dire « complet selon les objets connus ».';
}

/* ---------- secteurs : îlots de 250 m et zones tracées ---------- */
function ilotKeyAt(x, y) {
  const c = Math.floor((x - X0) / ILOT), r = Math.floor((y - Y0) / ILOT);
  if (c < 0 || r < 0 || c >= Math.ceil(W / ILOT) || r >= Math.ceil(H / ILOT)) return null;
  return 'i:' + c + ',' + r;
}
function pipXY(x, y, ring) { // ring = [[x,y],…]
  let ins = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}
function regionAt(x, y) { const r = CO.regions.find(g => g.rings.some(ring => pipXY(x, y, ring))); return r ? r.name : null; }
function ilotName(c, r) {
  const x0 = X0 + c * ILOT, y0 = Y0 + r * ILOT, tally = {};
  LIEUX.forEach(l => {
    if (l.x < x0 || l.x >= x0 + ILOT || l.y < y0 || l.y >= y0 + ILOT) return;
    const p = l.n.split(',').map(s => s.trim()); const q = p.length >= 3 ? p[p.length - 2] : p[p.length - 1];
    if (q) tally[q] = (tally[q] || 0) + 1;
  });
  const best = Object.entries(tally).sort((a, b) => b[1] - a[1])[0];
  return (best ? best[0] : regionAt(x0 + ILOT / 2, y0 + ILOT / 2) || 'Leonida') + ' · îlot ' + c + '-' + r;
}
function sectorInfo(sid) {
  if (sid.startsWith('i:')) {
    const [c, r] = sid.slice(2).split(',').map(Number), x0 = X0 + c * ILOT, y0 = Y0 + r * ILOT;
    return { sid, kind: 'Îlot de 250 m', name: ilotName(c, r), poly: [[y0, x0], [y0, x0 + ILOT], [y0 + ILOT, x0 + ILOT], [y0 + ILOT, x0]], center: [y0 + ILOT / 2, x0 + ILOT / 2], items: CO.byIlot.get(sid) || [] };
  }
  const z = zoneById(+sid.slice(2)); if (!z) return null;
  const key = z.id + ':' + z.pts.length;
  if (!zoneItemsCache.has(key)) { const g = geom(z); zoneItemsCache.set(key, CO.items.filter(i => inBox(g, i.x, i.y) && pip(i.x, i.y, z.pts))); }
  return { sid, kind: 'Zone tracée · ' + TYPE_LABEL[z.type], name: z.name, poly: z.pts, center: geom(z).cen, items: zoneItemsCache.get(key) };
}
const sectorItems = info => info.items.filter(i => isCounted(i.k));
function verdict(info) { const it = sectorItems(info); return { total: it.length, missing: it.filter(i => !S.found[i.id]) }; }

/* ---------- compteurs de la fouille ---------- */
function count(info, k) { return info.items.filter(i => i.k === k && S.found[i.id]).length + ((S.extras[info.sid] || {})[k] || 0); }
function bump(info, k, d) {
  const ex = S.extras[info.sid] = S.extras[info.sid] || {};
  if (d > 0) {
    const next = info.items.find(i => i.k === k && !S.found[i.id]);
    if (next) S.found[next.id] = 1; else ex[k] = (ex[k] || 0) + 1;
  } else {
    if (ex[k]) ex[k]--;
    else { const last = info.items.filter(i => i.k === k && S.found[i.id]).pop(); if (last) delete S.found[last.id]; }
  }
  if (!Object.values(ex).some(Boolean)) delete S.extras[info.sid];
  save(); renderPanel(); collectRefresh(); renderProgress();
}

/* ---------- mode fouille ---------- */
function collectModeChanged(m) {
  if (!ilotLayer) return;
  if (m === 'search') { if (!map.hasLayer(ilotLayer)) ilotLayer.addTo(map); }
  else { ilotLayer.remove(); curSector = null; selLayer.clearLayers(); }
}
function searchTap(ll) {
  if (!CO) { toast('Les objets du 100 % ne sont pas encore chargés.'); return; }
  let best = null;
  for (const z of S.zones) if (pip(ll.lng, ll.lat, z.pts) && (!best || geom(z).area < geom(best).area)) best = z;
  const sid = best ? 'z:' + best.id : ilotKeyAt(ll.lng, ll.lat);
  if (!sid) { toast('Hors de la carte.'); return; }
  openSearch(sid);
}
function openSearch(sid) {
  curSector = sid; showTypes = false;
  if (mode !== 'search') setMode('search');
  curSector = sid;
  drawSelection(); renderPanel();
  if (isMobile()) openSheet();
}
function drawSelection() {
  selLayer.clearLayers();
  const info = curSector && sectorInfo(curSector); if (!info) return;
  L.polygon(info.poly, { color: '#ff4fa3', weight: 2.5, dashArray: '6 4', fillOpacity: .06, interactive: false }).addTo(selLayer);
}

function renderSearchPanel(p) {
  document.body.classList.toggle('searching', mode === 'search' && !!curSector);
  if (mode !== 'search' || !CO) return false;
  if (!curSector) { p.innerHTML = '<h2>🔍 Fouille</h2><p class="small muted">' + HINTS.search + '</p>'; return true; }
  const info = sectorInfo(curSector);
  if (!info) { curSector = null; return renderSearchPanel(p); }
  const v = verdict(info), searched = S.searched[info.sid];
  let verd = '<p class="small muted">Pas encore fouillé. Compte ce que tu as trouvé ici, puis valide.</p>';
  if (searched) verd = v.missing.length
    ? '<div class="verdict ko">Il manque ' + v.missing.length + ' objet' + (v.missing.length > 1 ? 's' : '') + ' ici</div>'
    : '<div class="verdict ok">✅ Secteur terminé' + (v.total ? '' : ' (aucun objet connu ici)') + '</div>';
  const groups = {};
  CO.kinds.filter(k => isCounted(k.key)).forEach(k => (groups[k.group] = groups[k.group] || []).push(k));
  const rows = Object.entries(groups).map(([g, ks]) => {
    const any = ks.some(k => count(info, k.key));
    return '<details class="cgroup"' + (g === 'Collectibles' || any ? ' open' : '') + '><summary>' + (GROUP_FR[g] || g) + '</summary>' +
      ks.map(k => { const n = count(info, k.key); return '<div class="cnt' + (n ? ' has' : '') + '"><span class="cl">' + esc(kindLabel(k.key)) + '</span>' +
        '<button data-k="' + k.key + '" data-d="-1"' + (n ? '' : ' disabled') + ' aria-label="moins">−</button><b>' + n + '</b><button data-k="' + k.key + '" data-d="1" aria-label="plus">+</button></div>'; }).join('') + '</details>';
  }).join('');
  let hints = '';
  if (searched && v.missing.length) {
    const types = {}; v.missing.forEach(i => types[i.k] = (types[i.k] || 0) + 1);
    hints = '<h3>Indices</h3><div class="hintbtns">' +
      '<button id="hType">' + (showTypes ? 'Masquer les types' : 'Quels types manquent ?') + '</button>' +
      '<button id="hZone">Zone approximative</button><button id="hExact">Position exacte</button></div>' +
      (showTypes ? '<ul class="small hintlist">' + Object.entries(types).map(([k, n]) => '<li>' + esc(kindLabel(k)) + ' × ' + n + '</li>').join('') + '</ul>' : '');
  }
  p.innerHTML = '<div class="row"><h2>🔍 ' + esc(info.name) + '</h2><button id="srClose" class="ghost" aria-label="Fermer la fouille">✕</button></div>' +
    '<p class="small muted">' + info.kind + '</p>' + verd +
    '<h3>Ce que j’ai trouvé ici</h3>' + rows +
    '<button id="srValidate" class="primary">' + (searched ? 'Mettre à jour le verdict' : 'Valider la fouille') + '</button>' + hints;
  p.querySelectorAll('.cnt button').forEach(b => b.onclick = () => bump(info, b.dataset.k, +b.dataset.d));
  $('#srClose').onclick = () => { curSector = null; selLayer.clearLayers(); renderPanel(); };
  $('#srValidate').onclick = () => {
    S.searched[info.sid] = Date.now(); save(); renderPanel(); collectRefresh(); renderProgress();
    const m = verdict(info).missing.length;
    toast(m ? 'Il manque ' + m + ' objet' + (m > 1 ? 's' : '') + ' ici.' : '✅ Secteur terminé !');
  };
  const ht = $('#hType'); if (ht) ht.onclick = () => { showTypes = !showTypes; renderPanel(); };
  const hz = $('#hZone'); if (hz) hz.onclick = () => revealHint(info, 2);
  const he = $('#hExact'); if (he) he.onclick = () => {
    if (!confirm('Révéler la position exacte d’un objet manquant ? Ça peut gâcher la surprise.')) return;
    revealHint(info, 3);
  };
  return true;
}

/* ---------- indices ---------- */
function hash(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); }
function revealHint(info, level) {
  const miss = verdict(info).missing;
  const pick = level === 2 ? miss.find(i => !(S.hints[i.id] >= 2)) : (miss.find(i => S.hints[i.id] === 2) || miss.find(i => !(S.hints[i.id] >= 3)));
  if (!pick) { toast(level === 2 ? 'Tous les objets manquants ont déjà une zone indiquée.' : 'Toutes les positions sont déjà révélées.'); return; }
  S.hints[pick.id] = Math.max(level, S.hints[pick.id] || 0); save(); collectRefresh();
  if (isMobile()) closeSheet();
  map.flyTo(level === 2 ? hintCenter(pick) : [pick.y, pick.x], 1, { duration: .6 });
  if (level === 3) map.once('moveend', () => openItem(pick));
}
function hintCenter(i) { const h = hash(i.id), a = (h % 360) * Math.PI / 180, d = 15 + (h >> 9) % 45; return [i.y + Math.sin(a) * d, i.x + Math.cos(a) * d]; }
function openItem(i) {
  const d = document.createElement('div');
  d.innerHTML = (i.s ? '<img class="lieu-photo" loading="lazy" alt="" src="' + esc(CO.shotBase + i.s) + '">' : '') +
    '<b>' + esc(i.n || kindLabel(i.k)) + '</b><div class="small muted">' + esc(kindLabel(i.k)) + (i.t && i.t !== i.n ? ' · ' + esc(i.t) : '') + '</div>' +
    (i.d ? '<div class="small" style="margin-top:4px">' + esc(i.d) + '</div>' : '') +
    '<div class="status-btns"><button data-f="0" class="' + (S.found[i.id] ? '' : 'on') + '">À trouver</button><button data-f="1" class="' + (S.found[i.id] ? 'on' : '') + '">Trouvé</button></div>';
  const img = d.querySelector('img'); if (img) img.onerror = () => img.remove();
  d.querySelectorAll('[data-f]').forEach(b => b.onclick = () => {
    if (+b.dataset.f) S.found[i.id] = 1; else delete S.found[i.id];
    save(); map.closePopup(); collectRefresh(); renderProgress(); renderPanel();
  });
  L.popup({ maxWidth: 260 }).setLatLng([i.y, i.x]).setContent(d).openOn(map);
}

/* ---------- calques : verdicts et indices ---------- */
function collectRefresh() {
  if (!CO || !coLayer) return;
  coLayer.clearLayers(); hintLayer.clearLayers();
  for (const sid of Object.keys(S.searched)) {
    const info = sectorInfo(sid); if (!info) continue;
    const n = verdict(info).missing.length;
    if (sid.startsWith('i:')) L.polygon(info.poly, { color: n ? '#f5a524' : '#30a46c', weight: 1, fillOpacity: .12, interactive: false }).addTo(coLayer);
    L.marker(info.center, { icon: L.divIcon({ className: '', html: '<div class="vmark ' + (n ? 'ko">' + n : 'ok">✓') + '</div>', iconSize: [26, 26], iconAnchor: [13, 13] }) })
      .on('click', () => openSearch(sid)).addTo(coLayer);
  }
  for (const [id, lvl] of Object.entries(S.hints)) {
    const i = CO.byId.get(id); if (!i || S.found[id] || !isCounted(i.k)) continue;
    if (lvl >= 3) L.circleMarker([i.y, i.x], { radius: 8, color: '#fff', weight: 2, fillColor: '#ff4fa3', fillOpacity: 1 }).on('click', () => openItem(i)).bindTooltip('Indice : position exacte').addTo(hintLayer);
    else L.circle(hintCenter(i), { radius: 80, color: '#ff4fa3', weight: 2, dashArray: '5 5', fillOpacity: .08, interactive: false }).addTo(hintLayer);
  }
  if (curSector) drawSelection();
}
function collectStats() {
  if (!CO) return { found: 0, total: 0, searched: 0, complete: 0 };
  const items = countedItems(); let found = 0; for (const i of items) if (S.found[i.id]) found++;
  let searched = 0, complete = 0;
  for (const sid of Object.keys(S.searched)) { const info = sectorInfo(sid); if (!info) continue; searched++; if (!verdict(info).missing.length) complete++; }
  return { found, total: items.length, searched, complete };
}

/* quadrillage des îlots, visible en mode fouille */
const IlotGrid = L.GridLayer.extend({
  createTile(coords) {
    const t = document.createElement('canvas'), size = 256; t.width = t.height = size;
    const g = t.getContext('2d'), sc = Math.pow(2, coords.z), cs = ILOT * sc;
    if (cs < 10) return t;
    const left = coords.x * size / sc, top = -coords.y * size / sc;
    g.strokeStyle = 'rgba(255,79,163,.8)'; g.lineWidth = 1.5; g.beginPath();
    const c0 = Math.ceil((left - X0) / ILOT), c1 = Math.floor((left + size / sc - X0) / ILOT);
    for (let c = c0; c <= c1; c++) { if (c < 0 || c > Math.ceil(W / ILOT)) continue; const x = Math.round((X0 + c * ILOT - left) * sc) + .5; g.moveTo(x, 0); g.lineTo(x, size); }
    const r0 = Math.ceil((top - size / sc - Y0) / ILOT), r1 = Math.floor((top - Y0) / ILOT);
    for (let r = r0; r <= r1; r++) { if (r < 0 || r > Math.ceil(H / ILOT)) continue; const y = Math.round((top - Y0 - r * ILOT) * sc) + .5; g.moveTo(0, y); g.lineTo(size, y); }
    g.stroke(); return t;
  }
});
