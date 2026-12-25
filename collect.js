'use strict';
/* Objets du 100 % cachés + « Où chercher » : pour une catégorie où il te manque des objets, la carte affiche
   un point à l'emplacement exact de chacun. Par défaut elle ignore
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
const NEAR_LIEU = 40; // un objet à moins de 40 m d'un lieu validé compte comme couvert

let CO = null, findLayer = null;
const FIND = { kinds: null, skipDone: true, picked: null, q: '', serie: '', focus: null }; // picked : ids choisis à la main (null = tous) ; focus : une seule carte de l'album

/* ---------- chargement du fichier caché ---------- */
async function collectInit() {
  try {
    const txt = await fetch('data/collectibles.dat?v=11').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); });
    const bin = Uint8Array.from(atob(txt.trim()), c => c.charCodeAt(0));
    const json = await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('deflate'))).text();
    const d = JSON.parse(json);
    CO = {
      kinds: d.kinds, generated: d.generated, regions: d.regions,
      shotBase: d.shotBase,
      items: d.items.map(([id, k, x, y, n, , desc, shot]) => ({ id, k: d.kinds[k].key, x, y, n, desc, shot }))
    };
    CO.kindByKey = Object.fromEntries(CO.kinds.map(k => [k.key, k]));
    CO.byId = new Map(CO.items.map(i => [i.id, i]));
    S.found = S.found || {};
    await loadCards();
    albumInit();
    findLayer = L.layerGroup().addTo(map);
    $('#collectInfo').textContent = 'Base « Open GTA 6 Map » du ' + CO.generated.split('-').reverse().join('/') + ' : ' + fr(CO.items.length) +
      ' objets connus, positions cachées. Elle est encore incomplète : un objet peut manquer à la liste.';
    if (CO.cards && localStorage.getItem('carte100:vue') === 'cartes' && mode === 'nav') showCards(); else { renderPanel(); renderLayers(); }
    renderProgress();
  } catch (e) { console.warn(e); toast('Objets du 100 % indisponibles : ' + e.message); }
}

/* cartes à collectionner : data/cartes.json dit lesquelles manquent d'après le menu Collections du jeu.
   Une carte absente du fichier est déjà trouvée (own) ; maybe = la base ne précise pas la couleur. */
async function loadCards() {
  try {
    CO.cards = await fetch('data/cartes.json?v=11').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
    for (const i of CO.items) if (i.k === 'card') {
      const c = CO.cards.items[i.id];
      if (!c) { i.own = true; continue; }
      const s = CO.cards.series[c[0]];
      i.card = { s: c[0], label: c[1], serie: s ? s.nom : 'Série inconnue', key: c[2], maybe: !!c[3], alea: c[3] === 2 };
      i.n = c[1] + ' · ' + i.card.serie;
    }
  } catch (e) { console.warn(e); CO.cards = null; }
}
const isCards = () => !!(CO && CO.cards && FIND.kinds && FIND.kinds.length === 1 && FIND.kinds[0] === 'card');

const kindLabel = k => KIND_FR[k] || (CO.kindByKey[k] || {}).name || k;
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
  const one = FIND.focus && CO.slotByKey && CO.slotByKey.get(FIND.focus);
  if (one) return cardFound(one) ? [] : cardZones(one);
  return CO.items.filter(i => inKinds(i) && !(S.found[i.id] > 0) && !isEmpty(i) && !(i.card && i.card.slots.length && i.card.slots.every(cardFound)) && (FIND.picked ? FIND.picked.has(i.id) : (i.card || !(FIND.skipDone && covered(i)))));
}

/* ---------- ouverture depuis la checklist ou la barre d'outils ---------- */
function openFind(kinds) {
  FIND.kinds = kinds || FIND.kinds; FIND.picked = null; FIND.q = ''; FIND.serie = ''; FIND.focus = null;
  setTab('carte');
  if (mode !== 'search') setMode('search'); else { renderPanel(); findRefresh(); }
}
function collectModeChanged(m) { // en mode recherche, les lieux roses masqueraient les points
  if (m === 'search') lieuxGroup.remove(); else if (S.showLieux) lieuxGroup.addTo(map);
  if (CO && (m === 'search' || m === 'nav')) localStorage.setItem('carte100:vue', m === 'search' && isCards() ? 'cartes' : 'lieux'); // vue rouverte au prochain lancement
  findRefresh();
}

