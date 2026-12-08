// Vista "Alimentos de mi plan" (#alimentos, solo modo personal): elegir con qué alimentos armar cada comida.
// Se muestra al terminar el onboarding y se reabre desde Plan. El borrador vive aquí y solo se guarda al tocar "Guardar".
import { esc, FLECHA_VOLVER } from './html.js';
import { state } from './state.js';
import { emojiPorNombre, emojiAlimento, emojiGrupo, emojiProducto } from './iconos.js';
import { COMIDAS_PLAN, IDS_COMIDA_PLAN, prefsVacias, mapaCatalogo } from '../lib/plan.js';
import { cargarCortes } from '../lib/cortes.js';
import { cargarProductos } from '../lib/productos.js';
import {
  GRUPOS_SEL, MAX_POR_COMIDA, construirChips, filtrarChips, seleccionInicial, guardarSeleccion, sugerirPorComida, textoCuenta,
} from '../lib/seleccion.js';

const NOMBRE = Object.fromEntries(COMIDAS_PLAN);
const TITULO = { desayuno: 'Desayuno', almuerzo: 'Almuerzo', once: 'Once', cena: 'Cena', snack: 'Snack' };
const MAX_VISIBLES = 80;

export const emojiChip = (c) => {
  if (c.fuente === 'producto') return emojiProducto(c.nombre);
  if (c.fuente === 'corte') return emojiPorNombre(c.nombre) || emojiGrupo(c.corte.grupo);
  return emojiPorNombre(c.nombre) || emojiAlimento(c.food);
};

export function chipHtml(c, activo) {
  const detalle = c.fuente === 'producto' ? [c.marca, c.contenido].filter(Boolean).join(' · ') : c.fuente === 'propio' ? 'propio' : '';
  return `<button type="button" class="chip sel-chip" data-key="${esc(c.key)}" aria-pressed="${activo ? 'true' : 'false'}">
    <span class="sel-emoji" aria-hidden="true">${emojiChip(c)}</span><span class="sel-nombre">${esc(c.nombre)}</span>${detalle ? `<span class="sel-detalle">${esc(detalle)}</span>` : ''}</button>`;
}

