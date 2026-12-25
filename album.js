'use strict';
/* Album des cartes à collectionner : une vignette par carte (série, joueur, couleur) d'après data/cartes.json.
   Marquer une carte trouvée retire toutes ses zones de la carte. S.found['carte:<clé>'] garde la date,
   positive = trouvée, négative = remise à trouver, comme pour les autres objets (synchro).
   Chargé avant app.js : uniquement des déclarations, tout s'exécute après albumInit(). */

const COUL = { bronze: '#c08457', argent: '#c5cbd6', or: '#e6b94d', rose: '#f08cb0', violet: '#9b6fd6', rouge: '#d64550', bleu: '#3f7fe0', 'bleu marine': '#41549f',
  'bleu clair': '#6cb8ea', turquoise: '#35bfb0', orange: '#ef8a3c', jaune: '#f0cf4a', vert: '#46b06b', bordeaux: '#8e3346', blanc: '#f4f4f4' };
let SLOTS = [];
const AL = { serie: '', vue: 'todo', q: '' };

function albumInit() {
  if (!CO.cards) { $('#album').innerHTML = '<header><h1>Mes cartes</h1></header><p class="empty">La liste des cartes n’a pas pu être chargée. Recharge la page.</p>'; return; }
  SLOTS = CO.cards.series.flatMap((s, si) => s.cartes.map(([who, col, st, img, key]) => ({ key, si, serie: s.nom, who, col, own: st === 1, maybe: st === 2, img, items: [], loose: [] })));
  CO.slotByKey = new Map(SLOTS.map(c => [c.key, c]));
  for (const i of CO.items) if (i.card) { // loose : lieu dont la couleur n'est pas connue, commun à plusieurs cartes
    i.card.slots = i.card.key ? [CO.slotByKey.get(i.card.key)].filter(Boolean) : SLOTS.filter(c => !c.own && c.si === i.card.s && c.who === i.card.label);
    i.card.slots.forEach(c => (i.card.key ? c.items : c.loose).push(i));
  }
  renderAlbum();
}

/* ---------- état des cartes ---------- */
function cardFound(c) {
  if (c.own) return true;
  const v = S.found && S.found['carte:' + c.key];
  return v !== undefined ? v > 0 : c.items.some(i => S.found && S.found[i.id] > 0);
}
function setCards(list, on) {
  const t = on ? Date.now() : -Date.now();
  list.forEach(c => { S.found['carte:' + c.key] = t; c.items.forEach(i => { S.found[i.id] = t; }); });
  save();
}
/* cartes restantes d'une série ; « flou » = cartes trouvées dont le nom est illisible (Delights) */
function cardsLeft(si) {
  const open = SLOTS.filter(c => c.si === si && !cardFound(c)), all = SLOTS.filter(c => c.si === si && c.maybe).length;
  const m = open.filter(c => c.maybe).length;
  return open.length - m + Math.min(m, all - (CO.cards.series[si].flou || 0));
}
const cardsTotals = () => { const total = SLOTS.length, left = CO.cards.series.reduce((a, s, i) => a + cardsLeft(i), 0); return { total, left, found: total - left }; };
const cardZones = c => [...c.items, ...c.loose].filter(i => !(S.found[i.id] > 0) && !isEmpty(i));
const cardImg = c => 'img/cartes/' + (c.img || c.si + '-dos') + '.webp?v=13';
const cardName = c => c.who + (c.col ? ' (' + c.col + ')' : '');
const dot = col => col ? '<i class="cdot" style="background:' + COUL[col] + '"></i>' : '';
const ico = n => '<svg aria-hidden="true"><use href="#i-' + n + '"/></svg>';

/* trouvée, avec retour en arrière dans le message */
function markFound(c, zone) { // zone : lieu sans couleur connue où elle a été trouvée, retiré avec elle
  if (zone) S.found[zone.id] = Date.now();
  setCards([c], true);
  if (FIND.focus === c.key) FIND.focus = null;
  albumDrop(c); afterCards();
  toast(cardName(c) + ' : trouvée', 'Annuler', () => { if (zone) S.found[zone.id] = -Date.now(); unmark(c); });
}
function unmark(c) { setCards([c], false); renderAlbum(); afterCards(); }
function afterCards() { findRefresh(); renderPanel(); renderProgress(); }

