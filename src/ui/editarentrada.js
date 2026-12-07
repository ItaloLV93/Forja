// Hoja inferior para editar una entrada del diario (solo modo personal). Reutiliza las opciones
// de preparación del flujo "Comer" y el cálculo de cooking.js.
import { esc } from './html.js';
import { opcionesHtml, conEstado, estadoHtml, textoPeso } from './addfood.js';
import { entryMacros, per100For } from '../lib/cooking.js';
import { esLiquido } from '../lib/unidad.js';
import { todayCL } from '../lib/dates.js';
import { COMIDAS, conAceite, parseGramos, MAX_GRAMOS, estadoEdicion, escalarMacros, fechaMovible, etiquetaOrigen } from '../lib/diario.js';

const fmtN = (n) => { const x = Number(n); return Number.isFinite(x) ? String(Math.round(x * 10) / 10).replace('.', ',') : '0'; };
const r0 = (x) => Math.round(Number(x) || 0);

// opts: { api, entry, food (o null), sheet, backdrop, onGuardado(fila), onEliminado(id), onCerrar() }
export function abrirEditarEntrada(opts) {
  const { api, entry, food, sheet, backdrop } = opts;
  const hoy = todayCL();
  const s = { ...estadoEdicion(entry), food };
  let comida = COMIDAS.some(([id]) => id === entry.comida) ? entry.comida : COMIDAS[0][0];
  const u = entry.unidad === 'ml' || esLiquido(food) ? 'ml' : 'g';
  let ocupado = false;
  let confirmaTimer = null;

  sheet.innerHTML = `<div class="sheet-head"><h2 id="sheet-nombre" tabindex="-1">${esc(entry.nombre)}</h2>
      <button type="button" class="btn icon" id="cerrar" aria-label="Cerrar">×</button></div>
    ${food ? estadoHtml(food) : ''}
    ${food ? '<div id="opciones">' + opcionesHtml(food, s) + '</div>' : '<p class="muted">Este alimento ya no está en el catálogo: se ajustan los macros según los gramos.</p>'}
    <div class="field"><label for="gramos">${u === 'ml' ? 'Mililitros (ml)' : 'Gramos'}</label>
      <input id="gramos" inputmode="decimal" autocomplete="off" value="${esc(fmtN(entry.gramos))}"></div>
    <div class="field"><label for="ed-comida">Comida</label>
      <select id="ed-comida">${COMIDAS.map(([id, n]) => `<option value="${esc(id)}"${id === comida ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></div>
    <div class="field"><label for="ed-fecha">Fecha</label>
      <input id="ed-fecha" type="date" value="${esc(entry.fecha)}" max="${esc(hoy)}"></div>
    <div class="preview-box" aria-live="polite"><p id="preview" class="preview"></p><p id="equiv" class="muted"></p><p id="origen" class="origen muted"></p></div>
    <p class="err" id="e-editar" role="alert"></p>
    <button type="button" class="btn primary" id="guardar" disabled>Guardar cambios</button>
    <div class="sheet-acciones"><button type="button" class="btn peligro" id="eliminar">Eliminar</button>
      <button type="button" class="btn" id="cancelar">Cancelar</button></div>`;
  sheet.hidden = false; backdrop.hidden = false;
  const q = (x) => sheet.querySelector(x);
  const cerrar = () => { clearTimeout(confirmaTimer); sheet.hidden = true; backdrop.hidden = true; sheet.innerHTML = ''; opts.onCerrar(); };

  function calcular() {
    const g = parseGramos(q('#gramos').value);
    if (g == null) return null;
    if (!food) return { g, pesadoComo: entry.pesado_como, aceite: entry.aceite || 'nada', m: { ...escalarMacros(entry.macros, entry.gramos, g), origen: entry.origen }, base: null };
    const pesadoComo = s.metodo === 'crudo' ? 'crudo' : s.pesado;
    const aceite = conAceite(s.metodo) ? s.aceite : 'nada';
    const m = entryMacros({ food, metodo: s.metodo, pesadoComo, gramos: g, aceite });
    return { g, pesadoComo, aceite, m, base: per100For(food, pesadoComo === 'crudo' ? 'crudo' : s.metodo) };
  }
  function preview() {
    const p = q('#preview');
    const o = q('#origen');
    const btn = q('#guardar');
    const raw = q('#gramos').value.trim();
    let r = null;
    try { r = calcular(); } catch (e) { console.error(e); }
    if (!r) {
      p.textContent = raw ? `Ingresa ${u === 'ml' ? 'una cantidad' : 'un peso'} entre 1 y ${MAX_GRAMOS} ${u}.` : (u === 'ml' ? 'Ingresa los mililitros.' : 'Ingresa los gramos.');
      o.textContent = ''; q('#equiv').textContent = ''; btn.disabled = true; return;
    }
    const { g, m, base } = r;
    p.textContent = `${fmtN(g)} ${u} → ${r0(m.k)} kcal · ${r0(m.p)} g proteína · ${r0(m.c)} g carb · ${r0(m.g)} g grasa`;
    p.dataset.k = m.k; p.dataset.p = m.p;
    q('#equiv').textContent = food ? textoPeso(food, s.metodo, r) : '';
    o.textContent = base ? etiquetaOrigen(food, { ...base, origen: m.origen }) : '';
    btn.disabled = ocupado;
  }

  q('#gramos').addEventListener('input', preview);
  q('#ed-comida').addEventListener('change', (ev) => { comida = ev.target.value; });
  const ops = q('#opciones');
  if (ops) {
    ops.addEventListener('click', (ev) => {
      const b = ev.target.closest('button[data-metodo]');
      if (!b) return;
      s.metodo = b.dataset.metodo;
      if (!conAceite(s.metodo)) s.aceite = 'nada';
      ops.innerHTML = opcionesHtml(food, s);
      preview();
    });
    ops.addEventListener('change', (ev) => {
      if (ev.target.name === 'pesado') s.pesado = ev.target.value;
      if (ev.target.name === 'aceite') s.aceite = ev.target.value;
      preview();
    });
  }
  q('#cerrar').addEventListener('click', cerrar);
  q('#cancelar').addEventListener('click', cerrar);
  sheet.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') cerrar(); });
  backdrop.onclick = cerrar;

  q('#guardar').addEventListener('click', async () => {
    if (ocupado) return;
    let r = null;
    try { r = calcular(); } catch (e) { console.error(e); }
    if (!r) { preview(); return; }
    const err = q('#e-editar');
    const fecha = q('#ed-fecha').value;
    if (!fechaMovible(fecha, hoy)) { err.textContent = 'Elige una fecha válida que no sea futura.'; return; }
    ocupado = true; q('#guardar').disabled = true; err.textContent = '';
    const patch = { fecha, comida, gramos: r.g, macros: { k: r.m.k, p: r.m.p, c: r.m.c, g: r.m.g }, origen: r.m.origen };
    if (u === 'ml') patch.unidad = 'ml';
    if (food) {
      patch.metodo = s.metodo; patch.pesado_como = r.pesadoComo; patch.aceite = r.aceite;
      const est = conEstado(food, s.metodo, r.pesadoComo);
      if (est.estado) { patch.estado = est.estado; patch.seco = est.seco === true; }
    }
    try {
      const fila = await api.diary.update(entry.id, patch);
      ocupado = false;
      cerrar();
      opts.onGuardado(fila);
    } catch (e) {
      ocupado = false;
      q('#guardar').disabled = false;
      err.textContent = e && e.code === 'offline' ? 'Sin conexión. Revisa tu internet.' : e && e.message ? e.message : 'Algo falló, intenta de nuevo.';
    }
  });
  q('#eliminar').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    if (btn.dataset.confirmar !== '1') {
      btn.dataset.confirmar = '1';
      btn.textContent = 'Toca otra vez para eliminar';
      clearTimeout(confirmaTimer);
      confirmaTimer = setTimeout(() => { if (btn.isConnected) { btn.dataset.confirmar = ''; btn.textContent = 'Eliminar'; } }, 4000);
      return;
    }
    clearTimeout(confirmaTimer);
    btn.disabled = true;
    try {
      await api.diary.remove(entry.id);
      cerrar();
      opts.onEliminado(entry.id);
    } catch (e) {
      btn.disabled = false;
      q('#e-editar').textContent = e && e.message ? e.message : 'No se pudo eliminar.';
    }
  });
  preview();
  q('#sheet-nombre').focus();
}
