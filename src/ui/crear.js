// Hoja "Crear alimento" / "Crear receta" (y su edición), solo en modo personal.
import { esc } from './html.js';
import { searchFoods } from '../lib/search.js';
import { esLiquido } from '../lib/unidad.js';
import { estadoDe } from '../lib/estado.js';
import { textoNotaCorte, LEYENDA_FUENTE } from '../lib/cortes.js';
import { CATEGORIAS, SECCIONES, MAX_PORCIONES_ALIMENTO, kcalDesdeMacros, avisosAlimento, convertirPorPorcion, validarFormAlimento, validarFormReceta } from '../lib/crear.js';

const fmtN = (n) => { const x = Number(n); return Number.isFinite(x) ? String(Math.round(x * 10) / 10).replace('.', ',') : '0'; };
const r0 = (x) => Math.round(Number(x) || 0);
const opciones = (lista, actual) => lista.map(([id, t]) => `<option value="${esc(id)}"${id === actual ? ' selected' : ''}>${esc(t)}</option>`).join('');
const campoNum = (id, etiqueta, valor, modo = 'decimal') => `<div class="field"><label for="${id}">${etiqueta}</label>
  <input id="${id}" inputmode="${modo}" autocomplete="off" value="${esc(valor)}"></div>`;
const cabecera = (titulo) => `<div class="sheet-head"><h2 id="sheet-nombre" tabindex="-1">${esc(titulo)}</h2>
  <button type="button" class="btn icon" id="cerrar" aria-label="Cerrar">×</button></div>`;

