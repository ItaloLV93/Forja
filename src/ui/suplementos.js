// Suplementos: tarjeta compacta en Hoy (checklist del día) y configuración en Perfil. Solo modo personal.
import { esc } from './html.js';
import { addDays } from '../lib/dates.js';
import { racha, resumen, VITAMINAS, AVISO_DOSIS, MAX_VECES, cantidadPeriodo, textoCantidad } from '../lib/suplementos.js';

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

// "35 g por semana" bajo cada suplemento con dosis numérica (es lo que aparece en la lista de compras).
const textoSemana = (s) => { const c = cantidadPeriodo(s, 7); return c ? `<span class="supl-sem muted">${esc(textoCantidad(c.total, c.unidad))} por semana</span>` : ''; };

export function configHtml(items) {
  const nombres = new Set(items.map((s) => s.nombre.toLowerCase()));
  const faltan = VITAMINAS.filter((v) => !nombres.has(v.nombre.toLowerCase()));
  return `<section class="card supl-config" id="supl-config"><h2>Suplementos</h2>
    <p class="muted">${esc(NOTA)}</p>
    <ul class="supl-cfg-lista" id="supl-cfg-lista">${items.map((s) => `<li class="supl-cfg-item" data-id="${esc(s.id)}">
      <span class="supl-nombre">${esc(s.nombre)}${s.dosis ? ` <span class="muted">${esc(s.dosis)}${s.veces > 1 ? ` × ${s.veces} al día` : ''}</span>` : ''}${textoSemana(s)}</span>
      <button class="link" type="button" data-accion="editar" data-id="${esc(s.id)}" aria-label="Editar ${esc(s.nombre)}">Editar</button>
      <button class="link" type="button" data-accion="quitar" data-id="${esc(s.id)}" aria-label="Quitar ${esc(s.nombre)}">Quitar</button></li>`).join('')}</ul>
    ${faltan.length ? `<div class="supl-vit" id="supl-vit"><h3>Agregar vitaminas</h3>
      <div class="chips">${faltan.map((v) => `<button type="button" class="chip" data-vitamina="${esc(v.nombre)}">+ ${esc(v.nombre)}</button>`).join('')}</div>
      <p class="muted">Se agregan con ${esc(VITAMINAS[1].dosis)} al día como valor neutral. Cámbialo a tu dosis. ${esc(AVISO_DOSIS)}</p></div>` : ''}
    <form id="supl-form" novalidate>
      <div class="field"><label for="supl-nombre">Nombre (p. ej. Creatina)</label><input id="supl-nombre" maxlength="40" autocomplete="off"></div>
      <div class="field"><label for="supl-dosis">Dosis (p. ej. 5 g o 1 cápsula)</label><input id="supl-dosis" maxlength="40" autocomplete="off"></div>
      <div class="field"><label for="supl-veces">Veces al día</label><select id="supl-veces">${Array.from({ length: MAX_VECES }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('')}</select></div>
      <p class="muted supl-aviso">Con número y unidad (g, mg, ml, cápsulas, comprimidos) la lista de compras calcula cuánto necesitas en la semana. ${esc(AVISO_DOSIS)}</p>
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
    const veces = form.querySelector('#supl-veces');
    const salirEdicion = () => { editando = null; form.reset(); form.querySelector('#supl-guardar').textContent = 'Agregar suplemento'; form.querySelector('#supl-cancelar').hidden = true; };
    form.querySelector('#supl-cancelar').addEventListener('click', salirEdicion);
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      err.textContent = '';
      try {
        await api.supplements.save({ ...(editando ? { id: editando } : {}), nombre: nombre.value, dosis: dosis.value, veces: Number(veces.value) });
        items = await api.supplements.list();
        pintar();
        slot.querySelector('#supl-nombre').focus();
      } catch (e) { err.textContent = e && e.message ? e.message : 'No se pudo guardar.'; }
    });
    const vit = slot.querySelector('#supl-vit');
    if (vit) vit.addEventListener('click', async (ev) => {
      const b = ev.target.closest('button[data-vitamina]');
      if (!b) return;
      const v = VITAMINAS.find((x) => x.nombre === b.dataset.vitamina);
      if (!v) return;
      err.textContent = '';
      b.disabled = true;
      try { await api.supplements.save({ nombre: v.nombre, dosis: v.dosis }); items = await api.supplements.list(); pintar(); } catch (e) { b.disabled = false; err.textContent = e && e.message ? e.message : 'No se pudo agregar.'; }
    });
    slot.querySelector('#supl-cfg-lista').addEventListener('click', async (ev) => {
      const b = ev.target.closest('button[data-accion]');
      if (!b) return;
      const s = items.find((x) => x.id === b.dataset.id);
      if (!s) return;
      if (b.dataset.accion === 'editar') {
        editando = s.id; nombre.value = s.nombre; dosis.value = s.dosis || ''; veces.value = String(s.veces || 1);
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
