// Vista "Plan" (solo modo personal): plan semanal de comidas, "Completar semana" y lista de compras.
// Cuelga de Semana: no tiene entrada propia en el menú (se llega desde Semana o desde Comer).
import { iconoComida, emojiSeccion, ilustracion, emojiPorNombre, emojiAlimento } from './iconos.js';
import { esc, FLECHA_VOLVER } from './html.js';
import { state } from './state.js';
import { fmtN } from './progreso.js';
import { abrirVariedad } from './planprefs.js';
import { abrirDetalleComida } from './comida.js';
import { recetaDeComida } from '../lib/recetas.js';
import { esLiquido } from '../lib/unidad.js';
import { todayCL, addDays, fmtCL } from '../lib/dates.js';
import { tituloDia, chipMetodo, usadosDe } from '../lib/diario.js';
import { etiquetaPeso, estadoDe, esSeco } from '../lib/estado.js';
import {
  COMIDAS_PLAN, inicioSemana, diasSemana, totalDia, totalComida, mapaCatalogo, completarSemana, textoResumenPrefs, resumenPrefs, prefsVacias,
} from '../lib/plan.js';
import { listaSemana, listaSemanaTexto, progresoCompras, fmtCLP } from '../lib/compras.js';
import { precios as cargarPreciosRef, textoAvisoPrecios } from '../lib/precios.js';

const r0 = (x) => Math.round(Number(x) || 0);
const NOMBRE = Object.fromEntries(COMIDAS_PLAN);
const metasDe = (p) => (p && p.metas) || { k: 0, p: 0, c: 0, g: 0 };
const tituloFecha = (f, hoy) => (f === hoy ? `Hoy ${fmtCL(f).slice(0, 5)}` : tituloDia(f, hoy).replace(/-\d{4}$/, ''));
export const rangoSemana = (inicio) => `${fmtCL(inicio)} al ${fmtCL(addDays(inicio, 6))}`;

function itemHtml(it, i, food) {
  const chip = chipMetodo({ metodo: it.metodo, pesado_como: it.estado === 'crudo' ? 'crudo' : 'preparado', seco: it.estado === 'crudo' && esSeco(food) });
  // Estado de lo que se pesó (Crudo, En crudo (seco), Cocido); solo para alimentos con estado.
  const etq = !food ? '' : etiquetaPeso(food, it.estado === 'cocido' ? 'cocido' : 'crudo');
  return `<li class="plan-item" data-i="${i}"><span class="plan-item-n">${esc(it.nombre)}</span>
    <span class="plan-item-m muted">${esc(fmtN(it.gramos))} ${esLiquido(food) ? 'ml' : 'g'}${chip ? ` · ${esc(chip)}` : ''}${etq ? ` · <span class="chip-sm estado" data-estado="${estadoDe(food) === 'cocido' || it.estado === 'cocido' ? 'cocido' : 'crudo'}">${esc(etq)}</span>` : ''}</span>
    <button type="button" class="del" data-quitar="${i}" aria-label="Quitar ${esc(it.nombre)}">×</button></li>`;
}

// Nombre de la receta de la comida (debajo del título): 'Pollo a la plancha con arroz y ensalada · 25 min'.
function recetaLinea(id, items, catalogo, fecha) {
  const r = recetaDeComida({ comida: id, items, catalogo, semilla: fecha });
  return r ? `<p class="plan-receta" data-receta="${id}"><span aria-hidden="true">🍳</span> ${esc(r.nombre)} <span class="muted">· ${r.tiempo} min</span></p>` : '';
}