// `food` sin id sirve para precargar valores iniciales; `codigo` (opcional) se guarda con el alimento.
export function abrirCrear(sheet, { tipo, api, catalogo = [], food = null, codigo = null, titulo = null, onGuardado, onCerrar }) {
  const $ = (s) => sheet.querySelector(s);
  const editando = !!(food && food.id);
  let guardando = false;
  const fallo = (e) => (e && e.message ? e.message : 'No se pudo guardar. Intenta de nuevo.');
  const cerrar = () => { if (onCerrar) onCerrar(); };

  async function guardar(payload) {
    if (guardando) return;
    guardando = true;
    const btn = $('#c-guardar');
    const err = $('#c-err');
    btn.disabled = true; err.textContent = '';
    try {
      const saved = editando ? await api.foods.updateCustom(food.id, payload) : await api.foods.createCustom(payload);
      guardando = false;
      if (onGuardado) await onGuardado(saved);
    } catch (e) {
      guardando = false;
      if (!sheet.isConnected) return;
      btn.disabled = false;
      err.textContent = fallo(e);
    }
  }

  // ------------------------------------------------------------------ alimento
  function formAlimento() {
    const per = (food && food.per100) || {};
    const val = (k) => (food && per[k] != null ? fmtN(per[k]) : '');
    let cocina = !!(food && food.listo === false);
    let porc = ((food && food.porciones) || []).map((p) => ({ nombre: p.nombre, g: fmtN(p.g), estado: p.estado === 'crudo' ? 'crudo' : 'cocido' }));
    const rendInicial = food && Number(food.rend) > 0 ? fmtN(food.rend) : '';

    const estadoInicial = food ? estadoDe(food) : '';
    let modo = 'f100';
    let liquido = !!(food && esLiquido(food));
    sheet.innerHTML = `${cabecera(titulo || (editando ? 'Editar alimento' : 'Crear alimento'))}
      ${food && food.origen === 'corte' ? `<p class="muted" id="c-leyenda-corte">${esc(LEYENDA_FUENTE)}</p>${textoNotaCorte(food) ? `<p class="muted" id="c-nota-corte">${esc(textoNotaCorte(food))}</p>` : ''}` : ''}
      <div class="field"><label for="c-nombre">Nombre</label>
        <input id="c-nombre" maxlength="80" autocomplete="off" value="${esc(food ? food.nombre : '')}" placeholder="Ej: Sushi de camarón y queso crema"></div>
      <div class="crear-grid"><div class="field"><label for="c-marca">Marca (opcional)</label>
        <input id="c-marca" maxlength="40" autocomplete="off" value="${esc(food && food.marca ? food.marca : '')}" placeholder="Ej: Colún"></div>
        <div class="field"><label for="c-contenido">Contenido (opcional)</label>
        <input id="c-contenido" maxlength="24" autocomplete="off" value="${esc(food && food.contenido ? food.contenido : '')}" placeholder="Ej: 400 g"></div></div>
      <div class="field"><label for="c-cat">Categoría</label>
        <select id="c-cat">${opciones(CATEGORIAS, (food && food.categoria) || 'preparacion')}</select></div>
      <div class="field"><label for="c-estado">Estado de los valores</label>
        <select id="c-estado"><option value="">Sin indicar / no aplica</option>
          <option value="crudo"${estadoInicial === 'crudo' ? ' selected' : ''}>Crudo o seco (como viene en el paquete)</option>
          <option value="cocido"${estadoInicial === 'cocido' ? ' selected' : ''}>Cocido o preparado</option></select></div>
      <div class="field"><button type="button" class="chip" id="c-liquido" aria-pressed="${liquido}">Es líquido (se mide en ml)</button></div>
      <fieldset class="field" id="c-modo"><legend>Valores de la etiqueta</legend><div class="chips">
        <button type="button" class="chip" data-modo="f100" aria-pressed="true">Por 100 g</button>
        <button type="button" class="chip" data-modo="porcion" aria-pressed="false">Por porción</button></div></fieldset>
      <div id="c-porcg-box" hidden>${campoNum('c-porcg', 'Tamaño de la porción (g)', '')}</div>
      <p class="muted" id="c-unidad">Valores por 100 g</p>
      <div class="crear-grid">${campoNum('c-k', 'kcal', val('k'))}${campoNum('c-p', 'Proteína (g)', val('p'))}
        ${campoNum('c-c', 'Carbohidrato (g)', val('c'))}${campoNum('c-g', 'Grasa (g)', val('g'))}</div>
      <button type="button" class="btn" id="c-calc">Calcular kcal desde macros</button>
      <p class="muted" id="c-equiv" aria-live="polite"></p>
      <p class="aviso" id="c-aviso" role="status" aria-live="polite"></p>
      <div class="field"><span class="field-t" id="c-cocina-t">Preparación</span>
        <button type="button" class="chip" id="c-cocina" aria-pressed="${cocina}" aria-labelledby="c-cocina-t c-cocina">Se cocina (crudo → cocido)</button></div>
      <div class="field" id="c-rend-box"${cocina ? '' : ' hidden'}><label for="c-rend">Rendimiento al cocinar (opcional)</label>
        <input id="c-rend" inputmode="decimal" autocomplete="off" value="${esc(rendInicial)}" placeholder="Ej: 2,6 para arroz">
        <span class="muted">Cuántas veces pesa más (o menos) cocido que crudo.</span></div>
      <div class="field"><span class="field-t">Porciones (opcional)</span>
        <div id="c-porciones" class="crear-lista"></div>
        <button type="button" class="btn" id="c-addporcion">Agregar porción</button></div>
      <div class="field"><label for="c-seccion">Sección de compra</label>
        <select id="c-seccion">${opciones(SECCIONES, (food && food.seccion_compra) || 'almacen')}</select></div>
      <p class="err" id="c-err" role="alert"></p>
      <button type="button" class="btn primary" id="c-guardar">${editando ? 'Guardar cambios' : 'Guardar alimento'}</button>`;

    const valor = (id) => ($(id) ? $(id).value : '');
    const macros = () => ({ k: valor('#c-k'), p: valor('#c-p'), c: valor('#c-c'), g: valor('#c-g') });
    const avisar = () => {
      const m = macros();
      const conv = modo === 'porcion' ? convertirPorPorcion(m, valor('#c-porcg')) : null;
      $('#c-equiv').textContent = conv ? `Equivale a ${fmtN(conv.k)} kcal · ${fmtN(conv.p)} P · ${fmtN(conv.c)} C · ${fmtN(conv.g)} G por 100 g.` : '';
      const avisos = avisosAlimento(m);
      if (conv && !avisos.some((a) => /suman más/.test(a)) && conv.p + conv.c + conv.g > 100.5) avisos.push('Los macros suman más de 100 g por cada 100 g. Revisa los valores. Puedes guardar igual.');
      $('#c-aviso').textContent = avisos.join(' ');
    };
    function fijarModo(nuevo) {
      modo = nuevo;
      for (const b of sheet.querySelectorAll('#c-modo [data-modo]')) b.setAttribute('aria-pressed', String(b.dataset.modo === modo));
      $('#c-porcg-box').hidden = modo !== 'porcion';
      $('#c-unidad').textContent = modo === 'porcion' ? 'Valores por porción (se convierten a 100 g)' : 'Valores por 100 g';
      avisar();
    }

    function leerPorciones() {
      porc = [...sheet.querySelectorAll('#c-porciones .crear-fila')].map((f) => ({
        nombre: f.querySelector('[data-f=nombre]').value, g: f.querySelector('[data-f=g]').value,
        estado: f.querySelector('[data-f=estado]') ? f.querySelector('[data-f=estado]').value : 'cocido',
      }));
    }
    function pintarPorciones() {
      $('#c-porciones').innerHTML = porc.map((p, i) => `<div class="crear-fila" data-i="${i}">
        <input data-f="nombre" aria-label="Nombre de la porción ${i + 1}" maxlength="40" placeholder="Ej: 1 taza" value="${esc(p.nombre)}">
        <input data-f="g" aria-label="Gramos de la porción ${i + 1}" inputmode="decimal" placeholder="g" value="${esc(p.g)}">
        ${cocina ? `<select data-f="estado" aria-label="Estado de la porción ${i + 1}"><option value="crudo"${p.estado === 'crudo' ? ' selected' : ''}>Crudo</option><option value="cocido"${p.estado !== 'crudo' ? ' selected' : ''}>Cocido</option></select>` : ''}
        <button type="button" class="btn icon" data-quitar="${i}" aria-label="Quitar porción ${i + 1}">×</button></div>`).join('');
    }
    pintarPorciones();

    $('#cerrar').addEventListener('click', cerrar);
    for (const id of ['#c-k', '#c-p', '#c-c', '#c-g', '#c-porcg']) $(id).addEventListener('input', avisar);
    $('#c-modo').addEventListener('click', (ev) => { const b = ev.target.closest('[data-modo]'); if (b) fijarModo(b.dataset.modo); });
    avisar();
    $('#c-calc').addEventListener('click', () => {
      const m = macros();
      $('#c-k').value = String(kcalDesdeMacros({ p: m.p.replace(',', '.'), c: m.c.replace(',', '.'), g: m.g.replace(',', '.') }));
      avisar();
    });
    $('#c-liquido').addEventListener('click', () => {
      liquido = !liquido;
      $('#c-liquido').setAttribute('aria-pressed', String(liquido));
    });
    function fijarCocina(valor) {
      leerPorciones();
      cocina = valor;
      $('#c-cocina').setAttribute('aria-pressed', String(cocina));
      $('#c-rend-box').hidden = !cocina;
      pintarPorciones();
    }
    $('#c-cocina').addEventListener('click', () => {
      fijarCocina(!cocina);
      if (cocina && !valor('#c-estado')) $('#c-estado').value = 'crudo'; // lo que se cocina se carga como crudo
      if (cocina && valor('#c-estado') === 'cocido') $('#c-estado').value = 'crudo';
    });
    $('#c-estado').addEventListener('change', () => { if (valor('#c-estado') === 'cocido' && cocina) fijarCocina(false); });
    $('#c-addporcion').addEventListener('click', () => {
      leerPorciones();
      if (porc.length >= MAX_PORCIONES_ALIMENTO) { $('#c-err').textContent = `Puedes guardar hasta ${MAX_PORCIONES_ALIMENTO} porciones.`; return; }
      porc.push({ nombre: '', g: '', estado: 'cocido' });
      pintarPorciones();
      const ult = sheet.querySelector('#c-porciones .crear-fila:last-child [data-f=nombre]');
      if (ult) ult.focus();
    });
    $('#c-porciones').addEventListener('click', (ev) => {
      const b = ev.target.closest('button[data-quitar]');
      if (!b) return;
      leerPorciones();
      porc.splice(Number(b.dataset.quitar), 1);
      pintarPorciones();
    });
    $('#c-guardar').addEventListener('click', () => {
      leerPorciones();
      const { errores, valores } = validarFormAlimento({
        nombre: valor('#c-nombre'), categoria: valor('#c-cat'), codigo: (food && food.codigo) || codigo, marca: valor('#c-marca'), contenido: valor('#c-contenido'), liquido, modo, porcionG: valor('#c-porcg'), ...macros(), cocina, estado: valor('#c-estado'), rend: valor('#c-rend'), porciones: porc, seccion: valor('#c-seccion'),
      });
      if (!valores) { $('#c-err').textContent = Object.values(errores)[0]; return; }
      // Si cambian los valores nutricionales, ya no son los de la ficha de la tienda.
      const antes = food && food.per100;
      if (antes && food.tienda && ['k', 'p', 'c', 'g'].some((k) => Number(antes[k]) !== valores.per100[k])) { valores.tienda = null; valores.url = null; if (food.origen === 'corte') { valores.origen = null; valores.nota = null; } }
      guardar(valores);
    });
    $('#sheet-nombre').focus();
  }

  // ------------------------------------------------------------------ receta
  function formReceta() {
    // Ingredientes de una receta existente: se buscan por id en el catálogo (si ya no existe, se avisa).
    const porId = new Map(catalogo.map((f) => [f.id, f]));
    const faltan = [];
    let ings = [];
    if (food && food.receta) {
      for (const i of food.receta.ingredientes) {
        const f = porId.get(i.food_id);
        if (f) ings.push({ food: f, gramos: fmtN(i.gramos) }); else faltan.push(i.nombre);
      }
    }
    const candidatos = catalogo.filter((f) => !food || f.id !== food.id);

    sheet.innerHTML = `${cabecera(editando ? 'Editar receta' : 'Crear receta')}
      <div class="field"><label for="c-nombre">Nombre</label>
        <input id="c-nombre" maxlength="80" autocomplete="off" value="${esc(food ? food.nombre : '')}" placeholder="Ej: Pastel de papas"></div>
      <div class="field"><label for="r-buscar">Agregar ingrediente</label>
        <input id="r-buscar" type="search" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="Busca en el catálogo"></div>
      <ul class="resultados" id="r-res"></ul>
      <div class="field"><span class="field-t">Ingredientes (gramos en crudo)</span>
        <div id="r-ings" class="crear-lista"></div></div>
      <div class="crear-grid">${campoNum('r-peso', 'Peso final de la olla (g)', food && food.receta && food.receta.pesoFinal ? fmtN(food.receta.pesoFinal) : '')}
        ${campoNum('r-porc', 'Porciones', food && food.receta && food.receta.porciones ? String(food.receta.porciones) : '', 'numeric')}</div>
      <p class="muted">El peso final y las porciones son opcionales. Sin peso final se usa la suma de los ingredientes.</p>
      <div class="preview-box" aria-live="polite"><p id="r-preview" class="preview"></p><p id="r-detalle" class="origen muted"></p></div>
      <p class="err" id="c-err" role="alert">${faltan.length ? esc(`Ya no existe: ${faltan.join(', ')}. Quítalo de la receta o agrega otro ingrediente.`) : ''}</p>
      <button type="button" class="btn primary" id="c-guardar" disabled>${editando ? 'Guardar cambios' : 'Guardar receta'}</button>`;

    const form = () => ({ nombre: $('#c-nombre').value, ingredientes: ings, pesoFinal: $('#r-peso').value, porciones: $('#r-porc').value });
    function pintarIngs() {
      $('#r-ings').innerHTML = ings.length ? ings.map((i, n) => `<div class="crear-fila" data-i="${n}">
        <span class="ing-nombre">${esc(i.food.nombre)}</span>
        <input data-f="g" aria-label="Gramos de ${esc(i.food.nombre)}" inputmode="decimal" placeholder="g" value="${esc(i.gramos)}">
        <button type="button" class="btn icon" data-quitar="${n}" aria-label="Quitar ${esc(i.food.nombre)}">×</button></div>`).join('')
        : '<p class="muted">Aún no hay ingredientes.</p>';
    }
    function preview() {
      const raw = form();
      const p = $('#r-preview'), d = $('#r-detalle'), btn = $('#c-guardar');
      if (!ings.length) { p.textContent = 'Agrega ingredientes para ver los valores.'; d.textContent = ''; btn.disabled = true; return; }
      const { errores, valores, calc } = validarFormReceta(raw);
      const err = Object.entries(errores).find(([k]) => k !== 'nombre');
      if (!calc) {
        p.textContent = err ? err[1] : 'Completa los datos.';
        d.textContent = '';
        btn.disabled = true;
        return;
      }
      const t = calc.per100;
      p.textContent = `Por 100 g: ${r0(t.k)} kcal · ${fmtN(t.p)} P · ${fmtN(t.c)} C · ${fmtN(t.g)} G`;
      const n = raw.porciones && Number.isInteger(Number(raw.porciones)) && Number(raw.porciones) >= 1 ? Number(raw.porciones) : null;
      const lineas = [`Total (${fmtN(calc.gramosBase)} g): ${r0(calc.total.k)} kcal`];
      if (n) lineas.push(`Por porción (${n}${calc.porcionG ? `, ${fmtN(calc.porcionG)} g` : ''}): ${r0(calc.total.k / n)} kcal · ${fmtN(calc.total.p / n)} P · ${fmtN(calc.total.c / n)} C · ${fmtN(calc.total.g / n)} G`);
      if (n && !calc.porcionG) lineas.push('Indica el peso final para guardar la porción en gramos.');
      if (calc.origen === 'estimado') lineas.push('Incluye valores estimados.');
      d.textContent = lineas.join(' · ');
      $('#c-err').textContent = err ? err[1] : '';
      btn.disabled = !valores || guardando;
    }
    pintarIngs();
    preview();

    $('#cerrar').addEventListener('click', cerrar);
    $('#c-nombre').addEventListener('input', preview);
    $('#r-peso').addEventListener('input', preview);
    $('#r-porc').addEventListener('input', preview);
    $('#r-ings').addEventListener('input', (ev) => {
      const fila = ev.target.closest('.crear-fila');
      if (!fila || ev.target.dataset.f !== 'g') return;
      ings[Number(fila.dataset.i)].gramos = ev.target.value;
      preview();
    });
    $('#r-ings').addEventListener('click', (ev) => {
      const b = ev.target.closest('button[data-quitar]');
      if (!b) return;
      ings.splice(Number(b.dataset.quitar), 1);
      pintarIngs();
      preview();
    });
    $('#r-buscar').addEventListener('input', (ev) => {
      const q = ev.target.value;
      const res = q.trim() ? searchFoods(q, candidatos).slice(0, 6) : [];
      $('#r-res').innerHTML = res.map((f) => `<li><button type="button" class="result" data-id="${esc(f.id)}"><span class="result-nombre">${esc(f.nombre)}</span>${f.per100 && Number.isFinite(Number(f.per100.k)) ? `<span class="muted">${r0(f.per100.k)} kcal / 100 g</span>` : ''}</button></li>`).join('');
    });
    $('#r-res').addEventListener('click', (ev) => {
      const b = ev.target.closest('button.result');
      if (!b) return;
      const f = candidatos.find((x) => String(x.id) === b.dataset.id);
      if (!f) return;
      ings.push({ food: f, gramos: '' });
      $('#r-buscar').value = '';
      $('#r-res').innerHTML = '';
      pintarIngs();
      preview();
      const g = sheet.querySelector(`#r-ings .crear-fila:last-child [data-f=g]`);
      if (g) g.focus();
    });
    $('#c-guardar').addEventListener('click', () => {
      const { errores, valores } = validarFormReceta(form());
      if (!valores) { $('#c-err').textContent = Object.values(errores)[0]; return; }
      // Si cambian los valores nutricionales, ya no son los de la ficha de la tienda.
      const antes = food && food.per100;
      if (antes && food.tienda && ['k', 'p', 'c', 'g'].some((k) => Number(antes[k]) !== valores.per100[k])) { valores.tienda = null; valores.url = null; }
      guardar(valores);
    });
    $('#sheet-nombre').focus();
  }

  if (tipo === 'receta') formReceta(); else formAlimento();
}
