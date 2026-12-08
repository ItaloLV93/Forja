// Flujo "Comer": buscar alimento, elegir preparación y cómo se pesó, ver macros en vivo y agregar.
import { emojiAlimento, emojiProducto, emojiGrupo } from './iconos.js';
import { esc, FLECHA_VOLVER } from './html.js';
import { state } from './state.js';
import { methodsFor, per100For, entryMacros, labelMetodo, esListo, rendDe } from '../lib/cooking.js';
import { estadoDe, esSeco, etiquetaEstado, etiquetaPeso, estadoPesado, textoEquivalencia, textoEquivalenciaCrudo, crudoACocido, buscarAlimentos, AVISO_SECO } from '../lib/estado.js';
import { abrirCrear } from './crear.js';
import { abrirEscaner } from './escaner.js';
import { abrirEtiqueta } from './etiqueta.js';
import { buscarProductos, alimentoDesdeProducto, asegurarPropio, buscarPropio, categoriaPorNombre } from '../lib/productos.js';
import { buscarCortes, alimentoDesdeCorte, asegurarCorte, buscarPropioCorte, textoNotaCorte, NOMBRE_GRUPO, LEYENDA_FUENTE, TITULO_SECCION, TITULO_EMBUTIDOS } from '../lib/cortes.js';
import { esLiquido, unidadDe } from '../lib/unidad.js';
import { todayCL, addDays } from '../lib/dates.js';
import { COMIDAS_PLAN, inicioSemana } from '../lib/plan.js';
import {
  COMIDAS, comidaPorHora, tituloDia, diaActivo, diaGuardado, parseGramos, usadosDe, metodoInicial, conAceite, etiquetaOrigen, MAX_GRAMOS,
  pesadoInicial, pesadoDePorcion,
} from '../lib/diario.js';

const NOMBRE_COMIDA = Object.fromEntries([...COMIDAS, ...COMIDAS_PLAN]);
const ACEITES = [['nada', 'Nada'], ['cdta', '1 cdta'], ['cda', '1 cda']];
const MAX_RES = 30;
const fmtN = (n) => { const x = Number(n); return Number.isFinite(x) ? String(Math.round(x * 10) / 10).replace('.', ',') : '0'; };
const r0 = (x) => Math.round(Number(x) || 0);
// "150 g cocido ≈ 65 g crudo": solo alimentos crudos con rendimiento conocido y un método de cocción elegido.
export function textoPeso(food, metodo, r) {
  if (estadoDe(food) !== 'crudo' || metodo === 'crudo') return '';
  const rend = rendDe(food, metodo);
  if (!rend) return '';
  const u = unidadDe(food);
  return r.pesadoComo === 'preparado' ? textoEquivalencia(r.g, r.m.gramosCrudoEq, u) : textoEquivalenciaCrudo(r.g, crudoACocido(r.g, rend), u);
}
// Campos `estado`/`seco` de la entrada del diario (solo si el alimento tiene estado).
export function conEstado(food, metodo, pesadoComo) {
  const { estado, seco } = estadoPesado(food, metodo, pesadoComo);
  return estado ? { estado, ...(seco ? { seco: true } : {}) } : {};
}

function seg(name, legend, opts, actual) {
  return `<fieldset class="field" id="f-${name}"><legend>${legend}</legend><div class="seg">${opts.map(([v, t]) =>
    `<label><input type="radio" name="${name}" value="${v}"${actual === v ? ' checked' : ''}><span>${t}</span></label>`).join('')}</div></fieldset>`;
}

export function opcionesHtml(food, s) {
  const metodos = methodsFor(food.categoria, food);
  let h = '';
  if (esListo(food)) h += '<p class="muted" id="f-listo">Preparación: <strong>Tal cual</strong> (se registra como viene)</p>';
  if (metodos.length > 1) {
    h += `<fieldset class="field" id="f-metodo"><legend>Preparación</legend><div class="chips">${metodos.map((m) =>
      `<button type="button" class="chip" data-metodo="${m}" aria-pressed="${m === s.metodo}">${esc(labelMetodo(m, food))}</button>`).join('')}</div></fieldset>`;
  }
  if (s.metodo !== 'crudo') {
    // Alimento crudo/seco: "Pesado: crudo / cocido" (los gramos cocidos se convierten a crudo con el rendimiento).
    if (estadoDe(food) === 'crudo') h += seg('pesado', 'Pesado', [['crudo', esSeco(food) ? 'Crudo (seco)' : 'Crudo'], ['preparado', 'Cocido']], s.pesado);
    else h += seg('pesado', '¿Cómo lo pesaste?', [['crudo', 'Crudo'], ['preparado', 'Ya preparado']], s.pesado);
  }
  if (conAceite(s.metodo)) h += seg('aceite', 'Aceite agregado', ACEITES, s.aceite);
  return h;
}

