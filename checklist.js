'use strict';
/* Checklist globale du 100 % : objectifs du jeu (missions, recel, collections…), compteurs à mettre à jour
   depuis le menu Progression du jeu, remplis automatiquement par la Fouille quand l'objectif est sur la carte.
   Chargé avant app.js : uniquement des déclarations, tout s'exécute après checklistInit(). */

let CK = null;
const ckOpen = new Set();

async function checklistInit() {
  try {
    CK = await fetch('data/checklist.json').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
    S.check = S.check || {}; S.checkTarget = S.checkTarget || {};
    renderProgress();
  } catch (e) { console.warn(e); toast('Checklist indisponible : ' + e.message); }
}

const ckTarget = it => it.unit === 'bool' ? 1 : (S.checkTarget && S.checkTarget[it.id]) || it.req;
function ckAuto(it) {
  if (!it.kinds || typeof CO === 'undefined' || !CO) return 0;
  let n = 0; for (const i of CO.items) if (it.kinds.includes(i.k) && S.found[i.id]) n++;
  return n;
}
function ckValue(it) {
  const man = (S.check && S.check[it.id]) || 0;
  return it.unit === 'bool' ? (man ? 1 : 0) : Math.max(man, ckAuto(it));
}
function checklistStats() {
  if (!CK) return { done: 0, total: 0, pct: 0 };
  let done = 0, sum = 0;
  for (const it of CK.items) { const r = Math.min(1, ckValue(it) / ckTarget(it)); sum += r; if (r >= 1) done++; }
  return { done, total: CK.items.length, pct: Math.floor(sum / CK.items.length * 1000) / 10 };
}
const money = n => fr(Math.round(n)) + ' $';

function renderChecklist() {
  const box = $('#checkSec'); if (!box || !CK) return;
  if (box.contains(document.activeElement) && document.activeElement.matches('input')) return; // ne pas effacer une saisie en cours
  const st = checklistStats();
  const rows = CK.groups.map(g => {
    const its = CK.items.filter(i => i.g === g.key); if (!its.length) return '';
    const gd = its.filter(i => ckValue(i) >= ckTarget(i)).length;
    return '<details class="cgroup" data-g="' + g.key + '"' + (ckOpen.has(g.key) ? ' open' : '') + '><summary>' + esc(g.name) +
      ' <span class="muted">' + gd + ' / ' + its.length + (gd === its.length ? ' ✓' : '') + '</span></summary>' + its.map(ckRow).join('') + '</details>';
  }).join('');
  box.innerHTML = '<details id="ckMain"' + (ckOpen.has('_main') ? ' open' : '') + '><summary class="ck-head"><span>📋 Checklist du 100 %</span><span class="muted">' + st.done + ' / ' + st.total + ' · ' + st.pct + ' %</span></summary>' +
    '<p class="small muted">Mets les compteurs à jour depuis le menu Progression du jeu. Les objectifs marqués 🔍 avancent aussi tout seuls avec la Fouille. Touche un objectif pour le corriger si ton jeu affiche autre chose.</p>' +
    rows + '</details>';
  box.querySelectorAll('details').forEach(d => d.addEventListener('toggle', () => { const k = d.id === 'ckMain' ? '_main' : d.dataset.g; d.open ? ckOpen.add(k) : ckOpen.delete(k); }));
  box.querySelectorAll('[data-ck]').forEach(el => {
    const it = CK.items.find(i => i.id === el.dataset.ck);
    const set = v => { S.check[it.id] = Math.max(0, v); save(); renderProgress(); };
    el.querySelectorAll('[data-step]').forEach(b => b.onclick = () => set(((S.check[it.id] || 0) || ckValue(it)) + +b.dataset.step));
    const inp = el.querySelector('input[type=number]');
    if (inp) inp.onchange = () => { inp.blur(); set(+inp.value || 0); };
    const cb = el.querySelector('input[type=checkbox]'); if (cb) cb.onchange = () => set(cb.checked ? 1 : 0);
    const rq = el.querySelector('.ck-req');
    if (rq) rq.onclick = () => {
      const v = prompt('Objectif pour « ' + it.name + ' » (valeur du guide : ' + (it.unit === 'money' ? money(it.req) : it.req) + ') :', ckTarget(it));
      if (v == null) return; const n = Math.round(+String(v).replace(/[^\d]/g, ''));
      if (n > 0) { if (n === it.req) delete S.checkTarget[it.id]; else S.checkTarget[it.id] = n; save(); renderProgress(); }
    };
  });
}
function ckRow(it) {
  const v = ckValue(it), t = ckTarget(it), done = v >= t, auto = ckAuto(it), man = S.check[it.id] || 0;
  const p = Math.min(100, Math.round(v / t * 100));
  let ctl;
  if (it.unit === 'bool') ctl = '<label class="small"><input type="checkbox"' + (done ? ' checked' : '') + '> terminé</label>';
  else if (it.unit === 'money') ctl = '<input type="number" min="0" step="1000" inputmode="numeric" value="' + man + '" aria-label="Montant recelé"><span class="small muted">$</span>';
  else ctl = '<button data-step="-1" aria-label="moins">−</button><input type="number" min="0" inputmode="numeric" value="' + v + '" aria-label="Valeur actuelle"><button data-step="1" aria-label="plus">+</button>';
  const val = it.unit === 'bool' ? '' : (it.unit === 'money' ? money(v) : fr(v)) + ' / <button class="ck-req" title="Modifier l’objectif">' + (it.unit === 'money' ? money(t) : fr(t)) + '</button>' + (it.total && it.unit !== 'money' ? '<span class="muted"> sur ' + it.total + '</span>' : '');
  return '<div class="ck' + (done ? ' done' : '') + '" data-ck="' + it.id + '">' +
    '<div class="ck-t"><span class="ck-n">' + (done ? '✅ ' : '') + esc(it.name) + (it.kinds ? ' <span title="Avance avec la Fouille">🔍</span>' : '') + '</span><span class="ck-v">' + val + '</span></div>' +
    (it.unit === 'bool' ? '' : '<div class="bar ck-bar"><i style="width:' + p + '%"></i></div>') +
    '<div class="ck-c">' + ctl + '</div>' +
    (auto && auto > man ? '<div class="small muted">dont ' + auto + ' trouvé' + (auto > 1 ? 's' : '') + ' avec la Fouille</div>' : '') +
    (it.note ? '<div class="small muted">' + esc(it.note) + '</div>' : '') + '</div>';
}
