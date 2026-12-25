'use strict';
/* Objets du 100 % cachés + « Où chercher » : pour une catégorie où il te manque des objets, la carte affiche
   des zones de recherche approximatives (cercle décalé, l'objet n'est pas au centre). Par défaut elle ignore
   les objets situés dans ce que tu as déjà marqué fait (cases peintes, bâtiments, lieux).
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
  payday: 'Prêts sur salaire', weapon: 'Armes à ramasser',
  scoop: 'Conteneurs SCOOP', loot: 'Caisses jaunes', doubloon: 'Doublons', watch: 'Montres de luxe',
  clothing: 'Vêtements à ramasser', kittylab: 'Labos Kitty Litter', easteregg: 'Secrets et easter eggs'
};
const ZONE_R = 110;   // rayon d'une zone de recherche, en mètres
const NEAR_LIEU = 40; // un objet à moins de 40 m d'un lieu validé compte comme couvert

let CO = null, findLayer = null;
const FIND = { kinds: null, skipDone: true, picked: null, q: '', serie: '' }; // picked : ids choisis à la main (null = tous)

/* ---------- chargement du fichier caché ---------- */
async function collectInit() {
  try {
    const txt = await fetch('data/collectibles.dat?v=6').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); });
    const bin = Uint8Array.from(atob(txt.trim()), c => c.charCodeAt(0));
    const json = await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('deflate'))).text();
    const d = JSON.parse(json);
    CO = {
      kinds: d.kinds, generated: d.generated, regions: d.regions,
      items: d.items.map(([id, k, x, y, n]) => ({ id, k: d.kinds[k].key, x, y, n }))
    };
    CO.kindByKey = Object.fromEntries(CO.kinds.map(k => [k.key, k]));
    CO.byId = new Map(CO.items.map(i => [i.id, i]));
    await loadCards();
    S.found = S.found || {};
    findLayer = L.layerGroup().addTo(map);
    $('#collectInfo').textContent = 'Base « Open GTA 6 Map » du ' + CO.generated.split('-').reverse().join('/') + ' : ' + fr(CO.items.length) +
      ' objets connus, positions cachées. Elle est encore incomplète : un objet peut manquer à la liste.';
    renderPanel();
  } catch (e) { console.warn(e); toast('Objets du 100 % indisponibles : ' + e.message); }
}

/* cartes à collectionner : data/cartes.json dit lesquelles manquent d'après le menu Collections du jeu.
   Une carte absente du fichier est déjà trouvée (own) ; maybe = la base ne précise pas la couleur. */
async function loadCards() {
  try {
    CO.cards = await fetch('data/cartes.json?v=6').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
    for (const i of CO.items) if (i.k === 'card') {
      const c = CO.cards.items[i.id];
      if (!c) { i.own = true; continue; }
      const s = CO.cards.series[c[0]];
      i.card = { s: c[0], label: c[1], serie: s ? s.nom : 'Série inconnue', key: c[2], maybe: !!c[3] };
      i.n = c[1] + ' · ' + i.card.serie;
    }
  } catch (e) { console.warn(e); CO.cards = null; }
}
const isCards = () => !!(CO.cards && FIND.kinds && FIND.kinds.length === 1 && FIND.kinds[0] === 'card');
/* cartes restantes d'une série : total du jeu moins celles du menu, moins celles validées depuis sur la carte */
function cardsLeft(si) {
  const s = CO.cards.series[si], since = new Set();
  CO.items.forEach(i => { if (i.card && i.card.s === si && S.found[i.id] > 0) since.add(i.card.key || i.id); });
  return Math.max(0, s.total - s.trouvees - since.size);
}

const kindLabel = k => (CO.kindByKey[k] ? CO.kindByKey[k].icon + ' ' : '') + (KIND_FR[k] || (CO.kindByKey[k] || {}).name || k);
function pipXY(x, y, ring) { // ring = [[x,y],…]
  let ins = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}
function regionAt(x, y) { const r = CO.regions.find(g => g.rings.some(ring => pipXY(x, y, ring))); return r ? r.name : 'Leonida'; }