const ESTRELLA = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.8 6.8 19.6l1-5.8L3.5 9.7l5.9-.9z"/></svg>';
export const esPropio = (f) => !!(f && typeof f.id === 'string' && f.id.startsWith('c-'));

// opts.fav: undefined = sin estrella ni chip (modo con cuenta); true/false = estado del favorito (modo personal).
export function resultadoHtml(f, opts = {}) {
  const k = f.per100 && Number.isFinite(Number(f.per100.k)) ? Math.round(f.per100.k) : null;
  const sub = [f.marca, f.contenido, k != null ? `${k} kcal / 100 ${unidadDe(f)}` : ''].filter(Boolean).join(' · ');
  const propio = opts.fav !== undefined && esPropio(f);
  const etq = etiquetaEstado(f);
  const chips = (propio ? '<span class="chip-sm propio">Propio</span> ' : '') + (etq ? `<span class="chip-sm estado${f.origen === 'corte' ? ' grande' : ''}" data-estado="${esc(estadoDe(f))}">${esc(etq)}</span> ` : '');
  const subHtml = sub || chips ? `<span class="muted">${chips}${esc(sub)}</span>` : '';
  const star = opts.fav === undefined ? '' : `<button type="button" class="fav" data-fav="${esc(f.id)}" aria-pressed="${opts.fav ? 'true' : 'false'}" aria-label="Favorito: ${esc(f.nombre)}">${ESTRELLA}</button>`;
  return `<li class="res-item"><button type="button" class="result" data-id="${esc(f.id)}"><span class="result-ico" aria-hidden="true">${emojiAlimento(f)}</span><span class="result-txt"><span class="result-nombre">${esc(f.nombre)}</span>${subHtml}</span></button>${star}</li>`;
}

// Producto del catálogo de mercado: marca, contenido, macros por 100 g/ml y por porción si hay. Todo texto va escapado.
export function productoHtml(p, i) {
  const u = p.liquido ? 'ml' : 'g';
  const per = p.per100;
  const macros = (v) => `${fmtN(v.k)} kcal · P ${fmtN(v.p)} · C ${fmtN(v.c)} · G ${fmtN(v.g)}`;
  const sub = [p.marca, p.contenido].filter(Boolean).join(' · ');
  const etq = etiquetaEstado({ estado: p.estado, categoria: categoriaPorNombre(p.nombre, p.liquido), nombre: p.nombre });
  const porc = p.porcion ? { k: per.k * p.porcion / 100, p: per.p * p.porcion / 100, c: per.c * p.porcion / 100, g: per.g * p.porcion / 100 } : null;
  return `<li class="res-item"><button type="button" class="result mercado" data-pid="${i}"><span class="result-ico" aria-hidden="true">${emojiProducto(p.nombre)}</span><span class="result-txt"><span class="result-nombre">${esc(p.nombre)}</span>`
    + (sub || etq ? `<span class="muted">${etq ? `<span class="chip-sm estado" data-estado="${esc(p.estado)}">${esc(etq)}</span> ` : ''}${esc(sub)}</span>` : '')
    + `<span class="muted">${esc(macros(per))} por 100 ${u}</span>`
    + (porc ? `<span class="muted">Porción ${esc(fmtN(p.porcion))} ${u}: ${esc(macros(porc))}</span>` : '')
    + '</span></button></li>';
}

// Corte genérico (carne, ave, pescado, marisco, huevo): sin marca ni precio, con el estado Crudo/Cocido bien visible.
export function corteHtml(c, i) {
  const m = c.per100;
  const etq = etiquetaEstado({ estado: c.estado, categoria: c.categoria, nombre: c.nombre });
  return `<li class="res-item"><button type="button" class="result corte" data-cid="${i}"><span class="result-ico" aria-hidden="true">${emojiGrupo(c.grupo)}</span><span class="result-txt"><span class="result-nombre">${esc(c.nombre)}`
    + ` <span class="chip-sm estado grande" data-estado="${esc(c.estado)}">${esc(etq)}</span></span>`
    + `<span class="muted">${esc(NOMBRE_GRUPO[c.grupo] || '')} · ${esc(`${fmtN(m.k)} kcal · P ${fmtN(m.p)} · C ${fmtN(m.c)} · G ${fmtN(m.g)}`)} por 100 g</span></span></button></li>`;
}