export function diaHtml({ fecha, hoy, dia, catalogo, metas, dias }) {
  const tot = totalDia(dia, catalogo);
  const pct = metas.k > 0 ? Math.min(100, Math.round((tot.k / metas.k) * 100)) : 0;
  const vacio = !Object.values(dia || {}).some((l) => l && l.length);
  const pasado = fecha > hoy;
  const comidas = COMIDAS_PLAN.map(([id, nombre]) => {
    const items = (dia && dia[id]) || [];
    const k = r0(totalComida(items, catalogo).k);
    return `<div class="plan-comida" data-comida="${id}">
      <div class="plan-comida-head"><span class="comida-ico c-${id}" aria-hidden="true">${iconoComida(id)}</span><h3>${nombre}</h3><span class="muted">${k} kcal</span></div>
      ${items.length ? recetaLinea(id, items, catalogo, fecha) : ''}
      ${items.length ? `<ul class="plan-items">${items.map((it, i) => itemHtml(it, i, mapaCatalogo(catalogo).get(it.food_id))).join('')}</ul>` : ''}
      <div class="plan-acciones"><button type="button" class="btn" data-agregar="${id}">Agregar</button>
        ${items.length ? `<button type="button" class="btn" data-detalle="${id}">Receta y macros</button>` : ''}
        ${items.length ? `<button type="button" class="btn" data-diario="${id}"${pasado ? ' disabled' : ''}>Al diario</button>` : ''}</div>
    </div>`;
  }).join('');
  const otros = dias.filter((f) => f !== fecha);
  return `<section class="card plan-dia" data-fecha="${esc(fecha)}" aria-label="${esc(tituloFecha(fecha, hoy))}">
    <div class="plan-dia-head"><h2>${esc(tituloFecha(fecha, hoy))}</h2>
      <span class="plan-total" data-k="${tot.k}" data-p="${tot.p}">${r0(tot.k)} / ${r0(metas.k)} kcal · P ${r0(tot.p)} / ${r0(metas.p)} g</span></div>
    <div class="plan-meter" aria-hidden="true"><i style="width:${pct}%"></i></div>
    ${comidas}
    <div class="plan-dia-acc">
      ${vacio ? '' : `<div class="plan-copiar"><label class="sr" for="cp-${esc(fecha)}">Copiar día a</label>
        <select id="cp-${esc(fecha)}" data-copiar-sel>${otros.map((f) => `<option value="${esc(f)}">${esc(tituloFecha(f, hoy))}</option>`).join('')}</select>
        <button type="button" class="btn" data-copiar>Copiar día</button></div>
      <div class="plan-acciones"><button type="button" class="btn" data-diario-dia${pasado ? ' disabled' : ''}>Pasar al diario</button>
        <button type="button" class="btn peligro" data-vaciar>Vaciar día</button></div>`}
    </div>
  </section>`;
}

export function propuestaHtml(res, { hoy, metas, catalogo, conSeleccion }) {
  const conCambios = res.dias.filter((d) => d.agregados > 0);
  const avisos = res.avisos.map((a) => `<p class="muted">${esc(a)}</p>`).join('');
  if (!conCambios.length) {
    return `<section class="card plan-propuesta" id="propuesta"><h2>Completar semana</h2>
      <p class="muted">${conSeleccion ? 'No hay huecos que completar con tu selección de alimentos.' : 'No hay huecos que completar con tus alimentos favoritos y usados.'}</p>${avisos}
      <button type="button" class="btn" data-descartar-todo>Cerrar</button></section>`;
  }
  const dias = conCambios.map((d) => {
    const comidas = COMIDAS_PLAN.filter(([id]) => d.comidas[id]).map(([id, nombre]) => `<div class="plan-prop-comida"><h3>${nombre}</h3>${recetaLinea(id, d.comidas[id], catalogo, d.fecha)}
      <ul class="plan-items">${d.comidas[id].map((it, i) => itemHtml(it, i, mapaCatalogo(catalogo).get(it.food_id)).replace(/<button[\s\S]*?<\/button>/, '')).join('')}</ul></div>`).join('');
    return `<div class="plan-prop-dia" data-fecha="${esc(d.fecha)}"><div class="plan-dia-head"><h3>${esc(tituloFecha(d.fecha, hoy))}</h3>
        <span class="plan-total">${r0(d.total.k)} / ${r0(metas.k)} kcal · P ${r0(d.total.p)} / ${r0(metas.p)} g</span></div>
      <p class="muted">${d.cumple ? 'Queda dentro de ±5 % de tus metas.' : 'Queda cerca de tus metas, pero fuera de ±5 %.'}</p>
      ${comidas}
      <div class="plan-acciones"><button type="button" class="btn primary" data-aceptar="${esc(d.fecha)}">Aceptar</button>
        <button type="button" class="btn" data-descartar="${esc(d.fecha)}">Descartar</button></div></div>`;
  }).join('');
  return `<section class="card plan-propuesta" id="propuesta"><h2>Propuesta</h2>
    <p class="muted">Revisa cada día: aceptas o descartas. Nada se guarda hasta que aceptes.</p>${avisos}${dias}
    <div class="plan-acciones"><button type="button" class="btn" data-aceptar-todo>Aceptar todos</button>
      <button type="button" class="btn" data-descartar-todo>Descartar todo</button></div></section>`;
}