/* l'objet est-il dans un endroit déjà marqué fait ? */
function covered(i) {
  const c = cellAt({ lng: i.x, lat: i.y });
  if (c && done.has(ck(c[0], c[1]))) return true;
  for (const z of S.zones) if (z.type === 'batiment' && z.status === 'done' && inBox(geom(z), i.x, i.y) && pip(i.x, i.y, z.pts)) return true;
  for (const l of LIEUX) if (lieuxDone.has(l.id) && Math.abs(l.x - i.x) < NEAR_LIEU && Math.abs(l.y - i.y) < NEAR_LIEU) return true;
  return false;
}

/* catégories proposées : celles de la checklist d'abord (avec leurs noms), puis les autres */
function findOptions() {
  const n = {}; CO.items.forEach(i => { if (!i.own) n[i.k] = (n[i.k] || 0) + 1; });
  const opts = [], used = new Set();
  if (CK) for (const it of CK.items) if (it.kinds && it.kinds.some(k => n[k])) { opts.push({ v: it.kinds.join(','), label: it.name, n: it.kinds.reduce((s, k) => s + (n[k] || 0), 0) }); it.kinds.forEach(k => used.add(k)); }
  for (const k of CO.kinds) if (n[k.key] && !used.has(k.key)) opts.push({ v: k.key, label: kindLabel(k.key), n: n[k.key] });
  return opts;
}
const inKinds = i => FIND.kinds && FIND.kinds.includes(i.k) && !i.own && !(isCards() && FIND.serie !== '' && !(i.card && String(i.card.s) === FIND.serie));
function findTargets() {
  if (!CO || !FIND.kinds) return [];
  return CO.items.filter(i => inKinds(i) && !(S.found[i.id] > 0) && (FIND.picked ? FIND.picked.has(i.id) : (i.card || !(FIND.skipDone && covered(i)))));
}

/* ---------- ouverture depuis la checklist ou la barre d'outils ---------- */
function openFind(kinds) {
  FIND.kinds = kinds || FIND.kinds; FIND.picked = null; FIND.q = ''; FIND.serie = '';
  if (mode !== 'search') setMode('search'); else { renderPanel(); findRefresh(); }
  if (isMobile()) { openSheet(); setTimeout(() => { const f = $('#fKind'); if (f) side.scrollTop += f.closest('section').getBoundingClientRect().top - side.getBoundingClientRect().top - 24; }, 350); }
}
function collectModeChanged(m) { // en mode recherche, les lieux roses masqueraient les cercles
  if (m === 'search') lieuxGroup.remove(); else if (S.showLieux) lieuxGroup.addTo(map);
  findRefresh();
}