// Resultados de cortes en dos secciones (carnes, aves y pescados; embutidos y fiambres); el índice `i` es el de la lista completa.
export function seccionesCortes(lista) {
  const parte = (titulo, esEmb) => {
    const filas = lista.map((c, i) => [c, i]).filter(([c]) => (c.grupo === 'embutidos') === esEmb);
    return filas.length ? `<li class="res-titulo" role="presentation">${titulo}</li>${filas.map(([c, i]) => corteHtml(c, i)).join('')}` : '';
  };
  return parte(TITULO_SECCION, false) + parte(TITULO_EMBUTIDOS, true);
}

// Corte "virtual" para la hoja de agregar: se guarda como alimento propio recién al confirmar.
export function foodDeCorte(c) {
  return { ...alimentoDesdeCorte(c), id: `k:${c.clave}`, corte: c, verificado: false, fuente: 'USDA SR Legacy' };
}

// Alimento "virtual" para la hoja de agregar: se guarda como propio recién al confirmar.
export function foodDeProducto(p) {
  const a = alimentoDesdeProducto(p);
  return { ...a, id: `m:${p.clave}`, mercado: true, producto: p, verificado: false, fuente: p.tienda || 'Propio' };
}

// Origen de los datos: fichas de tienda (Jumbo, All Nutrition) u Open Food Facts (datos aportados por usuarios).
export const esOff = (tienda) => /open ?food ?facts/i.test(String(tienda || ''));
export function leyendaCorte(food) {
  const nota = textoNotaCorte(food);
  return `<p class="muted" id="f-tienda"><span class="chip-sm">Valor de referencia</span> ${esc(LEYENDA_FUENTE)}</p>${nota ? `<p class="muted" id="f-nota">${esc(nota)}</p>` : ''}`;
}
export function leyendaTienda(food) {
  if (food && food.origen === 'corte') return leyendaCorte(food);
  if (!food || !food.tienda) return '';
  if (esOff(food.tienda)) return '<p class="muted" id="f-tienda"><span class="chip-sm">Aportado por usuarios</span> Datos de Open Food Facts (aportados por usuarios); verifica tu envase.</p>';
  return `<p class="muted" id="f-tienda"><span class="chip-sm propio">Verificado en etiqueta de tienda</span> Datos de la ficha de ${esc(food.tienda)}; verifica tu envase.</p>`;
}

// Estado del alimento bajo el título: chip y, en productos secos, el aviso del paquete.
export function estadoHtml(food) {
  const etq = etiquetaEstado(food);
  if (!etq) return '';
  return `<p class="muted" id="f-estado"><span class="chip-sm estado${food.origen === 'corte' ? ' grande' : ''}" data-estado="${esc(estadoDe(food))}">${esc(etq)}</span>${esSeco(food) ? ` <span id="f-aviso-seco">${esc(AVISO_SECO)}</span>` : ''}</p>`;
}

