// Hoja inferior "Variedad de alimentos" (modo personal): elegir alimentos por grupo, veces por semana y excluidos.
// El borrador vive aquí; solo se guarda (api.plan.setPrefs) al tocar "Guardar".
import { esc } from './html.js';
import {
  GRUPOS, MAX_FRECUENCIA, grupoDe, alimentoValido, sugerirSeleccion, textoResumenPrefs, prefsVacias,
} from '../lib/plan.js';

const MAX_VISIBLES = 60;
const norm = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const esPropio = (f) => typeof f.id === 'string' && f.id.startsWith('c-');

// Alimentos del catálogo que el generador puede usar, por grupo; propios y favoritos primero, luego por nombre.
export function alimentosPorGrupo(catalogo, favs = []) {
  const fav = new Set(favs);
  const out = Object.fromEntries(GRUPOS.map(([g]) => [g, []]));
  for (const f of (catalogo instanceof Map ? [...catalogo.values()] : catalogo || [])) if (alimentoValido(f)) out[grupoDe(f)].push(f);
  const rango = (f) => (esPropio(f) ? 0 : fav.has(f.id) ? 1 : 2);
  for (const g of Object.keys(out)) out[g].sort((a, b) => rango(a) - rango(b) || String(a.nombre).localeCompare(String(b.nombre), 'es') || (a.id < b.id ? -1 : 1));
  return out;
}

export function chipsHtml(lista, sel, { favs = [], busqueda = '' } = {}) {
  const q = norm(busqueda).trim();
  const fav = new Set(favs);
  const filtrada = q ? lista.filter((f) => norm(f.nombre).includes(q) || (f.sinonimos || []).some((s) => norm(s).includes(q))) : lista;
  if (!filtrada.length) return '<p class="muted var-vacio">No hay alimentos que coincidan.</p>';
  const visibles = filtrada.slice(0, MAX_VISIBLES);
  const marca = (f) => (esPropio(f) ? ' · propio' : fav.has(f.id) ? ' · favorito' : '');
  return `<div class="chips var-chips">${visibles.map((f) => `<button type="button" class="chip" data-alimento="${esc(f.id)}" aria-pressed="${sel.has(f.id) ? 'true' : 'false'}">${esc(f.nombre)}<span class="var-marca">${esc(marca(f))}</span></button>`).join('')}</div>${
    filtrada.length > visibles.length ? `<p class="muted">Se muestran ${visibles.length} de ${filtrada.length}. Escribe para acotar.</p>` : ''}`;
}

const textoFrec = (v) => (v == null ? 'Sin límite' : `${v} ${v === 1 ? 'vez' : 'veces'}`);