/* ---------- page de l'album ---------- */
function albumList() {
  const q = norm(AL.q);
  return SLOTS.filter(c => cardFound(c) === (AL.vue === 'found') && (AL.serie === '' || c.si === +AL.serie) && (!q || norm(c.who + ' ' + c.col + ' ' + c.serie).includes(q)));
}
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function albumHead() {
  const t = cardsTotals();
  $('#alCount').innerHTML = '<b>' + t.found + '</b> sur ' + t.total;
  $('#alBar').style.width = t.found / t.total * 100 + '%';
  $('#alTodo').textContent = 'À trouver · ' + t.left; $('#alFound').textContent = 'Trouvées · ' + t.found;
  $('#layCards').textContent = t.left;
  document.querySelectorAll('#alSeries [data-s]').forEach(b => { if (b.dataset.s !== '') { const n = cardsLeft(+b.dataset.s); b.querySelector('span').textContent = n || 'Complète'; b.classList.toggle('full', !n); } });
}
function renderAlbum() {
  if (!SLOTS.length) return;
  const box = $('#album');
  if (!$('#alGrid')) {
    box.innerHTML = '<header><div class="row"><h1>Mes cartes</h1><span id="alCount" class="count"></span></div><div class="bar"><i id="alBar"></i></div>' +
      '<div class="seg" role="group" aria-label="Cartes affichées"><button id="alTodo" data-vue="todo"></button><button id="alFound" data-vue="found"></button></div></header>' +
      '<div id="alSeries" aria-label="Séries"><button data-s="" class="all"><em>Toutes</em><span>les séries</span></button>' +
      CO.cards.series.map((s, i) => '<button data-s="' + i + '" title="' + esc(s.nom) + '" aria-label="' + esc(s.nom) + '"><img src="img/cartes/' + i + '-dos.webp?v=13" alt="" width="48" height="74"><span></span></button>').join('') + '</div>' +
      '<div class="alsearch"><input type="search" id="alQ" placeholder="Chercher un nom, une couleur" aria-label="Chercher une carte"></div><div id="alGrid"></div>';
    box.querySelectorAll('[data-vue]').forEach(b => b.onclick = () => { AL.vue = b.dataset.vue; albumGrid(); });
    box.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { AL.serie = AL.serie === b.dataset.s ? '' : b.dataset.s; albumGrid(); });
    $('#alQ').oninput = e => { AL.q = e.target.value; albumGrid(); };
    $('#alGrid').onclick = e => {
      const c = e.target.closest('[data-key]'); if (!c) return;
      const slot = CO.slotByKey.get(c.dataset.key);
      e.target.closest('.quick') ? markFound(slot) : openCard(slot);
    };
  }
  albumGrid();
}
function albumGrid() {
  document.querySelectorAll('#album [data-vue]').forEach(b => b.setAttribute('aria-pressed', b.dataset.vue === AL.vue));
  document.querySelectorAll('#alSeries [data-s]').forEach(b => b.setAttribute('aria-pressed', b.dataset.s === AL.serie));
  const strip = $('#alSeries'), chip = strip.querySelector('[aria-pressed=true]'); // la série choisie reste visible dans la bande
  if (chip) strip.scrollTo({ left: chip.offsetLeft - strip.offsetLeft - strip.clientWidth / 2 + 24, behavior: 'smooth' });
  const list = albumList(), g = {};
  list.forEach(c => (g[c.si] = g[c.si] || []).push(c));
  $('#alGrid').innerHTML = Object.keys(g).map(si => '<section class="serie" data-si="' + si + '"><h2>' + esc(CO.cards.series[si].nom) + ' <span class="muted">' + g[si].length + '</span></h2><div class="cards">' + g[si].map(tile).join('') + '</div></section>').join('') ||
    '<p class="empty">' + (AL.q ? 'Aucune carte ne correspond à « ' + esc(AL.q) + ' ».' : AL.vue === 'todo' ? 'Il ne te manque plus aucune carte ici.' : 'Aucune carte trouvée dans cette série pour l’instant.') + '</p>';
  albumHead();
}
function tile(c) {
  const f = cardFound(c);
  return '<article class="card' + (c.img ? '' : ' dos') + '" data-key="' + esc(c.key) + '">' +
    '<button class="open" aria-label="' + esc(cardName(c)) + '"><img loading="lazy" width="240" height="372" src="' + cardImg(c) + '" alt="">' + (c.maybe && !f ? '<span class="flag">À vérifier</span>' : '') +
    '<span class="nm">' + esc(c.who) + '</span><span class="cl">' + (c.col ? dot(c.col) + c.col[0].toUpperCase() + c.col.slice(1) : '&nbsp;') + '</span></button>' +
    (f ? '' : '<button class="quick" aria-label="Marquer trouvée : ' + esc(cardName(c)) + '" title="Je l’ai trouvée">' + ico('ok') + '</button>') + '</article>';
}
function albumDrop(c) { // la vignette s'efface sans recharger la grille
  const el = [...document.querySelectorAll('#alGrid .card')].find(e => e.dataset.key === c.key);
  if (!el || AL.vue !== 'todo') { renderAlbum(); return; }
  albumHead(); el.classList.add('gone');
  setTimeout(() => {
    if (!el.isConnected) return;
    const sec = el.closest('.serie'); el.remove();
    const n = sec.querySelectorAll('.card').length;
    if (n) sec.querySelector('h2 .muted').textContent = n; else albumGrid();
  }, 220);
}

