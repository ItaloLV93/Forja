// Suplementos: tarjeta compacta en Hoy (checklist del día) y configuración en Perfil. Solo modo personal.
import { esc } from './html.js';
import { addDays } from '../lib/dates.js';
import { racha, resumen } from '../lib/suplementos.js';

const NOTA = 'Es solo un recordatorio: no suma macros. Si registras la proteína en polvo como alimento, se cuenta en el diario.';
const txtRacha = (n) => (n > 0 ? `Racha: ${n} ${n === 1 ? 'día' : 'días'}` : 'Sin racha aún');

export function checklistHtml({ items, tomados, rachaN }) {
  const set = new Set(tomados || []);
  const r = resumen({ x: [...set] }, items, 'x');
  return `<div class="comida-head"><h2>Suplementos</h2><span class="muted" id="supl-res">${r.tomados} de ${r.total} · ${esc(txtRacha(rachaN))}</span></div>
    <ul class="supl-lista">${items.map((s) => `<li><label class="supl-item"><input type="checkbox" data-id="${esc(s.id)}"${set.has(s.id) ? ' checked' : ''}>
      <span class="supl-nombre">${esc(s.nombre)}</span>${s.dosis ? `<span class="muted supl-dosis">${esc(s.dosis)}</span>` : ''}</label></li>`).join('')}</ul>
    <p class="muted supl-nota">${esc(NOTA)}</p>
    <p class="err" id="supl-err" role="alert"></p>`;
}

export function mountSuplementosHoy(card, { api, dia, hoy, alive = () => true }) {
  if (!card || !api.local || !api.supplements) return;
  const desde = addDays(hoy, -400);
  let items = [];
  let reg = {};
  const pintar = () => {
    if (!items.length) { card.hidden = true; card.innerHTML = ''; return; }
    card.innerHTML = checklistHtml({ items, tomados: reg[dia], rachaN: racha(reg, items, hoy) });
    card.hidden = false;
  };
  card.addEventListener('change', async (ev) => {
    const cb = ev.target.closest('input[type=checkbox][data-id]');
    if (!cb) return;
    const id = cb.dataset.id;
    const tomado = cb.checked;
    cb.disabled = true;
    try {
      await api.supplements.marcar(dia, id, tomado);
      if (!alive()) return;
      const l = new Set(reg[dia] || []);
      if (tomado) l.add(id); else l.delete(id);
      if (l.size) reg = { ...reg, [dia]: [...l] }; else { reg = { ...reg }; delete reg[dia]; }
      pintar();
    } catch (e) {
      if (!alive()) return;
      cb.checked = !tomado;
      cb.disabled = false;
      const p = card.querySelector('#supl-err');
      if (p) p.textContent = e && e.message ? e.message : 'No se pudo guardar.';
    }
  });
  Promise.all([api.supplements.list(), api.supplements.registro(desde, dia > hoy ? dia : hoy)]).then(([l, r]) => {
    if (!alive()) return;
    items = l || [];
    reg = r || {};
    pintar();
  }).catch(() => { /* sin la tarjeta la vista sigue funcionando */ });
}

export function configHtml(items) {
  return `<section class="card supl-config" id="supl-config"><h2>Suplementos</h2>
    <p class="muted">${esc(NOTA)}</p>
    <ul class="supl-cfg-lista" id="supl-cfg-lista">${items.map((s) => `<li class="supl-cfg-item" data-id="${esc(s.id)}">
      <span class="supl-nombre">${esc(s.nombre)}${s.dosis ? ` <span class="muted">${esc(s.dosis)}</span>` : ''}</span>
      <button class="link" type="button" data-accion="editar" data-id="${esc(s.id)}" aria-label="Editar ${esc(s.nombre)}">Editar</button>
      <button class="link" type="button" data-accion="quitar" data-id="${esc(s.id)}" aria-label="Quitar ${esc(s.nombre)}">Quitar</button></li>`).join('')}</ul>
    <form id="supl-form" novalidate>
      <div class="field"><label for="supl-nombre">Nombre (p. ej. Creatina)</label><input id="supl-nombre" maxlength="40" autocomplete="off"></div>
      <div class="field"><label for="supl-dosis">Dosis (p. ej. 5 g)</label><input id="supl-dosis" maxlength="40" autocomplete="off"></div>
      <button class="btn" type="submit" id="supl-guardar">Agregar suplemento</button>
      <button class="link" type="button" id="supl-cancelar" hidden>Cancelar edición</button>
    </form>
    <p class="err" id="supl-cfg-err" role="alert"></p></section>`;
}

export function mountSuplementosPerfil(el, { api }) {
  if (!api.local || !api.supplements) return;
  el.insertAdjacentHTML('beforeend', '<div id="supl-slot"></div>');
  const slot = el.querySelector('#supl-slot');
  let items = [];
  let editando = null;
  const pintar = () => {
    slot.innerHTML = configHtml(items);
    const form = slot.querySelector('#supl-form');
    const err = slot.querySelector('#supl-cfg-err');
    const nombre = form.querySelector('#supl-nombre');
    const dosis = form.querySelector('#supl-dosis');
    const salirEdicion = () => { editando = null; form.reset(); form.querySelector('#supl-guardar').textContent = 'Agregar suplemento'; form.querySelector('#supl-cancelar').hidden = true; };
    form.querySelector('#supl-cancelar').addEventListener('click', salirEdicion);
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      err.textContent = '';
      try {
        await api.supplements.save({ ...(editando ? { id: editando } : {}), nombre: nombre.value, dosis: dosis.value });
        items = await api.supplements.list();
        pintar();
        slot.querySelector('#supl-nombre').focus();
      } catch (e) { err.textContent = e && e.message ? e.message : 'No se pudo guardar.'; }
    });
    slot.querySelector('#supl-cfg-lista').addEventListener('click', async (ev) => {
      const b = ev.target.closest('button[data-accion]');
      if (!b) return;
      const s = items.find((x) => x.id === b.dataset.id);
      if (!s) return;
      if (b.dataset.accion === 'editar') {
        editando = s.id; nombre.value = s.nombre; dosis.value = s.dosis || '';
        form.querySelector('#supl-guardar').textContent = 'Guardar cambios';
        form.querySelector('#supl-cancelar').hidden = false;
        nombre.focus();
      } else {
        try { await api.supplements.remove(s.id); items = await api.supplements.list(); pintar(); } catch (e) { err.textContent = e && e.message ? e.message : 'No se pudo quitar.'; }
      }
    });
  };
  api.supplements.list().then((l) => { items = l || []; pintar(); }).catch(() => { slot.remove(); });
}