export function abrirVariedad({ el, api, catalogo, favs, prefs, onGuardar }) {
  const borrador = {
    seleccion: Object.fromEntries(Object.entries((prefs && prefs.seleccion) || {}).map(([g, l]) => [g, new Set(l)])),
    frecuencia: { ...((prefs && prefs.frecuencia) || {}) },
    excluidos: new Set((prefs && prefs.excluidos) || []),
  };
  const grupos = alimentosPorGrupo(catalogo, favs);
  const nombreDe = (id) => { const f = catalogo.get(id); return f ? f.nombre : id; };
  const abiertos = new Set();
  const busquedas = {};
  const selDe = (g) => borrador.seleccion[g] || (borrador.seleccion[g] = new Set());
  const total = () => GRUPOS.reduce((a, [g]) => a + selDe(g).size, 0);

  const cont = document.createElement('div');
  cont.id = 'var-raiz';
  cont.innerHTML = `<div class="backdrop" id="var-backdrop"></div>
    <aside class="sheet var-sheet" id="var-sheet" role="dialog" aria-modal="true" aria-labelledby="var-titulo">
      <div class="sheet-head"><h2 id="var-titulo" tabindex="-1">Variedad de alimentos</h2>
        <button type="button" class="btn icon" id="var-x" aria-label="Cerrar">×</button></div>
      <p class="muted">Elige qué alimentos puede usar "Completar semana". Si no eliges nada, se usan tus favoritos y lo más usado.</p>
      <p class="var-resumen" id="var-resumen" role="status"></p>
      <div class="plan-acciones var-atajos">
        <button type="button" class="btn" id="var-favs">Usar mis favoritos</button>
        <button type="button" class="btn" id="var-sugerir">Sugerir una selección equilibrada</button>
        <button type="button" class="btn" id="var-limpiar">Limpiar selección</button></div>
      <div class="var-grupos" id="var-grupos"></div>
      <section class="var-excl"><h3>Alimentos excluidos</h3>
        <p class="muted">Nunca se usan al completar la semana.</p>
        <label class="sr" for="var-excl-buscar">Buscar alimento para excluir</label>
        <input id="var-excl-buscar" type="search" autocomplete="off" placeholder="Buscar alimento para excluir">
        <div id="var-excl-res"></div><ul class="var-excl-lista" id="var-excl-lista"></ul></section>
      <p class="err" id="var-err" role="alert"></p>
      <div class="sheet-acciones"><button type="button" class="btn primary" id="var-guardar">Guardar</button>
        <button type="button" class="btn" id="var-cancelar">Cancelar</button></div>
    </aside>`;
  el.appendChild(cont);
  const $ = (s) => cont.querySelector(s);
  const cerrar = () => { cont.remove(); };

  function resumen() {
    const sel = Object.fromEntries(GRUPOS.map(([g]) => [g, [...selDe(g)]]));
    $('#var-resumen').textContent = textoResumenPrefs({ seleccion: sel });
    for (const [g] of GRUPOS) {
      const c = $(`[data-cuenta="${g}"]`);
      if (c) c.textContent = `${selDe(g).size} de ${grupos[g].length}`;
    }
  }
  function pintarChips(g) {
    const box = $(`[data-chips="${g}"]`);
    if (box) box.innerHTML = chipsHtml(grupos[g], selDe(g), { favs, busqueda: busquedas[g] || '' });
  }
  function pintarFrec(g) {
    const v = borrador.frecuencia[g] == null ? null : borrador.frecuencia[g];
    const t = $(`[data-frec-valor="${g}"]`);
    if (t) t.textContent = textoFrec(v);
    const menos = $(`[data-frec-menos="${g}"]`); const mas = $(`[data-frec-mas="${g}"]`);
    if (menos) menos.disabled = v == null;
    if (mas) mas.disabled = v != null && v >= MAX_FRECUENCIA;
  }
  function pintarGrupos() {
    $('#var-grupos').innerHTML = GRUPOS.map(([g, nombre]) => `<details class="var-grupo" data-grupo="${g}"${abiertos.has(g) ? ' open' : ''}>
      <summary><span class="var-nombre">${esc(nombre)}</span><span class="muted" data-cuenta="${g}"></span></summary>
      <div class="var-cuerpo">
        <label class="sr" for="var-b-${g}">Buscar en ${esc(nombre)}</label>
        <input id="var-b-${g}" type="search" data-buscar="${g}" autocomplete="off" placeholder="Buscar en ${esc(nombre)}" value="${esc(busquedas[g] || '')}">
        <div class="var-frec"><span id="var-f-${g}">Veces por semana</span>
          <button type="button" class="btn icon" data-frec-menos="${g}" aria-label="Menos veces por semana en ${esc(nombre)}">−</button>
          <b data-frec-valor="${g}" aria-live="polite"></b>
          <button type="button" class="btn icon" data-frec-mas="${g}" aria-label="Más veces por semana en ${esc(nombre)}">+</button></div>
        <div data-chips="${g}"></div>
      </div></details>`).join('');
    for (const [g] of GRUPOS) { pintarChips(g); pintarFrec(g); }
    resumen();
  }
  function pintarExcluidos(res = '') {
    const lista = [...borrador.excluidos];
    $('#var-excl-lista').innerHTML = lista.map((id) => `<li class="var-excl-item"><span>${esc(nombreDe(id))}</span>
      <button type="button" class="btn" data-quitar-excl="${esc(id)}" aria-label="Quitar ${esc(nombreDe(id))} de los excluidos">Quitar</button></li>`).join('');
    $('#var-excl-res').innerHTML = res;
  }
  function buscarExcluir(q) {
    const t = norm(q).trim();
    if (!t) return '';
    const hallados = [...catalogo.values()].filter((f) => alimentoValido(f) && !borrador.excluidos.has(f.id) && norm(f.nombre).includes(t)).slice(0, 8);
    if (!hallados.length) return '<p class="muted">No hay alimentos que coincidan.</p>';
    return `<ul class="resultados">${hallados.map((f) => `<li><button type="button" class="result" data-excluir="${esc(f.id)}"><span class="result-nombre">Excluir ${esc(f.nombre)}</span></button></li>`).join('')}</ul>`;
  }

  cont.addEventListener('toggle', (ev) => {
    const d = ev.target.closest && ev.target.closest('details[data-grupo]');
    if (d) { if (d.open) abiertos.add(d.dataset.grupo); else abiertos.delete(d.dataset.grupo); }
  }, true);
  cont.addEventListener('input', (ev) => {
    const t = ev.target;
    if (t.dataset && t.dataset.buscar) { busquedas[t.dataset.buscar] = t.value; pintarChips(t.dataset.buscar); }
    else if (t.id === 'var-excl-buscar') pintarExcluidos(buscarExcluir(t.value));
  });
  cont.addEventListener('click', (ev) => {
    const t = ev.target.closest('button');
    if (ev.target.id === 'var-backdrop') { cerrar(); return; }
    if (!t) return;
    $('#var-err').textContent = '';
    if (t.dataset.alimento) {
      const g = t.closest('[data-grupo]').dataset.grupo;
      const s = selDe(g);
      if (s.has(t.dataset.alimento)) s.delete(t.dataset.alimento); else s.add(t.dataset.alimento);
      t.setAttribute('aria-pressed', s.has(t.dataset.alimento) ? 'true' : 'false');
      resumen();
    } else if (t.dataset.frecMenos || t.dataset.frecMas) {
      const g = t.dataset.frecMenos || t.dataset.frecMas;
      const v = borrador.frecuencia[g];
      if (t.dataset.frecMas) borrador.frecuencia[g] = v == null ? 1 : Math.min(MAX_FRECUENCIA, v + 1);
      else if (v <= 1) delete borrador.frecuencia[g];
      else borrador.frecuencia[g] = v - 1;
      pintarFrec(g);
    } else if (t.dataset.excluir) {
      const id = t.dataset.excluir;
      borrador.excluidos.add(id);
      for (const [g] of GRUPOS) selDe(g).delete(id);
      $('#var-excl-buscar').value = '';
      pintarGrupos(); pintarExcluidos('');
    } else if (t.dataset.quitarExcl) {
      borrador.excluidos.delete(t.dataset.quitarExcl);
      pintarExcluidos($('#var-excl-buscar').value ? buscarExcluir($('#var-excl-buscar').value) : '');
    } else if (t.id === 'var-favs') {
      const f = new Set(favs);
      for (const [g] of GRUPOS) borrador.seleccion[g] = new Set(grupos[g].filter((x) => f.has(x.id) && !borrador.excluidos.has(x.id)).map((x) => x.id));
      pintarGrupos();
      if (!total()) $('#var-err').textContent = 'Aún no tienes favoritos entre los alimentos que se pueden usar en el plan.';
    } else if (t.id === 'var-sugerir') {
      const sug = sugerirSeleccion(catalogo);
      for (const [g] of GRUPOS) borrador.seleccion[g] = new Set((sug[g] || []).filter((id) => !borrador.excluidos.has(id)));
      pintarGrupos();
    } else if (t.id === 'var-limpiar') {
      for (const [g] of GRUPOS) borrador.seleccion[g] = new Set();
      pintarGrupos();
    } else if (t.id === 'var-x' || t.id === 'var-cancelar') {
      cerrar();
    } else if (t.id === 'var-guardar') {
      guardar(t);
    }
  });
  cont.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') cerrar(); });

  async function guardar(btn) {
    const nuevas = prefsVacias();
    for (const [g] of GRUPOS) {
      const ids = [...selDe(g)].filter((id) => catalogo.has(id) && !borrador.excluidos.has(id));
      if (ids.length) nuevas.seleccion[g] = ids;
      if (borrador.frecuencia[g] != null) nuevas.frecuencia[g] = borrador.frecuencia[g];
    }
    nuevas.excluidos = [...borrador.excluidos];
    btn.disabled = true;
    try {
      const guardadas = await api.plan.setPrefs(nuevas);
      cerrar();
      if (onGuardar) onGuardar(guardadas || nuevas);
    } catch (e) {
      btn.disabled = false;
      $('#var-err').textContent = e && e.message ? e.message : 'No se pudo guardar la selección.';
    }
  }

  pintarGrupos();
  pintarExcluidos('');
  $('#var-titulo').focus();
}