function renderSearchPanel(p) {
  if (mode !== 'search') return false;
  if (!CO) { p.innerHTML = '<h2>📍 Où chercher</h2><p class="small muted">Chargement des objets…</p>'; return true; }
  const opts = findOptions(), cur = FIND.kinds ? FIND.kinds.join(',') : '';
  let html = '<h2>📍 Où chercher</h2><p class="small muted">Choisis ce qu’il te manque : la carte entoure des zones de recherche. L’objet est quelque part dans le cercle, pas forcément au milieu.</p>' +
    '<div class="field"><select id="fKind"><option value="">— Catégorie —</option>' +
    opts.map(o => '<option value="' + o.v + '"' + (o.v === cur ? ' selected' : '') + '>' + esc(o.label) + ' (' + o.n + ')</option>').join('') + '</select></div>';
  if (FIND.kinds) {
    const all = CO.items.filter(inKinds), t = findTargets();
    const named = all.filter(i => i.n && i.n.trim());
    if (isCards()) {
      const ser = CO.cards.series, left = ser.map((s, i) => cardsLeft(i)), nMaybe = t.filter(i => i.card && i.card.maybe).length;
      html += '<div class="field"><select id="fSerie"><option value="">Toutes les séries · il manque ' + left.reduce((a, b) => a + b, 0) + ' cartes</option>' +
        ser.map((s, i) => '<option value="' + i + '"' + (FIND.serie === String(i) ? ' selected' : '') + '>' + esc(s.nom) + ' · ' + (left[i] ? 'manque ' + left[i] : 'complète') + '</option>').join('') + '</select></div>' +
        '<p class="small muted">Seulement les cartes qui te manquent, d’après ta vidéo du ' + CO.cards.date.split('-').reverse().join('/') + '. Une même carte peut avoir plusieurs zones.' +
        (nMaybe ? ' En gris : ' + nMaybe + ' à vérifier, tu l’as peut-être déjà.' : '') +
        ser.filter((s, i) => s.sansLieu.length && (FIND.serie === '' || FIND.serie === String(i))).map(s => ' Sans lieu connu : ' + esc(s.sansLieu.join(', ')) + ' (' + esc(s.nom) + ').').join('') + '</p>';
    } else html += '<label class="small"><input type="checkbox" id="fSkip"' + (FIND.skipDone ? ' checked' : '') + (FIND.picked ? ' disabled' : '') + '> ignorer ceux situés dans ce que j’ai marqué fait</label>';
    html += '<div class="verdict ' + (t.length ? 'ko' : 'ok') + '">' + (t.length ? t.length + ' zone' + (t.length > 1 ? 's' : '') + ' de recherche' : (isCards() ? 'Aucune carte à chercher ici' : 'Aucune zone : tout est couvert par ce que tu as marqué fait')) + '</div>';
    if (t.length) html += '<div class="flist">' + groupByRegion(t).map(([r, its]) =>
      '<button class="fzone" data-ids="' + its.map(i => i.id).join(' ') + '">' + esc(r) + ' <span class="muted">× ' + its.length + '</span></button>').join('') + '</div>';
    if (named.length) {
      const q = FIND.q.toLowerCase();
      html += '<details class="cgroup"' + (FIND.picked || FIND.q ? ' open' : '') + '><summary>Choisir par nom' + (FIND.picked ? ' · ' + FIND.picked.size + ' choisi' + (FIND.picked.size > 1 ? 's' : '') : '') + '</summary>' +
        '<p class="small muted">Si le jeu te dit lesquels il te manque, coche-les : seules leurs zones s’affichent.</p>' +
        '<input type="search" id="fQ" placeholder="Filtrer les noms…" value="' + esc(FIND.q) + '">' +
        '<div class="fnames">' + named.filter(i => !q || i.n.toLowerCase().includes(q)).sort((a, b) => a.n.localeCompare(b.n, 'fr')).slice(0, 200).map(i =>
          '<label class="small"><input type="checkbox" data-pick="' + i.id + '"' + (FIND.picked && FIND.picked.has(i.id) ? ' checked' : '') + '> ' + esc(i.n) + (S.found[i.id] > 0 ? ' <span class="muted">(trouvé)</span>' : '') + '</label>').join('') + '</div>' +
        (FIND.picked ? '<button id="fAll" class="ghost">Revenir à tous les objets</button>' : '') + '</details>';
    }
    const fc = all.filter(i => S.found[i.id] > 0).length;
    if (fc) html += '<p class="small muted">' + fc + ' zone' + (fc > 1 ? 's' : '') + ' retirée' + (fc > 1 ? 's' : '') + ' (trouvé). <button id="fReset" class="ghost">Les remettre</button></p>';
  }
  p.innerHTML = html;
  $('#fKind').onchange = e => { FIND.kinds = e.target.value ? e.target.value.split(',') : null; FIND.picked = null; FIND.q = ''; FIND.serie = ''; renderPanel(); findRefresh(); };
  const se = $('#fSerie'); if (se) se.onchange = () => { FIND.serie = se.value; FIND.picked = null; FIND.q = ''; renderPanel(); findRefresh(); };
  const sk = $('#fSkip'); if (sk) sk.onchange = () => { FIND.skipDone = sk.checked; renderPanel(); findRefresh(); };
  p.querySelectorAll('.fzone').forEach(b => b.onclick = () => {
    const pts = b.dataset.ids.split(' ').map(id => hintCenter(CO.byId.get(id)));
    if (isMobile()) closeSheet();
    map.flyToBounds(L.latLngBounds(pts).pad(.3), { maxZoom: 0, duration: .6 });
  });
  const qi = $('#fQ'); if (qi) qi.oninput = () => { FIND.q = qi.value; const pos = qi.selectionStart; renderPanel(); const n = $('#fQ'); n.focus(); n.setSelectionRange(pos, pos); };
  p.querySelectorAll('[data-pick]').forEach(c => c.onchange = () => {
    FIND.picked = FIND.picked || new Set(); c.checked ? FIND.picked.add(c.dataset.pick) : FIND.picked.delete(c.dataset.pick);
    if (!FIND.picked.size) FIND.picked = null;
    renderPanel(); findRefresh();
  });
  const fa = $('#fAll'); if (fa) fa.onclick = () => { FIND.picked = null; renderPanel(); findRefresh(); };
  const fz = $('#fReset'); if (fz) fz.onclick = () => { CO.items.filter(inKinds).forEach(i => { if (S.found[i.id] > 0) S.found[i.id] = -Date.now(); }); save(); renderPanel(); findRefresh(); };
  return true;
}
function groupByRegion(items) {
  const g = {}; items.forEach(i => { const r = regionAt(i.x, i.y); (g[r] = g[r] || []).push(i); });
  return Object.entries(g).sort((a, b) => b[1].length - a[1].length);
}