// Lista de compras (pestaña "Lista de compras"): se calcula sola desde el plan; no pide precios ni cantidades.
export const AVISO_ESTIMADO = 'Es un estimado referencial, no un precio de venta. En despensa y suplementos se calcula proporcional a lo que usas en la semana.';
const miniEmoji = (it, catalogo) => {
  if (it.tipo === 'suplemento') return emojiPorNombre(it.nombre) || '💊';
  const f = catalogo && catalogo.get ? catalogo.get(it.food_id) : null;
  return emojiPorNombre(it.nombre) || emojiAlimento(f);
};
const precioLinea = (it) => (it.estimado != null ? `<span class="compra-est" data-costo="${esc(it.clave)}">~${esc(fmtCLP(it.estimado))}</span>` : '<span class="compra-sinp" data-costo="">sin precio</span>');
const totalSec = (s) => (s.total > 0 ? `~${fmtCLP(s.total)}${s.sinPrecio ? ` + ${s.sinPrecio} sin precio` : ''}` : s.sinPrecio ? `${s.sinPrecio} sin precio` : '');

export function progresoHtml(lista, checks) {
  const p = progresoCompras(lista, checks);
  return `<span id="compra-progreso">${p.hechas} de ${p.total} ${p.total === 1 ? 'comprado' : 'comprados'}</span>`;
}