export function mountComer(el, ctx) {
  const { api } = ctx;
  const alive = ctx.alive || (() => true);
  const hoy = todayCL();
  // fecha null = hoy; se resuelve recién al guardar (por si pasa la medianoche).
  const destino = state.comer || { fecha: null, comida: comidaPorHora() };
  state.comer = null;
  // Modo plan (solo personal): el mismo buscador y hoja, pero el ítem se guarda en el plan semanal.
  const modoPlan = !!(destino.plan && api.local && api.plan && destino.fecha);
  const comidasSel = modoPlan ? COMIDAS_PLAN : COMIDAS;
  const fechaElegida = destino.fecha;
  let { comida } = destino;
  if (!comidasSel.some(([id]) => id === comida)) comida = modoPlan ? 'almuerzo' : comidaPorHora();

  el.innerHTML = `<section class="comer">
    <h1>${modoPlan ? 'Agregar al plan' : 'Comer'}</h1>
    ${modoPlan ? `<a class="volver" href="#plan" id="volver-plan">${FLECHA_VOLVER}<span>Volver al plan</span></a>` : ''}
    <div class="comer-dest"><label for="comida-sel">Agregar a</label>
      <select id="comida-sel">${comidasSel.map(([id, n]) => `<option value="${id}"${id === comida ? ' selected' : ''}>${n}</option>`).join('')}</select>
      <span class="muted">${esc(tituloDia(modoPlan ? fechaElegida : diaActivo(fechaElegida), hoy))}</span></div>
    ${api.local ? `<div class="comer-crear"><button type="button" class="btn" id="crear-alimento">Crear alimento</button>
      <button type="button" class="btn" id="crear-receta">Crear receta</button>
      <button type="button" class="btn" id="escanear">Escanear código</button></div>` : ''}
    <input id="buscar" type="search" placeholder="Busca un alimento" aria-label="Buscar alimento" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search" autofocus>
    <p class="muted" id="estado-busqueda" aria-live="polite">Cargando catálogo…</p>
    <ul class="resultados" id="resultados"></ul>
    ${api.local ? `<div id="no-encuentro" hidden><p class="muted" id="no-msg"></p>
      <div class="comer-crear"><button type="button" class="btn" id="no-etiqueta">Agregar desde la etiqueta</button>
        <button type="button" class="btn" id="no-escanear">Escanear código</button></div></div>` : ''}
  </section>
  <div class="backdrop" id="backdrop" hidden></div>
  <div class="sheet" id="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-nombre" hidden></div>`;

  const $ = (s) => el.querySelector(s);
  const input = $('#buscar');
  const lista = $('#resultados');
  const estado = $('#estado-busqueda');
  const sheet = $('#sheet');
  const backdrop = $('#backdrop');
  $('#comida-sel').addEventListener('change', (ev) => {
    comida = ev.target.value;
    const b = sheet.querySelector('#agregar');
    if (b) b.textContent = `${modoPlan ? 'Agregar al plan de' : 'Agregar a'} ${NOMBRE_COMIDA[comida]}`;
  });
  input.focus();

  let catalogo = [];
  let recientes = [];
  let usados = new Map();
  let favs = new Set();
  let listo = false;
  const modoLocal = !!api.local;
  const optsRes = (f) => (modoLocal ? { fav: favs.has(f.id) } : {});

  // ---- productos del mercado (catálogo local, carga perezosa) ----
  let prods = [];
  let prodQ = null; // consulta para la que `prods` está al día
  let prodsVistos = [];
  let cortes = [];
  let cortesVistos = [];
  const noEl = el.querySelector('#no-encuentro') || { hidden: true };
  const noMsg = el.querySelector('#no-msg') || {};
  function buscarMercado() {
    const q = input.value.trim();
    if (!modoLocal || !q) return;
    Promise.all([buscarProductos(q, { fetchFn: ctx.fetchFn || undefined }), buscarCortes(q, { fetchFn: ctx.fetchFn || undefined })]).then(([r, k]) => {
      if (!alive() || input.value.trim() !== q) return;
      prods = r; cortes = k; prodQ = q;
      buscar();
    });
  }

  function buscar() {
    if (!listo) return;
    const q = input.value;
    let res;
    if (q.trim()) {
      res = buscarAlimentos(q, catalogo, { usados }).slice(0, MAX_RES);
      if (modoLocal) {
        // Tus alimentos y favoritos, luego productos del mercado, luego el catálogo genérico.
        const mios = res.filter((f) => esPropio(f) || favs.has(f.id));
        const resto = res.filter((f) => !(esPropio(f) || favs.has(f.id)));
        const aprox = prodQ === q.trim() ? prods : [];
        prodsVistos = aprox.filter((p) => !buscarPropio(catalogo, p));
        cortesVistos = (prodQ === q.trim() ? cortes : []).filter((c) => !buscarPropioCorte(catalogo, c));
        const bloque = (t, l) => (l.length ? `<li class="res-titulo" role="presentation">${t}</li>${l.map((f) => resultadoHtml(f, optsRes(f))).join('')}` : '');
        lista.innerHTML = bloque('Tus alimentos y favoritos', mios)
          + seccionesCortes(cortesVistos)
          + (prodsVistos.length ? `<li class="res-titulo" role="presentation">Productos del mercado</li>${prodsVistos.map(productoHtml).join('')}` : '')
          + (mios.length || prodsVistos.length || cortesVistos.length ? bloque('Catálogo', resto) : resto.map((f) => resultadoHtml(f, optsRes(f))).join(''));
        const hay = res.length || prodsVistos.length || cortesVistos.length;
        const cargando = prodQ !== q.trim();
        estado.textContent = hay || cargando ? '' : 'Sin resultados.';
        noEl.hidden = false;
        noMsg.textContent = hay || cargando ? '¿No está lo que buscas?' : `No encontramos «${q.trim()}». Agrégalo desde la etiqueta del envase o escanea su código de barras.`;
        noMsg.dataset.vacio = hay || cargando ? '0' : '1';
        return;
      }
      estado.textContent = res.length ? '' : 'Sin resultados. Prueba con otra palabra.';
    } else if (modoLocal) {
      const fav = catalogo.filter((f) => favs.has(f.id));
      const rec = [...usados.entries()].sort((a, b) => b[1] - a[1])
        .map(([id]) => catalogo.find((f) => f.id === id)).filter((f) => f && !favs.has(f.id)).slice(0, 10);
      estado.textContent = fav.length || rec.length ? '' : 'Escribe para buscar.';
      noEl.hidden = true;
      const bloque = (t, l) => (l.length ? `<li class="res-titulo" role="presentation">${t}</li>${l.map((f) => resultadoHtml(f, optsRes(f))).join('')}` : '');
      lista.innerHTML = bloque('Favoritos', fav) + bloque('Usados recientemente', rec);
      return;
    } else {
      res = [...usados.entries()].sort((a, b) => b[1] - a[1])
        .map(([id]) => catalogo.find((f) => f.id === id)).filter(Boolean).slice(0, 10);
      estado.textContent = res.length ? 'Usados recientemente' : 'Escribe para buscar.';
    }
    lista.innerHTML = res.map((f) => resultadoHtml(f, optsRes(f))).join('');
  }
  input.addEventListener('input', () => { buscar(); buscarMercado(); });
  lista.addEventListener('click', async (ev) => {
    const st = ev.target.closest('button.fav');
    if (st) {
      const id = st.dataset.fav;
      try {
        const quedo = await api.foods.toggleFavorito(id);
        if (!alive()) return;
        if (quedo) favs.add(id); else favs.delete(id);
        buscar();
        const nuevo = [...lista.querySelectorAll('button.fav')].find((x) => x.dataset.fav === id);
        if (nuevo) nuevo.focus({ preventScroll: true });
      } catch (e) { console.error(e); }
      return;
    }
    const b = ev.target.closest('button.result');
    if (!b) return;
    if (b.dataset.cid !== undefined) {
      const c = cortesVistos[Number(b.dataset.cid)];
      if (c) { opener = b; abrir(foodDeCorte(c)); }
      return;
    }
    if (b.dataset.pid !== undefined) {
      const p = prodsVistos[Number(b.dataset.pid)];
      if (p) { opener = b; abrir(foodDeProducto(p)); }
      return;
    }
    const f = catalogo.find((x) => String(x.id) === b.dataset.id);
    if (f) { opener = b; abrir(f); }
  });

  // ---- hoja del alimento ----
  let s = null; // { food, metodo, pesado, aceite }
  let guardando = false;

  // Bloquea el scroll del fondo mientras la hoja está abierta.
  let opener = null;
  const bloquear = () => {
    document.body.style.overflow = 'hidden';
    window.addEventListener('hashchange', desbloquear, { once: true });
  };
  function desbloquear() {
    document.body.style.overflow = '';
    window.removeEventListener('hashchange', desbloquear);
  }
  // Al cerrar no se enfoca el buscador (abriría el teclado): vuelve al resultado que abrió la hoja.
  let escaner = null;
  if (ctx.onLeave) ctx.onLeave(() => { if (escaner) { escaner.detener(); escaner = null; } desbloquear(); });
  function cerrar() {
    if (escaner) { escaner.detener(); escaner = null; }
    sheet.hidden = true; backdrop.hidden = true; sheet.innerHTML = ''; s = null;
    desbloquear();
    if (opener && opener.isConnected) opener.focus({ preventScroll: true });
    opener = null;
  }
  backdrop.addEventListener('click', cerrar);
  sheet.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') cerrar(); });

  // ---- crear / editar alimentos y recetas propios (solo modo personal) ----
  async function recargarCatalogo() {
    catalogo = (await api.foods.catalog()) || [];
    favs = new Set(await api.foods.favoritos());
    buscar();
  }
  function abrirFormulario(tipo, food, boton, codigo = null) {
    if (escaner) { escaner.detener(); escaner = null; }
    s = null;
    opener = boton || null;
    sheet.hidden = false; backdrop.hidden = false;
    bloquear();
    abrirCrear(sheet, {
      tipo, api, catalogo, food, codigo,
      onCerrar: cerrar,
      onGuardado: async (guardado) => {
        await recargarCatalogo();
        if (!alive()) return;
        const f = catalogo.find((x) => x.id === guardado.id) || guardado;
        cerrar();
        abrir(f);
      },
    });
  }
  function abrirEscanerHoja(boton) {
    s = null;
    opener = boton || null;
    sheet.hidden = false; backdrop.hidden = false;
    bloquear();
    escaner = abrirEscaner(sheet, {
      api, catalogo, onCerrar: cerrar,
      onAbrir: (f) => { cerrar(); abrir(f); },
      onCrear: (codigo) => abrirFormulario('alimento', { nombre: '', categoria: 'snack', listo: true, per100: {}, porciones: [] }, boton, codigo),
      onGuardado: async (guardado) => {
        await recargarCatalogo();
        if (!alive()) return;
        const f = catalogo.find((x) => x.id === guardado.id) || guardado;
        cerrar();
        abrir(f);
      },
    });
  }
  function abrirEtiquetaHoja(boton, nombre = '') {
    if (escaner) { escaner.detener(); escaner = null; }
    s = null;
    opener = boton || null;
    sheet.hidden = false; backdrop.hidden = false;
    bloquear();
    abrirEtiqueta(sheet, {
      api, nombre, onCerrar: cerrar,
      onGuardado: async (guardado) => {
        await recargarCatalogo();
        if (!alive()) return;
        const f = catalogo.find((x) => x.id === guardado.id) || guardado;
        cerrar();
        abrir(f);
      },
    });
  }
  if (modoLocal) {
    $('#no-etiqueta').addEventListener('click', (ev) => abrirEtiquetaHoja(ev.currentTarget, input.value.trim().slice(0, 80)));
    $('#no-escanear').addEventListener('click', (ev) => abrirEscanerHoja(ev.currentTarget));
    $('#escanear').addEventListener('click', (ev) => abrirEscanerHoja(ev.currentTarget));
    $('#crear-alimento').addEventListener('click', (ev) => abrirFormulario('alimento', null, ev.currentTarget));
    $('#crear-receta').addEventListener('click', (ev) => abrirFormulario('receta', null, ev.currentTarget));
  }
  let confirmaTimer = null;
  async function eliminarPropio(food, btn) {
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
      await api.foods.removeCustom(food.id);
      await recargarCatalogo();
      if (!alive()) return;
      cerrar();
    } catch (e) {
      if (!alive()) return;
      btn.disabled = false;
      sheet.querySelector('#e-agregar').textContent = e && e.message ? e.message : 'No se pudo eliminar.';
    }
  }

  function abrir(food) {
    const prefs = (ctx.profile && ctx.profile.pesado_pref) || {};
    s = {
      food,
      metodo: metodoInicial(food, recientes),
      pesado: pesadoInicial(food, prefs),
      aceite: 'nada',
    };
    const porciones = Array.isArray(food.porciones) ? food.porciones.filter((p) => p && Number(p.g) > 0) : [];
    const u = unidadDe(food);
    sheet.innerHTML = `<div class="sheet-head"><h2 id="sheet-nombre" tabindex="-1">${esc(food.nombre)}</h2>
        <button type="button" class="btn icon" id="cerrar" aria-label="Cerrar">×</button></div>
      ${estadoHtml(food)}${leyendaTienda(food)}${food.url && food.origen !== 'corte' && /^https:\/\//.test(food.url) ? `<p class="muted"><a href="${esc(food.url)}" target="_blank" rel="noopener noreferrer">Ver ficha de la tienda</a></p>` : ''}
      <div id="opciones">${opcionesHtml(food, s)}</div>
      <div class="field"><label for="gramos">${u === 'ml' ? 'Mililitros (ml)' : 'Gramos'}</label>
        <input id="gramos" inputmode="decimal" autocomplete="off" placeholder="Ej: ${u === 'ml' ? '250' : '150'}"></div>
      ${porciones.length ? `<div class="chips" id="porciones">${porciones.map((p) =>
        `<button type="button" class="chip" data-g="${esc(p.g)}"${pesadoDePorcion(p) ? ` data-pesado="${pesadoDePorcion(p)}"` : ''}>${esc(p.nombre)} (${esc(fmtN(p.g))} ${u})</button>`).join('')}</div>` : ''}
      <div class="preview-box" aria-live="polite"><p id="preview" class="preview"></p><p id="equiv" class="muted"></p><p id="origen" class="origen muted"></p></div>
      <p class="err" id="e-agregar" role="alert"></p>
      <button type="button" class="btn primary" id="agregar" disabled>${modoPlan ? 'Agregar al plan de' : 'Agregar a'} ${esc(NOMBRE_COMIDA[comida])}</button>
      ${modoLocal && esPropio(food) ? `<div class="sheet-acciones"><button type="button" class="btn" id="editar">Editar</button>
        <button type="button" class="btn peligro" id="eliminar">Eliminar</button></div>` : ''}`;
    sheet.hidden = false; backdrop.hidden = false;
    bloquear();
    const gramos = sheet.querySelector('#gramos');
    gramos.addEventListener('input', preview);
    sheet.querySelector('#cerrar').addEventListener('click', cerrar);
    sheet.querySelector('#opciones').addEventListener('click', (ev) => {
      const b = ev.target.closest('button[data-metodo]');
      if (!b || !s) return;
      s.metodo = b.dataset.metodo;
      if (!conAceite(s.metodo)) s.aceite = 'nada';
      sheet.querySelector('#opciones').innerHTML = opcionesHtml(s.food, s);
      preview();
    });
    sheet.querySelector('#opciones').addEventListener('change', (ev) => {
      if (!s) return;
      if (ev.target.name === 'pesado') s.pesado = ev.target.value;
      if (ev.target.name === 'aceite') s.aceite = ev.target.value;
      preview();
    });
    const pc = sheet.querySelector('#porciones');
    if (pc) pc.addEventListener('click', (ev) => {
      const b = ev.target.closest('button[data-g]');
      if (!b) return;
      gramos.value = fmtN(b.dataset.g);
      // La porción dice si su peso es crudo/seco o cocido: se ajusta "¿Cómo lo pesaste?".
      const pz = b.dataset.pesado;
      if (s && (pz === 'crudo' || pz === 'preparado') && s.pesado !== pz) {
        s.pesado = pz;
        sheet.querySelector('#opciones').innerHTML = opcionesHtml(s.food, s);
      }
      preview();
    });
    sheet.querySelector('#agregar').addEventListener('click', agregar);
    const bEd = sheet.querySelector('#editar');
    if (bEd) {
      bEd.addEventListener('click', () => abrirFormulario(food.receta ? 'receta' : 'alimento', food, opener));
      sheet.querySelector('#eliminar').addEventListener('click', (ev) => eliminarPropio(food, ev.currentTarget));
    }
    preview();
    sheet.querySelector('#sheet-nombre').focus();
  }

  function calcular() {
    const g = parseGramos(sheet.querySelector('#gramos').value);
    if (g == null) return null;
    const pesadoComo = s.metodo === 'crudo' ? 'crudo' : s.pesado;
    const aceite = conAceite(s.metodo) ? s.aceite : 'nada';
    const m = entryMacros({ food: s.food, metodo: s.metodo, pesadoComo, gramos: g, aceite });
    const base = per100For(s.food, pesadoComo === 'crudo' ? 'crudo' : s.metodo);
    return { g, pesadoComo, aceite, m, base };
  }

  function preview() {
    if (!s) return;
    const eq = sheet.querySelector('#equiv');
    const p = sheet.querySelector('#preview');
    const o = sheet.querySelector('#origen');
    const btn = sheet.querySelector('#agregar');
    const raw = sheet.querySelector('#gramos').value.trim();
    let r = null;
    try { r = calcular(); } catch (e) { console.error(e); }
    if (!r) {
      const u = unidadDe(s.food);
      p.textContent = raw ? `Ingresa ${u === 'ml' ? 'una cantidad' : 'un peso'} entre 1 y ${MAX_GRAMOS} ${u}.` : (u === 'ml' ? 'Ingresa los mililitros.' : 'Ingresa los gramos.');
      delete p.dataset.p; delete p.dataset.g;
      o.textContent = '';
      eq.textContent = '';
      btn.disabled = true;
      return;
    }
    const { g, m, base } = r;
    p.textContent = `${fmtN(g)} ${unidadDe(s.food)} → ${r0(m.k)} kcal · ${r0(m.p)} g proteína · ${r0(m.c)} g carb · ${r0(m.g)} g grasa`;
    p.dataset.p = m.p; p.dataset.g = m.g; p.dataset.k = m.k;
    eq.textContent = textoPeso(s.food, s.metodo, r);
    o.textContent = etiquetaOrigen(s.food, { ...base, origen: m.origen }); // fritura pesada cruda => estimado
    o.dataset.origen = m.origen;
    btn.disabled = guardando;
  }

  async function agregar() {
    if (!s || guardando) return;
    let r = null;
    try { r = calcular(); } catch (e) { console.error(e); }
    if (!r) { preview(); return; }
    const btn = sheet.querySelector('#agregar');
    const err = sheet.querySelector('#e-agregar');
    guardando = true; btn.disabled = true; err.textContent = '';
    let { food } = s;
    const { metodo, pesado } = s;
    const fecha = modoPlan ? fechaElegida : diaActivo(fechaElegida);
    try {
      if (food.corte) {
        // Corte genérico: se guarda como alimento propio (reutiliza el mismo corte y estado si ya existe).
        food = await asegurarCorte(api, food.corte);
        if (s) s.food = food;
        if (!catalogo.some((x) => x.id === food.id)) catalogo.push(food);
      } else if (food.mercado) {
        // Producto del mercado: se guarda solo como alimento propio (reutiliza el mismo producto si ya existe), sin formulario.
        food = await asegurarPropio(api, food.producto);
        if (s) s.food = food;
        if (!catalogo.some((x) => x.id === food.id)) catalogo.push(food);
      }
      if (modoPlan) {
        const dia = ((await api.plan.get(fecha, fecha)) || {})[fecha] || {};
        const item = { food_id: food.id, nombre: food.nombre, gramos: r.g, estado: metodo === 'crudo' || r.pesadoComo === 'crudo' ? 'crudo' : 'cocido' };
        if (metodo !== 'crudo') item.metodo = metodo;
        if (r.aceite !== 'nada') item.aceite = r.aceite;
        await api.plan.set(fecha, comida, [...(dia[comida] || []), item]);
      } else await api.diary.add({
        fecha, comida, food_id: food.id, nombre: food.nombre, metodo, pesado_como: r.pesadoComo,
        gramos: r.g, aceite: r.aceite, macros: { k: r.m.k, p: r.m.p, c: r.m.c, g: r.m.g }, origen: r.m.origen,
        ...conEstado(food, metodo, r.pesadoComo),
        ...(esLiquido(food) ? { unidad: 'ml' } : {}),
      });
    } catch (e) {
      guardando = false;
      if (!alive()) return;
      btn.disabled = false;
      err.textContent = e && e.code === 'offline' ? 'Sin conexión. Revisa tu internet.' : (modoPlan || (e && e.code === 'quota') || (s && s.food && (s.food.mercado || s.food.corte))) && e && e.message ? e.message : 'Algo falló, intenta de nuevo.';
      return;
    }
    const prof = ctx.profile;
    const prefs = (prof && prof.pesado_pref) || {};
    if (prof && metodo !== 'crudo' && prefs[food.id] !== pesado) {
      try {
        const saved = await api.profile.save({ ...prof, pesado_pref: { ...prefs, [food.id]: pesado } });
        if (ctx.setProfile) ctx.setProfile(saved);
        ctx.profile = saved;
      } catch (e) { console.error('No se pudo guardar la preferencia de pesado:', e); }
    }
    guardando = false;
    if (!alive()) return;
    if (modoPlan) { state.plan = { inicio: inicioSemana(fecha) }; location.hash = 'plan'; return; }
    state.dia = diaGuardado(fecha);
    location.hash = 'hoy';
  }

  // ---- carga: catálogo + diario reciente (una vez por visita) ----
  Promise.all([api.foods.catalog(), api.diary.range(addDays(hoy, -13), hoy).catch(() => []),
    modoLocal ? api.foods.favoritos().catch(() => []) : []]).then(([cat, rec, fv]) => {
    if (!alive()) return;
    catalogo = cat || [];
    favs = new Set(fv || []);
    recientes = rec || [];
    usados = usadosDe(recientes);
    listo = true;
    estado.textContent = '';
    buscar();
  }).catch((e) => {
    if (!alive()) return;
    estado.textContent = e && e.code === 'offline' ? 'Sin conexión. No pudimos cargar el catálogo.' : 'No pudimos cargar el catálogo.';
    estado.classList.add('err');
  });
}