/* ---------- zones de recherche sur la carte ---------- */
function hash(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); }
// centre décalé de 20 à 85 m dans une direction stable : l'objet reste dans le cercle sans en être le centre
function hintCenter(i) { const h = hash(i.id), a = (h % 360) * Math.PI / 180, d = 20 + (h >> 9) % 66; return [i.y + Math.sin(a) * d, i.x + Math.cos(a) * d]; }
function findRefresh() {
  if (!findLayer) return;
  findLayer.clearLayers();
  if (mode !== 'search') return;
  for (const i of findTargets()) {
    const c = i.card && i.card.maybe ? '#b9bec9' : '#ffb020';
    L.circle(hintCenter(i), { radius: ZONE_R, color: c, weight: 2.5, dashArray: '6 5', fillColor: c, fillOpacity: .18 })
      .on('click', e => { L.DomEvent.stop(e); openZone(i, e.latlng); }).addTo(findLayer);
  }
}
function openZone(i, ll) {
  const d = document.createElement('div');
  d.innerHTML = '<b>' + (i.card ? esc(i.card.label) : 'Zone de recherche') + '</b><div class="small muted">' + esc(i.card ? '🃏 ' + i.card.serie : kindLabel(i.k)) + ' · ' + esc(regionAt(i.x, i.y)) + ' · cercle de ' + ZONE_R * 2 + ' m</div>' +
    (i.card && i.card.maybe ? '<div class="small">À vérifier : la carte exacte n’est pas connue ici, tu l’as peut-être déjà.</div>' : '') +
    '<div class="row" style="margin-top:6px;flex-wrap:nowrap"><button class="ok-btn" style="flex:1">Trouvé ✓</button><button class="ex-btn ghost" style="flex:1">Position exacte</button></div>';
  d.querySelector('.ok-btn').onclick = () => { // une carte trouvée retire aussi ses autres emplacements
    const t = Date.now(); S.found[i.id] = t;
    if (i.card && i.card.key) CO.items.forEach(o => { if (o.card && o.card.key === i.card.key) S.found[o.id] = t; });
    save(); map.closePopup(); findRefresh(); renderPanel(); };
  d.querySelector('.ex-btn').onclick = () => {
    if (!confirm('Révéler la position exacte ? Ça peut gâcher la surprise.')) return;
    map.closePopup();
    L.circleMarker([i.y, i.x], { radius: 8, color: '#fff', weight: 2, fillColor: '#ffb020', fillOpacity: 1 }).bindTooltip(esc(i.n || kindLabel(i.k))).addTo(findLayer);
    map.flyTo([i.y, i.x], 1, { duration: .5 });
  };
  L.popup({ maxWidth: 260 }).setLatLng(ll).setContent(d).openOn(map);
}
function collectRefresh() { findRefresh(); }