export function listaHtml(lista, checks, { compartir, catalogo, aviso } = {}) {
  if (!lista.secciones.length) {
    return `<section class="card" id="compras"><h2>Lista de compras</h2>
      <div class="vacio" id="compras-vacia">${ilustracion('lista')}<h3 class="vacio-t">Tu lista está vacía</h3>
        <p class="vacio-x">Aún no hay nada en el plan de esta semana. Arma tus comidas y aquí aparece lo que debes comprar.</p>
        <button type="button" class="btn primary" data-tab="plan">Armar el plan</button></div></section>`;
  }
  const p = progresoCompras(lista, checks);
  const secs = lista.secciones.map((s) => `<section class="compra-seccion" data-seccion="${esc(s.id)}" aria-label="${esc(s.nombre)}">
    <h3 class="compra-sec"><span class="compra-emoji" aria-hidden="true">${emojiSeccion(s.id)}</span><span class="compra-sec-n">${esc(s.nombre)}</span><span class="compra-sec-t">${esc(totalSec(s))}</span></h3>
    <ul class="compra-lista">${s.items.map((it) => `
      <li class="compra-item${checks[it.clave] ? ' hecho' : ''}" data-food="${esc(it.food_id || it.id)}" data-tipo="${esc(it.tipo)}">
        <label class="compra-check"><input type="checkbox" data-clave="${esc(it.clave)}"${checks[it.clave] ? ' checked' : ''} aria-label="Comprado: ${esc(it.nombre)}">
          <span class="compra-ico" aria-hidden="true">${miniEmoji(it, catalogo)}</span>
          <span class="compra-cuerpo"><span class="compra-n">${esc(it.nombre)}</span>
            <span class="compra-g">${esc(it.compra.texto)}</span>
            ${it.compra.extra ? `<span class="compra-x muted">${esc(it.compra.extra)}</span>` : ''}</span>
          ${precioLinea(it)}</label>
      </li>`).join('')}</ul></section>`).join('');
  return `<section class="card compras" id="compras"><h2>Lista de compras</h2>
    <div class="compras-resumen">
      <div class="compras-total"><span class="muted">Total estimado de la semana</span>
        <p class="compra-total" id="compra-total">${lista.total != null ? `<b>${esc(fmtCLP(lista.total))}</b>` : '<b>—</b>'}</p>
        <span class="chip-sm est">estimado referencial</span>
        ${lista.parcial ? `<span class="compra-parcial" id="compra-parcial">Parcial: ${lista.sinPrecio} ${lista.sinPrecio === 1 ? 'línea' : 'líneas'} sin precio</span>` : ''}</div>
      <div class="compras-prog"><div class="plan-meter" aria-hidden="true"><i id="compra-barra" style="width:${p.pct}%"></i></div>${progresoHtml(lista, checks)}</div></div>
    <p class="muted compras-aviso" id="compras-aviso">${esc(aviso || '')} ${esc(AVISO_ESTIMADO)}</p>
    ${secs}
    <div class="plan-acciones"><button type="button" class="btn primary" id="copiar-lista">Copiar lista</button>
      ${compartir ? '<button type="button" class="btn" id="compartir-lista">Compartir</button>' : ''}</div>
    <p class="err" id="compras-msg" role="status"></p>
    <textarea id="copiar-respaldo" class="plan-texto" readonly hidden aria-label="Lista de compras en texto"></textarea></section>`;
}

async function copiarTexto(texto, respaldo) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(texto); return true; }
  } catch { /* cae al respaldo */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = texto; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    if (ok) return true;
  } catch { /* sin permiso: se muestra el texto */ }
  if (respaldo) { respaldo.value = texto; respaldo.hidden = false; respaldo.focus(); respaldo.select(); }
  return false;
}