function renderSearchPanel(p) {
  if (mode !== 'search') return false;
  if (!CO) { p.innerHTML = '<h2>Où chercher</h2><p class="small muted">Chargement des objets…</p>'; return true; }
  const opts = findOptions(), cur = FIND.kinds ? FIND.kinds.join(',') : '';
  let html = '<h2>Où chercher</h2><p class="small muted">Chaque point est l’emplacement exact.</p>' +
    '<div class="field"><select id="fKind" class="f" aria-label="Catégorie"><option value="">Choisir une catégorie</option>' +
    opts.map(o => '<option value="' + o.v + '"' + (o.v === cur ? ' selected' : '') + '>' + esc(o.label) + ' (' + o.n + ')</option>').join('') + '</select></div>';
  if (FIND.kinds) {
    const all = CO.items.filter(inKinds), t = findTargets();
    const named = all.filter(i => i.n && i.n.trim());
    if (isCards()) {
      const ser = CO.cards.series, left = ser.map((s, i) => cardsLeft(i)), nMaybe = t.filter(i => i.card && i.card.maybe).length;
      html += '<div class="field"><select id="fSerie" class="f" aria-label="Série"><option value="">Toutes les séries · il manque ' + left.reduce((a, b) => a + b, 0) + ' cartes</option>' +
        ser.map((s, i) => '<option value="' + i + '"' + (FIND.serie === String(i) ? ' selected' : '') + '>' + esc(s.nom) + ' · ' + (left[i] ? 'manque ' + left[i] : 'complète') + '</option>').join('') + '</select></div>' +
        '<button id="fAlbum">Voir ces cartes en images</button>' +
        '<p class="small muted">Une même carte peut avoir plusieurs lieux.' + (nMaybe ? ' En violet : ' + nMaybe + ' à vérifier, tu l’as peut-être déjà.' : '') + '</p>';
    } else html += '<label class="small"><input type="checkbox" id="fSkip"' + (FIND.skipDone ? ' checked' : '') + (FIND.picked ? ' disabled' : '') + '> ignorer ceux situés dans ce que j’ai marqué fait</label>';
    html += '<div class="verdict ' + (t.length ? 'ko' : 'ok') + '">' + (t.length ? t.length + (t.length > 1 ? ' lieux' : ' lieu') + ' où chercher' : (isCards() ? 'Aucune carte à chercher ici' : 'Aucun lieu : tout est couvert par ce que tu as marqué fait')) + '</div>';
    if (t.length) html += '<div class="flist">' + groupByRegion(t).map(([r, its]) =>
      '<button class="fzone" data-ids="' + its.map(i => i.id).join(' ') + '">' + esc(r) + ' <span class="muted">× ' + its.length + '</span></button>').join('') + '</div>';
    if (named.length) {
      const q = FIND.q.toLowerCase();
      html += '<details class="cgroup"' + (FIND.picked || FIND.q ? ' open' : '') + '><summary>Choisir par nom' + (FIND.picked ? ' · ' + FIND.picked.size + ' choisi' + (FIND.picked.size > 1 ? 's' : '') : '') + '</summary>' +
        '<p class="small muted">Si le jeu te dit lesquels il te manque, coche-les : seuls leurs lieux s’affichent.</p>' +
        '<input type="search" id="fQ" placeholder="Filtrer les noms…" value="' + esc(FIND.q) + '">' +
        '<div class="fnames">' + named.filter(i => !q || i.n.toLowerCase().includes(q)).sort((a, b) => a.n.localeCompare(b.n, 'fr')).slice(0, 200).map(i =>
          '<label class="small"><input type="checkbox" data-pick="' + i.id + '"' + (FIND.picked && FIND.picked.has(i.id) ? ' checked' : '') + '> ' + esc(i.n) + (S.found[i.id] > 0 ? ' <span class="muted">(trouvé)</span>' : '') + '</label>').join('') + '</div>' +
        (FIND.picked ? '<button id="fAll" class="ghost">Revenir à tous les objets</button>' : '') + '</details>';
    }
    const fc = all.filter(i => isEmpty(i) || (!isCards() && S.found[i.id] > 0)).length; // les cartes se remettent depuis l'album
    if (fc) html += '<p class="small muted">' + fc + (fc > 1 ? ' lieux retirés' : ' lieu retiré') + (isCards() ? ' (rien ici)' : '') + '. <button id="fReset" class="ghost">Les remettre</button></p>';
  }
  p.innerHTML = html;
  $('#fKind').onchange = e => { FIND.kinds = e.target.value ? e.target.value.split(',') : null; FIND.picked = null; FIND.q = ''; FIND.serie = ''; FIND.focus = null; renderPanel(); findRefresh(); };
  const se = $('#fSerie'); if (se) se.onchange = () => { FIND.serie = se.value; FIND.focus = null; FIND.picked = null; FIND.q = ''; renderPanel(); findRefresh(); };
  const ab = $('#fAlbum'); if (ab) ab.onclick = () => { AL.serie = FIND.serie; AL.vue = 'todo'; AL.q = ''; $('#alQ').value = ''; albumGrid(); setTab('cartes'); };
  const sk = $('#fSkip'); if (sk) sk.onchange = () => { FIND.skipDone = sk.checked; renderPanel(); findRefresh(); };
  p.querySelectorAll('.fzone').forEach(b => b.onclick = () => {
    const pts = b.dataset.ids.split(' ').map(id => findPos(CO.byId.get(id)));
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
  const fz = $('#fReset'); if (fz) fz.onclick = () => { CO.items.filter(inKinds).forEach(i => { if (!isCards() && S.found[i.id] > 0) S.found[i.id] = -Date.now(); if (isEmpty(i)) S.found['vide:' + i.id] = -Date.now(); }); save(); renderPanel(); findRefresh(); };
  return true;
}
function groupByRegion(items) {
  const g = {}; items.forEach(i => { const r = regionAt(i.x, i.y); (g[r] = g[r] || []).push(i); });
  return Object.entries(g).sort((a, b) => b[1].length - a[1].length);
}

/* ---------- emplacements sur la carte ---------- */
const findPos = i => [i.y, i.x];
/* point à trouver le plus proche d'un toucher, à portée de doigt */
function findNear(pt) {
  let best = null, d = TOUCH ? 26 : 14;
  for (const i of findTargets()) { const k = map.latLngToContainerPoint(findPos(i)).distanceTo(pt); if (k < d) { d = k; best = i; } }
  return best;
}
/* « Rien ici » : lieu visité sans rien y trouver. Le point disparaît, la carte reste à trouver. */
const isEmpty = i => S.found['vide:' + i.id] > 0;
function setEmpty(i, on) { S.found['vide:' + i.id] = on ? Date.now() : -Date.now(); save(); findRefresh(); renderPanel(); }
/* photo prise en jeu par la communauté et indice écrit */
const shotUrl = i => i.shot ? CO.shotBase + i.shot : '';
const shotHtml = i => i.shot ? '<button class="shot" aria-label="Agrandir la photo du lieu"><img src="' + esc(shotUrl(i)) + '" alt="Photo du lieu" width="320" height="180"></button>' : '';
const descHtml = i => (i.desc ? '<p class="hint">' + esc(i.desc) + '</p>' + (/étage/i.test(i.desc) ? '<p class="small muted">Étages souvent comptés à l’américaine : le 1er est notre rez-de-chaussée.</p>' : '') : '') +
  (!i.desc && !i.shot ? '<p class="small muted">Ni photo ni indice pour ce lieu. Pense aux toits, aux étages et aux boîtes jaunes.</p>' : '');
function openShot(i) {
  const d = $('#shotDlg');
  d.innerHTML = '<button class="iconbtn close" aria-label="Fermer">' + ico('fermer') + '</button><img src="' + esc(shotUrl(i)) + '" alt="Photo du lieu">' + descHtml(i) + '<p class="small muted">Photo : Open GTA 6 Map (CC BY 4.0)</p>';
  d.onclick = e => { if (e.target === d || e.target.closest('.close')) d.close(); };
  d.showModal();
}
function findRefresh() {
  renderLayers();
  if (!findLayer) return;
  findLayer.clearLayers();
  if (mode !== 'search') return;
  for (const i of findTargets()) {
    const c = i.card && i.card.maybe ? '#a34dff' : '#ffb020';
    L.circleMarker(findPos(i), { renderer: findRenderer, radius: TOUCH ? 9 : 7, color: '#14131b', weight: 2, fillColor: c, fillOpacity: 1 })
      .on('click', e => { L.DomEvent.stop(e); openZone(i, findPos(i)); }).addTo(findLayer);
  }
}
function openZone(i, ll) {
  const d = document.createElement('div'), sl = i.card ? i.card.slots.filter(c => !cardFound(c)) : [];
  const several = sl.length > 1; // couleur inconnue : on demande laquelle
  d.className = 'zpop';
  d.innerHTML = shotHtml(i) + (sl.length === 1 ? '<img class="zimg" src="' + cardImg(sl[0]) + '" alt="" width="52" height="80">' : '') +
    '<div class="ztxt"><b>' + (sl.length === 1 ? esc(cardName(sl[0])) : i.card ? esc(i.card.label) : esc(kindLabel(i.k))) + '</b><div class="small muted">' + (i.card ? esc(i.card.serie) + '<br>' : '') + esc(regionAt(i.x, i.y)) + (!i.card && i.n && !kindLabel(i.k).startsWith(i.n) ? ' · ' + esc(i.n) : '') + '</div>' +
    (i.card && i.card.maybe && !i.card.alea ? '<div class="small">À vérifier : la carte exacte n’est pas connue ici, tu l’as peut-être déjà.</div>' : '') + '</div>' +
    '<div class="zdesc">' + descHtml(i) + '</div>' +
    (several ? '<div class="zwhich"><span class="small muted">Laquelle as-tu trouvée ?</span>' + sl.map((c, n) => '<button data-n="' + n + '">' + dot(c.col) + esc(c.col || c.who) + '</button>').join('') + '</div>' : '') +
    '<div class="zacts">' + (several || (i.card && !sl.length) ? '<button class="ok-btn">Retirer ce lieu</button>' : '<button class="ok-btn primary">Trouvé</button><button class="no-btn">Rien ici</button>') + '</div>';
  d.querySelectorAll('[data-n]').forEach(b => b.onclick = () => { map.closePopup(); markFound(sl[+b.dataset.n], i); });
  const sh = d.querySelector('.shot'), no = d.querySelector('.no-btn');
  if (sh) { sh.onclick = () => openShot(i); sh.firstChild.onerror = () => sh.remove(); }
  if (no) no.onclick = () => {
    map.closePopup(); setEmpty(i, true);
    toast('Point masqué, toujours à trouver', 'Annuler', () => setEmpty(i, false));
  };
  d.querySelector('.ok-btn').onclick = () => {
    map.closePopup();
    if (sl.length === 1) { markFound(sl[0]); return; } // retire aussi ses autres emplacements
    S.found[i.id] = Date.now(); save(); findRefresh(); renderPanel();
    toast('Lieu retiré', 'Annuler', () => { S.found[i.id] = -Date.now(); save(); findRefresh(); renderPanel(); });
  };
  L.popup({ maxWidth: 280, minWidth: 220, autoPanPaddingTopLeft: [10, 90], autoPanPaddingBottomRight: [10, 100] }).setLatLng(ll).setContent(d).openOn(map);
}
function collectRefresh() { findRefresh(); renderAlbum(); }