/* ---------- fiche d'une carte ---------- */
function openCard(c) {
  const d = $('#cardDlg'), f = cardFound(c), z = f ? [] : cardZones(c), sure = z.filter(i => !i.card.maybe).length;
  const seen = f ? [] : [...c.items, ...c.loose].filter(isEmpty); // visités sans rien trouver
  d.innerHTML = '<button class="iconbtn close" aria-label="Fermer">' + ico('fermer') + '</button>' +
    '<img class="' + (c.img ? '' : 'dos') + '" src="' + cardImg(c) + '" width="240" height="372" alt="' + esc(c.img ? 'Carte ' + c.who : 'Dos des cartes ' + c.serie) + '">' +
    '<div class="txt"><p class="muted">' + esc(c.serie) + '</p><h2>' + esc(c.who) + '</h2>' + (c.col ? '<p class="cl">' + dot(c.col) + 'Couleur : ' + c.col + '</p>' : '') +
    (c.img ? (c.col ? '<p class="small muted">Sur l’image, la couleur peut être celle d’une autre version.</p>' : '') : '<p class="small muted">Pas encore d’image de cette carte : voici le dos de la série.</p>') +
    (f ? '<p class="small">' + (c.own ? 'Déjà trouvée d’après ta vidéo.' : 'Marquée trouvée.') + '</p>' :
      (c.maybe ? '<p class="small">Nom illisible sur ta vidéo : tu l’as peut-être déjà.</p>' : '') +
      (z.length ? '<p class="small">' + (z.length > 1 ? z.length + ' lieux possibles : ' : 'À chercher ici : ') + groupByRegion(z).map(([r, i]) => esc(r) + (i.length > 1 ? ' × ' + i.length : '')).join(', ') + '.' + (sure ? '' : ' À vérifier : la version exacte n’y est pas connue.') + '</p>' : '<p class="small">' + (seen.length ? 'Rien trouvé aux lieux connus.' : 'Aucun lieu connu pour l’instant.') + '</p>')) +
    '</div>' + (z.length || seen.length ? '<div class="places">' + z.map((i, n) => '<button data-p="' + n + '">' + (i.shot ? '<img loading="lazy" src="' + esc(shotUrl(i)) + '" alt="" width="96" height="54">' : '') + '<span><b>' + esc(regionAt(i.x, i.y)) + '</b><small>' + esc(i.desc || (i.shot ? 'Voir la photo sur la carte' : 'Ni photo ni indice')) + '</small></span></button>').join('') +
      (seen.length ? '<button class="again">Remettre ' + (seen.length > 1 ? 'les ' + seen.length + ' lieux visités' : 'le lieu visité') + '</button>' : '') + '</div>' : '') +
    '<div class="acts">' +
    (f ? (c.own ? '' : '<button class="undo">Remettre à trouver</button>') : '<button class="primary found">Je l’ai trouvée</button>' + (z.length ? '<button class="see">Voir sur la carte</button>' : '')) + '</div>';
  const on = (s, fn) => { const b = d.querySelector(s); if (b) b.onclick = () => { d.close(); fn && fn(); }; };
  on('.close'); on('.found', () => markFound(c)); on('.undo', () => unmark(c)); on('.see', () => focusCard(c));
  on('.again', () => { seen.forEach(i => { S.found['vide:' + i.id] = -Date.now(); }); save(); afterCards(); openCard(c); });
  d.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { d.close(); focusCard(c, z[+b.dataset.p]); });
  d.onclick = e => { if (e.target === d) d.close(); };
  d.showModal();
}
function focusCard(c, i) { // la carte n'affiche plus que les zones de cette carte
  FIND.kinds = ['card']; FIND.picked = null; FIND.q = ''; FIND.serie = ''; FIND.focus = c.key;
  setTab('carte'); setMode('search');
  if (i) { map.setView(findPos(i), 0, { animate: false }); openZone(i, findPos(i)); return; }
  const pts = cardZones(c).map(findPos);
  if (pts.length) map.flyToBounds(L.latLngBounds(pts).pad(.35), { maxZoom: 0, duration: .7 });
}