export function mountPlan(el, ctx) {
  const { api } = ctx;
  const alive = ctx.alive || (() => true);
  if (!api.local || !api.plan || !api.shopping) {
    el.innerHTML = '<section class="msg"><h1>Plan</h1><p>Esta sección está disponible en el modo personal de Forja.</p></section>';
    return;
  }
  const hoy = todayCL();
  const st = {
    inicio: (state.plan && state.plan.inicio) || inicioSemana(hoy), tab: (state.plan && state.plan.tab) || 'plan',
    plan: {}, prefs: prefsVacias(), catalogo: new Map(), favs: [], usados: new Map(), metas: metasDe(ctx.profile), checks: {}, precios: new Map(), suplementos: [], propuesta: null, listo: false,
  };
  const guardarNav = () => { state.plan = { inicio: st.inicio, tab: st.tab }; };
  guardarNav();
  el.innerHTML = `<section class="plan"><h1>Plan</h1>
    <a class="volver" href="#semana">${FLECHA_VOLVER}<span>Volver a Semana</span></a>
    <header class="dia-nav plan-nav">
      <button class="btn icon" type="button" id="sem-prev" aria-label="Semana anterior">‹</button>
      <h2 id="sem-titulo"></h2>
      <button class="btn icon" type="button" id="sem-next" aria-label="Semana siguiente">›</button>
    </header>
    <div class="seg plan-tabs" role="tablist" aria-label="Secciones del plan">
      <button type="button" class="btn" role="tab" id="tab-plan" data-tab="plan">Plan</button>
      <button type="button" class="btn" role="tab" id="tab-compras" data-tab="compras">Lista de compras</button></div>
    <p class="err" id="plan-err" role="alert"></p>
    <p class="muted" id="plan-msg" role="status"></p>
    <div id="plan-body"><p class="muted">Cargando…</p></div>
  </section>`;
  const $ = (s) => el.querySelector(s);
  const body = $('#plan-body');
  const fechas = () => diasSemana(st.inicio);
  const falla = (e) => { $('#plan-err').textContent = e && e.message ? e.message : 'Algo falló, intenta de nuevo.'; };
  const dice = (t) => { $('#plan-msg').textContent = t || ''; };
  const limpiar = () => { $('#plan-err').textContent = ''; dice(''); };

  function listaActual() {
    return listaSemana({ plan: st.plan, catalogo: st.catalogo, desde: st.inicio, hasta: addDays(st.inicio, 6), preciosMapa: st.precios, suplementos: st.suplementos });
  }

  function pintar() {
    $('#sem-titulo').textContent = rangoSemana(st.inicio);
    for (const t of el.querySelectorAll('[data-tab]')) { const on = t.dataset.tab === st.tab; t.setAttribute('aria-selected', on ? 'true' : 'false'); t.setAttribute('aria-pressed', on ? 'true' : 'false'); }
    if (!st.listo) return;
    if (st.tab === 'compras') {
      body.innerHTML = listaHtml(listaActual(), st.checks, { compartir: typeof navigator !== 'undefined' && typeof navigator.share === 'function', catalogo: st.catalogo, aviso: textoAvisoPrecios(st.precios, fmtCL) });
      return;
    }
    const dias = fechas();
    const hayHoy = dias.some((f) => f >= hoy);
    body.innerHTML = `<div class="plan-herr"><button type="button" class="btn" id="completar"${hayHoy ? '' : ' disabled'}>Completar semana</button>
        <button type="button" class="btn" id="alimentos">Alimentos de mi plan</button>
        <button type="button" class="btn" id="variedad">Variedad de alimentos</button></div>
      <p class="muted" id="variedad-resumen">${esc(textoResumenPrefs(st.prefs))}</p>
      <div id="propuesta-box">${st.propuesta ? propuestaHtml(st.propuesta, { hoy, metas: st.metas, catalogo: st.catalogo, conSeleccion: resumenPrefs(st.prefs).alimentos > 0 }) : ''}</div>
      ${dias.map((f) => diaHtml({ fecha: f, hoy, dia: st.plan[f] || {}, catalogo: st.catalogo, metas: st.metas, dias })).join('')}`;
  }

  async function cargarPlan() {
    st.plan = (await api.plan.get(st.inicio, addDays(st.inicio, 6))) || {};
  }
  async function irSemana(inicio) {
    st.inicio = inicio; st.propuesta = null; guardarNav(); limpiar();
    try { await cargarPlan(); } catch (e) { if (alive()) falla(e); return; }
    if (alive()) pintar();
  }
  async function guardarComida(fecha, comida, items) {
    await api.plan.set(fecha, comida, items);
    const dia = { ...(st.plan[fecha] || {}) };
    if (items.length) dia[comida] = items; else delete dia[comida];
    if (Object.keys(dia).length) st.plan[fecha] = dia; else delete st.plan[fecha];
  }

  $('#sem-prev').addEventListener('click', () => irSemana(addDays(st.inicio, -7)));
  $('#sem-next').addEventListener('click', () => irSemana(addDays(st.inicio, 7)));
  el.querySelector('.plan-tabs').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-tab]');
    if (!b) return;
    st.tab = b.dataset.tab; guardarNav(); limpiar(); pintar();
  });

  // Doble toque para acciones que reemplazan o borran.
  const timers = new WeakMap();
  function confirmar(btn, aviso) {
    if (btn.dataset.confirmar === '1') { clearTimeout(timers.get(btn)); return true; }
    const antes = btn.textContent;
    btn.dataset.confirmar = '1'; btn.textContent = aviso;
    timers.set(btn, setTimeout(() => { if (btn.isConnected) { btn.dataset.confirmar = ''; btn.textContent = antes; } }, 4000));
    return false;
  }

  async function aplicarDiario(fecha, comida) {
    const r = await api.plan.aplicarAlDiario(fecha, comida);
    const n = r.agregadas;
    dice(n ? `Se pasaron ${n} ${n === 1 ? 'ítem' : 'ítems'} al diario de ${tituloFecha(fecha, hoy).toLowerCase()}.${r.omitidas ? ` ${r.omitidas} se omitieron porque el alimento ya no existe.` : ''}` : 'No había nada que pasar al diario.');
  }

  async function aceptar(fecha) {
    const d = st.propuesta && st.propuesta.dias.find((x) => x.fecha === fecha);
    if (!d) return;
    for (const [comida, items] of Object.entries(d.comidas)) await guardarComida(fecha, comida, [...((st.plan[fecha] || {})[comida] || []), ...items]);
    st.propuesta.dias = st.propuesta.dias.filter((x) => x.fecha !== fecha);
    if (!st.propuesta.dias.some((x) => x.agregados > 0)) st.propuesta = null;
  }

  function proponer() {
    const m = st.metas;
    if (!(m.k > 0) || !(m.p > 0)) { falla({ message: 'Para completar la semana necesito tus metas de calorías y proteína. Revísalas en Perfil.' }); return; }
    const futuras = fechas().filter((f) => f >= hoy);
    st.propuesta = completarSemana({ fechas: futuras, metas: m, plan: st.plan, favoritos: st.favs, usados: st.usados, catalogo: st.catalogo, prefs: st.prefs });
    pintar();
    const box = $('#propuesta'); if (box) box.scrollIntoView({ block: 'start' });
  }

  body.addEventListener('click', async (ev) => {
    const t = ev.target.closest('button');
    if (!t || !body.contains(t)) return;
    const card = t.closest('[data-fecha]');
    const fecha = card ? card.dataset.fecha : null;
    limpiar();
    try {
      if (t.id === 'completar') {
        proponer();
      } else if (t.id === 'alimentos') {
        state.seleccion = { desde: 'plan', comida: 'desayuno' };
        guardarNav();
        location.hash = 'alimentos';
      } else if (t.id === 'variedad') {
        abrirVariedad({ el, api, catalogo: st.catalogo, favs: st.favs, prefs: st.prefs, onGuardar: (p) => { st.prefs = p; st.propuesta = null; pintar(); dice('Selección guardada.'); } });
      } else if (t.dataset.detalle) {
        abrirDetalleComida({ el, comida: t.dataset.detalle, fecha, items: (st.plan[fecha] || {})[t.dataset.detalle] || [], catalogo: st.catalogo, titulo: `${NOMBRE[t.dataset.detalle]} · ${tituloFecha(fecha, hoy)}` });
      } else if (t.dataset.aceptar !== undefined) {
        await aceptar(t.dataset.aceptar); pintar();
      } else if (t.dataset.descartar !== undefined) {
        st.propuesta.dias = st.propuesta.dias.filter((x) => x.fecha !== t.dataset.descartar);
        if (!st.propuesta.dias.some((x) => x.agregados > 0)) st.propuesta = null;
        pintar();
      } else if (t.dataset.aceptarTodo !== undefined) {
        for (const d of [...st.propuesta.dias]) if (d.agregados > 0) await aceptar(d.fecha);
        st.propuesta = null; pintar();
      } else if (t.dataset.descartarTodo !== undefined) {
        st.propuesta = null; pintar();
      } else if (t.dataset.agregar) {
        state.comer = { fecha, comida: t.dataset.agregar, plan: true };
        guardarNav();
        location.hash = 'comer';
      } else if (t.dataset.quitar !== undefined) {
        const comida = t.closest('[data-comida]').dataset.comida;
        const items = ((st.plan[fecha] || {})[comida] || []).filter((_, i) => String(i) !== t.dataset.quitar);
        await guardarComida(fecha, comida, items); pintar();
      } else if (t.dataset.copiar !== undefined) {
        const destino = card.querySelector('[data-copiar-sel]').value;
        if ((st.plan[destino] && Object.keys(st.plan[destino]).length) && !confirmar(t, 'Reemplaza el día. Toca otra vez')) return;
        await api.plan.copiarDia(fecha, destino);
        await cargarPlan(); pintar();
        dice(`Se copió el día a ${tituloFecha(destino, hoy).toLowerCase()}.`);
      } else if (t.dataset.vaciar !== undefined) {
        if (!confirmar(t, 'Toca otra vez para vaciar')) return;
        await api.plan.clear(fecha);
        delete st.plan[fecha]; pintar();
      } else if (t.dataset.diario !== undefined) {
        await aplicarDiario(fecha, t.dataset.diario);
      } else if (t.dataset.diarioDia !== undefined) {
        await aplicarDiario(fecha);
      } else if (t.id === 'copiar-lista') {
        const texto = listaSemanaTexto(listaActual(), { rango: rangoSemana(st.inicio), aviso: textoAvisoPrecios(st.precios, fmtCL) });
        const ok = await copiarTexto(texto, $('#copiar-respaldo'));
        $('#compras-msg').textContent = ok ? 'Lista copiada.' : 'No se pudo copiar automáticamente: copia el texto de abajo.';
        $('#compras-msg').classList.toggle('ok', ok);
      } else if (t.id === 'compartir-lista') {
        try {
          await navigator.share({ title: 'Lista de compras', text: listaSemanaTexto(listaActual(), { rango: rangoSemana(st.inicio), aviso: textoAvisoPrecios(st.precios, fmtCL) }) });
        } catch (e) { if (!e || e.name !== 'AbortError') $('#compras-msg').textContent = 'No se pudo compartir.'; }
      }
    } catch (e) { if (alive()) falla(e); }
  });

  body.addEventListener('change', async (ev) => {
    const t = ev.target;
    try {
      if (t.matches && t.matches('input[data-clave]')) {
        await api.shopping.setCheck(t.dataset.clave, t.checked);
        if (t.checked) st.checks[t.dataset.clave] = true; else delete st.checks[t.dataset.clave];
        t.closest('.compra-item').classList.toggle('hecho', t.checked);
        const lista = listaActual();
        const p = progresoCompras(lista, st.checks);
        const prog = body.querySelector('#compra-progreso'); if (prog) prog.textContent = `${p.hechas} de ${p.total} ${p.total === 1 ? 'comprado' : 'comprados'}`;
        const barra = body.querySelector('#compra-barra'); if (barra) barra.style.width = `${p.pct}%`;
      }
    } catch (e) { if (alive()) falla(e); }
  });

  Promise.all([
    api.plan.get(st.inicio, addDays(st.inicio, 6)), api.foods.catalog(), api.foods.favoritos().catch(() => []),
    api.diary.range(addDays(hoy, -28), hoy).catch(() => []), api.profile.get().catch(() => null),
    api.shopping.getChecks(), cargarPreciosRef(ctx.fetchFn ? { fetchFn: ctx.fetchFn } : {}), api.plan.getPrefs ? api.plan.getPrefs().catch(() => null) : null,
    api.supplements ? api.supplements.list().catch(() => []) : [],
  ]).then(([plan, cat, favs, rec, perfil, checks, precios, prefs, supl]) => {
    if (!alive()) return;
    st.plan = plan || {};
    st.catalogo = mapaCatalogo(cat || []);
    st.favs = favs || [];
    st.usados = usadosDe(rec || []);
    st.metas = metasDe(perfil || ctx.profile);
    st.checks = checks || {};
    st.precios = precios || new Map();
    st.suplementos = supl || [];
    st.prefs = prefs || prefsVacias();
    st.listo = true;
    pintar();
    if (state.autogenerar) { state.autogenerar = false; if (st.tab === 'plan') proponer(); }
  }).catch((e) => {
    if (!alive()) return;
    body.innerHTML = `<p class="err" role="alert">${esc(e && e.message ? e.message : 'No pudimos cargar el plan.')}</p>`;
  });
  pintar();
}
