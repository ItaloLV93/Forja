// Hoja corta "Agregar desde la etiqueta" (solo modo personal): lo que dice el envase, sin pasar por "Crear alimento".
import { esc } from './html.js';
import { validarEtiqueta } from '../lib/etiqueta.js';
import { convertirPorPorcion } from '../lib/crear.js';

const fmtN = (n) => { const x = Number(n); return Number.isFinite(x) ? String(Math.round(x * 10) / 10).replace('.', ',') : '0'; };
const campo = (id, etiqueta, extra = '') => `<div class="field"><label for="${id}">${etiqueta}</label><input id="${id}" inputmode="decimal" autocomplete="off" ${extra}></div>`;

export function abrirEtiqueta(sheet, { api, nombre = '', onGuardado, onCerrar }) {
  const $ = (s) => sheet.querySelector(s);
  let modo = 'porcion';
  let liquido = false;
  let guardando = false;
  const u = () => (liquido ? 'ml' : 'g');

  sheet.innerHTML = `<div class="sheet-head"><h2 id="sheet-nombre" tabindex="-1">Agregar desde la etiqueta</h2>
      <button type="button" class="btn icon" id="cerrar" aria-label="Cerrar">×</button></div>
    <div class="field"><label for="e-nombre">Nombre</label>
      <input id="e-nombre" maxlength="80" autocomplete="off" value="${esc(nombre)}" placeholder="Ej: Galletas de avena"></div>
    <div class="crear-grid"><div class="field"><label for="e-marca">Marca (opcional)</label><input id="e-marca" maxlength="40" autocomplete="off"></div>
      <div class="field"><label for="e-contenido">Contenido (opcional)</label><input id="e-contenido" maxlength="24" autocomplete="off" placeholder="Ej: 200 g"></div></div>
    <fieldset class="field" id="e-modo"><legend>Los valores de la etiqueta son</legend><div class="chips">
      <button type="button" class="chip" data-modo="porcion" aria-pressed="true">Por porción</button>
      <button type="button" class="chip" data-modo="f100" aria-pressed="false">Por 100 g / 100 ml</button></div></fieldset>
    <div id="e-porcg-box">${campo('e-porcg', 'Tamaño de la porción (<span class="e-u">g</span>)')}</div>
    <p class="muted" id="e-base">Valores por porción</p>
    <div class="crear-grid">${campo('e-k', 'kcal')}${campo('e-p', 'Proteína (g)')}${campo('e-c', 'Carbohidratos (g)')}${campo('e-g', 'Grasas (g)')}</div>
    <div class="field"><label for="e-estado">Estado de los valores</label>
      <select id="e-estado"><option value="">Sin indicar / no aplica</option>
        <option value="crudo">Crudo o seco (pasta, arroz, legumbres, carne sin cocer)</option>
        <option value="cocido">Cocido o preparado</option></select></div>
    <div class="field"><button type="button" class="chip" id="e-liquido" aria-pressed="false">Es un líquido (se mide en ml)</button></div>
    <p class="muted" id="e-equiv" aria-live="polite"></p>
    <p class="aviso" id="e-aviso" role="status" aria-live="polite"></p>
    <p class="err" id="e-err" role="alert"></p>
    <button type="button" class="btn primary" id="e-guardar">Guardar y agregar</button>`;

  const v = (id) => $(id).value;
  const leer = () => ({ nombre: v('#e-nombre'), marca: v('#e-marca'), contenido: v('#e-contenido'), modo, porcionG: v('#e-porcg'), k: v('#e-k'), p: v('#e-p'), c: v('#e-c'), g: v('#e-g'), liquido, estado: v('#e-estado') });
  function refrescar() {
    for (const el of sheet.querySelectorAll('.e-u')) el.textContent = u();
    $('#e-porcg-box').hidden = modo !== 'porcion';
    $('#e-base').textContent = modo === 'porcion' ? 'Valores por porción (se convierten a 100 ' + u() + ')' : `Valores por 100 ${u()}`;
    const f = leer();
    const conv = modo === 'porcion' ? convertirPorPorcion(f, f.porcionG) : null;
    $('#e-equiv').textContent = conv ? `Equivale a ${fmtN(conv.k)} kcal · ${fmtN(conv.p)} P · ${fmtN(conv.c)} C · ${fmtN(conv.g)} G por 100 ${u()}.` : '';
    const r = validarEtiqueta(f);
    $('#e-aviso').textContent = r.valores ? r.avisos.join(' ') : '';
  }
  $('#cerrar').addEventListener('click', () => onCerrar && onCerrar());
  $('#e-modo').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-modo]');
    if (!b) return;
    modo = b.dataset.modo;
    for (const x of sheet.querySelectorAll('#e-modo [data-modo]')) x.setAttribute('aria-pressed', String(x.dataset.modo === modo));
    refrescar();
  });
  $('#e-liquido').addEventListener('click', () => { liquido = !liquido; $('#e-liquido').setAttribute('aria-pressed', String(liquido)); refrescar(); });
  for (const id of ['#e-porcg', '#e-k', '#e-p', '#e-c', '#e-g']) $(id).addEventListener('input', refrescar);
  $('#e-guardar').addEventListener('click', async () => {
    if (guardando) return;
    const { errores, valores } = validarEtiqueta(leer());
    if (!valores) { $('#e-err').textContent = Object.values(errores)[0]; return; }
    guardando = true;
    $('#e-guardar').disabled = true; $('#e-err').textContent = '';
    try {
      const saved = await api.foods.createCustom(valores);
      guardando = false;
      if (onGuardado) await onGuardado(saved);
    } catch (e) {
      guardando = false;
      if (!sheet.isConnected) return;
      $('#e-guardar').disabled = false;
      $('#e-err').textContent = e && e.message ? e.message : 'No se pudo guardar. Intenta de nuevo.';
    }
  });
  refrescar();
  $('#sheet-nombre').focus();
}