/* ---------- couches de la carte et bandeau de recherche ---------- */
function renderLayers() {
  const cur = mode === 'search' ? (isCards() ? 'cartes' : 'objets') : 'lieux';
  document.querySelectorAll('[data-layer]').forEach(b => b.setAttribute('aria-pressed', b.dataset.layer === cur));
  const bar = $('#findbar'), c = FIND.focus && CO && CO.slotByKey && CO.slotByKey.get(FIND.focus);
  if (mode !== 'search' || !CO) { bar.innerHTML = ''; return; }
  if (c) {
    const n = cardZones(c).length;
    bar.innerHTML = '<button class="fb-card" aria-label="Voir la fiche"><img src="' + cardImg(c) + '" alt="" width="36" height="56"><span><b>' + esc(cardName(c)) + '</b><small>' + n + (n > 1 ? ' lieux' : ' lieu') + '</small></span></button>' +
      '<button class="primary">Trouvée</button><button class="iconbtn" aria-label="Revenir à toutes les cartes">' + ico('fermer') + '</button>';
    const [a, b, x] = bar.querySelectorAll('button');
    a.onclick = () => openCard(c); b.onclick = () => markFound(c); x.onclick = () => { FIND.focus = null; renderPanel(); findRefresh(); };
    return;
  }
  const n = findTargets().length;
  const what = !FIND.kinds ? 'Choisis ce que tu cherches' : isCards() ? (FIND.serie === '' ? 'Toutes les séries' : CO.cards.series[FIND.serie].nom) : (findOptions().find(o => o.v === FIND.kinds.join(',')) || { label: kindLabel(FIND.kinds[0]) }).label;
  bar.innerHTML = '<button class="fb-all"><span><b>' + esc(what) + '</b><small>' + (FIND.kinds ? n + (n > 1 ? ' lieux' : ' lieu') + ' où chercher' : 'Cartes, magazines, flamingos…') + '</small></span>' + ico('filtre') + '</button>';
  bar.firstChild.onclick = () => { setTab('carte'); openSheet(); };
}
function showCards() {
  FIND.kinds = ['card']; FIND.picked = null; FIND.q = ''; FIND.focus = null;
  setMode('search');
}