export function mountSeleccion(el, ctx) {
  const { api } = ctx;
  const alive = ctx.alive || (() => true);
  if (!api.local || !api.plan || !api.plan.setPrefs) {
    el.innerHTML = '<section class="msg"><h1>Alimentos de mi plan</h1><p>Esta sección está disponible en el modo personal de Forja.</p></section>';
    return;
  }
  const desde = (state.seleccion && state.seleccion.desde) || 'plan';
  const onboarding = desde === 'onboarding';
  const st = { comida: (state.seleccion && state.seleccion.comida) || 'desayuno', busqueda: '', abiertos: new Set(), chips: [], sel: {}, prefs: prefsVacias(), listo: false };
  for (const id of IDS_COMIDA_PLAN) st.sel[id] = new Set();

  el.innerHTML = `<section class="seleccion"><h1>Alimentos de mi plan</h1>
    ${onboarding ? '' : `<a class="volver" href="#plan">${FLECHA_VOLVER}<span>Volver al Plan</span></a>`}
    <div class="seg sel-tabs" role="tablist" aria-label="Comidas" id="sel-tabs"></div>
    <h2 id="sel-titulo"></h2>
    <p class="muted">Forja armará tus comidas solo con los alimentos seleccionados. La proteína va primero y los gramos salen de tus metas.</p>
    <div class="sel-herr">
      <label class="sr" for="sel-buscar">Buscar alimento</label>
      <input id="sel-buscar" type="search" autocomplete="off" placeholder="Buscar: posta negra, salmón, arroz, yogur…">
      <div class="sel-atajos"><button type="button" class="btn" id="sel-sugerir">Sugerir</button>
        <button type="button" class="btn" id="sel-copiar-btn">Copiar de otra</button>
        <button type="button" class="btn" id="sel-limpiar">Limpiar</button></div>
      <div class="sel-copiar" id="sel-copiar" hidden><label class="sr" for="sel-copiar-de">Copiar desde</label>
        <select id="sel-copiar-de">${COMIDAS_PLAN.map(([id, n]) => `<option value="${id}">${n}</option>`).join('')}</select>
        <button type="button" class="btn primary" id="sel-copiar-ok">Copiar</button></div>
    </div>
    <p class="err" id="sel-err" role="alert"></p>
    <div id="sel-grupos"><p class="muted">Cargando alimentos…</p></div>
    <div class="sel-barra"><span id="sel-resumen" class="sel-resumen" role="status"></span>
      <div class="sel-barra-btns">${onboarding ? '<button type="button" class="btn" id="sel-omitir">Omitir por ahora</button>' : ''}
        <button type="button" class="btn primary" id="sel-guardar">${onboarding ? 'Guardar y armar mi plan' : 'Guardar y armar plan'}</button></div></div>
  </section>`;
  const $ = (s) => el.querySelector(s);
  const err = (t) => { $('#sel-err').textContent = t || ''; };
  const total = () => IDS_COMIDA_PLAN.reduce((a, c) => a + st.sel[c].size, 0);

  function pintarTabs() {
    $('#sel-tabs').innerHTML = COMIDAS_PLAN.map(([id, n]) => `<button type="button" class="btn sel-tab" role="tab" data-comida="${id}" aria-selected="${id === st.comida}" aria-pressed="${id === st.comida}">${n}<b class="sel-n" data-n="${id}">${st.sel[id].size || ''}</b></button>`).join('');
    $('#sel-titulo').textContent = `Alimentos para ${TITULO[st.comida]}`;
  }
  function resumen() {
    for (const id of IDS_COMIDA_PLAN) { const n = $(`[data-n="${id}"]`); if (n) n.textContent = st.sel[id].size || ''; }
    const t = total();
    const hechas = IDS_COMIDA_PLAN.filter((c) => st.sel[c].size).length;
    $('#sel-resumen').textContent = t ? `${textoCuenta(st.sel[st.comida].size)} en ${NOMBRE[st.comida].toLowerCase()} · ${hechas} de 5 comidas con alimentos` : 'Aún no elegiste alimentos';
    for (const g of GRUPOS_SEL) {
      const b = $(`[data-todo="${g[0]}"]`);
      if (b) { const vis = visibles(g[0]); const todos = vis.length > 0 && vis.every((c) => st.sel[st.comida].has(c.key)); b.textContent = todos ? 'Quitar todo' : 'Seleccionar todo'; b.disabled = !vis.length; }
    }
  }
  const visibles = (g) => filtrarChips(st.chips, g, { busqueda: st.busqueda, seleccion: st.sel[st.comida], verTodos: st.abiertos.has(g) }).slice(0, MAX_VISIBLES);

  function pintarGrupos() {
    const sel = st.sel[st.comida];
    const q = st.busqueda.trim();
    let hay = false;
    const html = GRUPOS_SEL.map(([g, nombre]) => {
      const lista = visibles(g);
      const totalG = st.chips.filter((c) => c.grupo === g).length;
      if (q && !lista.length) return '';
      if (!q && !totalG) return '';
      hay = true;
      const resto = !q ? st.chips.filter((c) => c.grupo === g).length - filtrarChips(st.chips, g, { seleccion: sel }).length : 0;
      return `<section class="sel-grupo" data-grupo="${g}" aria-label="${esc(nombre)}">
        <div class="sel-grupo-head"><h3>${esc(nombre)}</h3><button type="button" class="link sel-todo" data-todo="${g}">Seleccionar todo</button></div>
        <div class="sel-chips">${lista.map((c) => chipHtml(c, sel.has(c.key))).join('')}</div>
        ${!q && (resto > 0 || st.abiertos.has(g)) ? `<button type="button" class="link sel-mas" data-mas="${g}">${st.abiertos.has(g) ? 'Ver menos' : `Ver más (${resto})`}</button>` : ''}</section>`;
    }).join('');
    $('#sel-grupos').innerHTML = hay ? html : '<p class="muted" id="sel-vacio">No hay alimentos que coincidan. Prueba con otra palabra.</p>';
    resumen();
  }
  const pintar = () => { pintarTabs(); pintarGrupos(); };

  $('#sel-tabs').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-comida]');
    if (!b) return;
    st.comida = b.dataset.comida; err('');
    pintar();
  });
  $('#sel-buscar').addEventListener('input', (ev) => { st.busqueda = ev.target.value; pintarGrupos(); });
  const raiz = $('.seleccion');
  raiz.addEventListener('click', async (ev) => {
    const t = ev.target.closest('button');
    if (!t || !st.listo) return;
    err('');
    const sel = st.sel[st.comida];
    if (t.dataset.key) {
      if (sel.has(t.dataset.key)) sel.delete(t.dataset.key);
      else if (sel.size >= MAX_POR_COMIDA) { err(`Puedes elegir hasta ${MAX_POR_COMIDA} alimentos por comida.`); return; } else sel.add(t.dataset.key);
      t.setAttribute('aria-pressed', sel.has(t.dataset.key) ? 'true' : 'false');
      resumen();
    } else if (t.dataset.todo) {
      const vis = visibles(t.dataset.todo);
      const todos = vis.every((c) => sel.has(c.key));
      for (const c of vis) {
        if (todos) sel.delete(c.key);
        else if (sel.size < MAX_POR_COMIDA) sel.add(c.key);
      }
      if (!todos && vis.some((c) => !sel.has(c.key))) err(`Puedes elegir hasta ${MAX_POR_COMIDA} alimentos por comida.`);
      pintarGrupos();
    } else if (t.dataset.mas) {
      const g = t.dataset.mas;
      if (st.abiertos.has(g)) st.abiertos.delete(g); else st.abiertos.add(g);
      pintarGrupos();
    } else if (t.id === 'sel-sugerir') {
      const sug = sugerirPorComida(mapaCatalogo(st.foods))[st.comida] || [];
      const porId = new Map(st.chips.filter((c) => c.id).map((c) => [c.id, c.key]));
      st.sel[st.comida] = new Set(sug.map((id) => porId.get(id)).filter(Boolean));
      pintar();
    } else if (t.id === 'sel-limpiar') {
      st.sel[st.comida] = new Set(); pintar();
    } else if (t.id === 'sel-copiar-btn') {
      $('#sel-copiar').hidden = !$('#sel-copiar').hidden;
    } else if (t.id === 'sel-copiar-ok') {
      const de = $('#sel-copiar-de').value;
      if (de === st.comida) { err('Elige otra comida para copiar.'); return; }
      st.sel[st.comida] = new Set([...st.sel[de]]);
      $('#sel-copiar').hidden = true; pintar();
    } else if (t.id === 'sel-omitir') {
      location.hash = 'hoy';
    } else if (t.id === 'sel-guardar') {
      if (!total()) { err('Elige al menos un alimento, o toca "Sugerir una selección".'); return; }
      t.disabled = true;
      try {
        const borrador = Object.fromEntries(IDS_COMIDA_PLAN.map((c) => [c, [...st.sel[c]]]));
        const prefs = await guardarSeleccion(api, st.chips, borrador, st.prefs);
        await api.plan.setPrefs(prefs);
        state.plan = { ...(state.plan || {}), tab: 'plan' };
        state.autogenerar = true;
        state.seleccion = null;
        location.hash = 'plan';
      } catch (e) {
        if (!alive()) return;
        t.disabled = false;
        err(e && e.message ? e.message : 'No se pudo guardar la selección.');
      }
    }
  });
  raiz.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && ev.target.id === 'sel-buscar') { ev.target.value = ''; st.busqueda = ''; pintarGrupos(); } });

  pintar();
  const ff = ctx.fetchFn ? { fetchFn: ctx.fetchFn } : {};
  Promise.all([
    api.foods.catalog(), api.plan.getPrefs ? api.plan.getPrefs().catch(() => null) : null,
    cargarCortes(ff).then((i) => i.map((x) => x.p)).catch(() => []), cargarProductos(ff).then((i) => i.map((x) => x.p)).catch(() => []),
  ]).then(([foods, prefs, cortes, productos]) => {
    if (!alive()) return;
    st.foods = foods || [];
    st.prefs = prefs || prefsVacias();
    st.chips = construirChips({ foods: st.foods, cortes, productos });
    st.sel = seleccionInicial(st.chips, st.prefs);
    st.listo = true;
    pintar();
  }).catch((e) => {
    if (!alive()) return;
    $('#sel-grupos').innerHTML = `<p class="err" role="alert">${esc(e && e.message ? e.message : 'No pudimos cargar los alimentos.')}</p>`;
  });
}
