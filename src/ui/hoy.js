// Vista "Hoy": navegación de días, anillo de calorías, macros, comidas y agua.
import { esc } from './html.js';
import { state } from './state.js';
import { todayCL, addDays, diaCorto } from '../lib/dates.js';
import { abrirEditarEntrada } from './editarentrada.js';
import { mountSuplementosHoy } from './suplementos.js';
import { cargarDatos, referenciaMantenimiento, parseNum, fmtN } from './progreso.js';
import { targetsParaFecha } from '../lib/metas.js';
import { promedioSemana, alertas as calcAlertas, limpiarPesos } from '../lib/coach.js';
import { etiquetaEntrada } from '../lib/estado.js';
import { iconoComida, vacioHtml } from './iconos.js';
import { COMIDAS, comidaPorHora, tituloDia, diaActivo, diaGuardado, sumarMacros, escalaDisco, chipMetodo, metaVasos, ML_VASO } from '../lib/diario.js';

// Colores de macros: tokens --macro-p/c/g en styles.css (clases .mp, .mc, .mg), iguales en toda la app.
const MACROS = [
  ['p', 'Proteína', 'Prot.'],
  ['c', 'Carbohidratos', 'Carbos'],
  ['g', 'Grasa', 'Grasa'],
];
const r0 = (x) => Math.round(Number(x) || 0);
const fmtG = (n) => { const x = Number(n); return Number.isFinite(x) ? String(Math.round(x * 10) / 10).replace('.', ',') : '0'; };

// Anillo de calorías en SVG: el arco muestra lo comido respecto de la meta (se detiene en 100 %).
export function ringSvg(tot, metas) {
  const meta = Number(metas.k) || 0;
  const real = meta > 0 ? (Number(tot.k) || 0) / meta : 0;
  const pct = Math.round(real * 100);
  const sobre = real > 1;
  const C = Math.round(2 * Math.PI * 74 * 10) / 10;
  const dash = Math.round(C * Math.min(1, Math.max(0, real)) * 10) / 10;
  return `<svg class="ring" viewBox="0 0 180 180" role="img" aria-label="${pct} % de la meta de calorías">
    <defs><linearGradient id="ring-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FF4A1C"/><stop offset=".55" stop-color="#FF8A1F"/><stop offset="1" stop-color="#FFC247"/></linearGradient></defs>
    <circle class="ring-pista" cx="90" cy="90" r="74" fill="none" stroke-width="14"/>
    <circle class="ring-arco${sobre ? ' sobre' : ''}" data-pct="${pct}" cx="90" cy="90" r="74" fill="none" stroke-width="14" stroke-linecap="round" stroke-dasharray="${dash} ${C}" transform="rotate(-90 90 90)"/>
  </svg>`;
}

function entradaHtml(e, editable = false) {
  const chip = chipMetodo(e);
  const estado = etiquetaEntrada(e); // Crudo / En crudo (seco) / Cocido; las entradas antiguas no lo traen
  const m = e.macros || {};
  const tag = editable ? 'button type="button" class="entry-main entry-edit" aria-label="Editar ' + esc(e.nombre) + '"' : 'div class="entry-main"';
  return `<li class="entry" data-id="${esc(e.id)}">
    <${tag} data-id="${esc(e.id)}">
      <span class="entry-nombre">${esc(e.nombre)}</span>
      <span class="entry-meta"><span class="muted">${esc(fmtG(e.gramos))} ${e.unidad === 'ml' ? 'ml' : 'g'}</span>${chip ? ` <span class="chip-sm">${esc(chip)}</span>` : ''}${estado ? ` <span class="chip-sm estado" data-estado="${e.estado === 'cocido' ? 'cocido' : 'crudo'}">${esc(estado)}</span>` : ''}${e.origen === 'estimado' ? ' <span class="chip-sm est">estimado</span>' : ''}</span>
    </${editable ? 'button' : 'div'}>
    <div class="entry-num"><span class="entry-k"><b>${r0(m.k)}</b> kcal</span><span class="entry-macros"><i class="mp">P ${r0(m.p)}</i><i class="mc">C ${r0(m.c)}</i><i class="mg">G ${r0(m.g)}</i></span></div>
    <button class="del" type="button" data-id="${esc(e.id)}" aria-label="Eliminar ${esc(e.nombre)}">×</button>
  </li>`;
}

// Franja de 7 días (solo modo personal): estado de cada día y registro rápido del peso de hoy.
export function tiraHtml(prom, { seleccionado, pesoHoy } = {}) {
  const nombres = { sin: 'sin registro', bajo: 'bajo la meta', meta: 'en la meta', sobre: 'sobre la meta' };
  const dias = prom.dias.map((d) => {
    const etiqueta = `${tituloDia(d.fecha, prom.dias[6].fecha)}: ${d.registrado ? `${d.kcal} kcal, ${nombres[d.estado]}` : 'sin registro'}`;
    return `<button type="button" class="tira-dia e-${d.registrado ? d.estado : 'sin'}${d.fecha === seleccionado ? ' sel' : ''}" data-fecha="${esc(d.fecha)}" aria-label="${esc(etiqueta)}"${d.fecha === seleccionado ? ' aria-current="date"' : ''}>
      <span class="tira-d">${esc(diaCorto(d.fecha))}</span><span class="tira-pip" aria-hidden="true"></span></button>`;
  }).join('');
  const peso = pesoHoy != null
    ? `<span id="hoy-peso-txt">Peso de hoy: <b>${esc(fmtN(pesoHoy))} kg</b></span><button class="link" type="button" id="hoy-peso-abrir">Cambiar</button>`
    : '<button class="btn" type="button" id="hoy-peso-abrir">Registrar peso de hoy</button>';
  return `<div class="tira-dias" role="group" aria-label="Últimos 7 días">${dias}</div>
    <div class="tira-peso">${peso}</div>
    <form id="hoy-peso-form" class="tira-form" hidden novalidate><label class="sr" for="hoy-peso-kg">Peso de hoy (kg)</label>
      <input id="hoy-peso-kg" inputmode="decimal" autocomplete="off" placeholder="Peso en kg"><button class="btn primary" type="submit" id="hoy-peso-guardar">Guardar</button></form>
    <p class="err" id="hoy-peso-msg" role="alert"></p>`;
}

export function alertaHoyHtml(lista) {
  const a = (lista || []).find((x) => x.nivel === 'atencion');
  return a ? `<a class="card alerta atencion" href="#semana" data-id="${esc(a.id)}"><h2>${esc(a.titulo)}</h2><p>${esc(a.texto)}</p><span class="link-txt">Ver Semana</span></a>` : '';
}

const metasDe = (profile, fecha) => (profile ? targetsParaFecha(profile, fecha || todayCL()) : { k: 0, p: 0, c: 0, g: 0 });

export function kcalHtml(tot, metas) {
  const resto = r0(metas.k) - r0(tot.k);
  const centro = resto >= 0
    ? `<div class="kcal-num" id="kcal-num">${resto}</div><p class="kcal-txt" id="kcal-txt">kcal disponibles de ${r0(metas.k)}</p>`
    : `<div class="kcal-num sobre" id="kcal-num">${-resto}</div><p class="kcal-txt" id="kcal-txt">kcal sobre la meta</p>`;
  return `<div class="ring-wrap"><div id="ring-box">${ringSvg(tot, metas)}</div><div class="ring-center">${centro}</div></div>
    <div class="kcal-stats"><div><span class="stat-lbl">Comido</span><b class="stat-val">${r0(tot.k)}</b></div><div><span class="stat-lbl">Meta</span><b class="stat-val">${r0(metas.k)}</b></div></div>`;
}

export function metersHtml(tot, metas) {
  return MACROS.map(([k, nombre, corto]) => {
    const pct = Math.min(100, escalaDisco(tot[k], metas[k]).pct);
    return `<div class="macro m${k}"><div class="meter-row"><span class="macro-n"><span class="macro-dot" aria-hidden="true"></span><span aria-hidden="true">${corto}</span><span class="sr">${nombre}</span></span></div>
      <span class="meter-val" id="m-${k}"><b>${r0(tot[k])}</b> / ${r0(metas[k])} g</span>
      <div class="meter"><i data-macro="${k}" data-pct="${pct}" style="--w:${pct}%"></i></div></div>`;
  }).join('');
}

export function comidasHtml(entries, editable = false) {
  return COMIDAS.map(([id, nombre]) => {
    const es = entries.filter((e) => e.comida === id);
    const k = r0(sumarMacros(es).k);
    return `<section class="card comida" data-comida="${id}">
      <div class="comida-head"><span class="comida-ico c-${id}" aria-hidden="true">${iconoComida(id)}</span><h2>${nombre}</h2><span class="comida-k"><b>${k}</b> kcal</span></div>
      ${es.length ? `<ul class="entries">${es.map((e) => entradaHtml(e, editable)).join('')}</ul>` : ''}
      <button class="btn agregar" type="button" data-comida="${id}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 5v14M5 12h14"/></svg>Agregar</button>
    </section>`;
  }).join('');
}

// Actualiza anillo y medidores en el mismo nodo para que el arco y las barras se animen (transición CSS) en vez de repintarse.
export function actualizarHero(kcalEl, metersEl, tot, metas) {
  const arco = kcalEl.querySelector('.ring-arco');
  if (!arco) { kcalEl.innerHTML = kcalHtml(tot, metas); metersEl.innerHTML = metersHtml(tot, metas); return; }
  const nuevo = document.createElement('div');
  nuevo.innerHTML = kcalHtml(tot, metas);
  const a2 = nuevo.querySelector('.ring-arco');
  arco.setAttribute('class', a2.getAttribute('class'));
  arco.setAttribute('data-pct', a2.getAttribute('data-pct'));
  arco.setAttribute('stroke-dasharray', a2.getAttribute('stroke-dasharray'));
  kcalEl.querySelector('.ring').setAttribute('aria-label', nuevo.querySelector('.ring').getAttribute('aria-label'));
  kcalEl.querySelector('.ring-center').innerHTML = nuevo.querySelector('.ring-center').innerHTML;
  kcalEl.querySelector('.kcal-stats').innerHTML = nuevo.querySelector('.kcal-stats').innerHTML;
  const m2 = document.createElement('div');
  m2.innerHTML = metersHtml(tot, metas);
  for (const k of ['p', 'c', 'g']) {
    const i = metersEl.querySelector(`.meter i[data-macro="${k}"]`);
    const j = m2.querySelector(`.meter i[data-macro="${k}"]`);
    if (!i || !j) { metersEl.innerHTML = metersHtml(tot, metas); return; }
    i.setAttribute('data-pct', j.getAttribute('data-pct'));
    i.style.setProperty('--w', j.style.getPropertyValue('--w'));
    metersEl.querySelector(`#m-${k}`).innerHTML = m2.querySelector(`#m-${k}`).innerHTML;
  }
}

export function aguaHtml(vasos, profile) {
  const meta = metaVasos(profile && profile.agua_l);
  return `<div class="comida-head"><span class="comida-ico c-agua" aria-hidden="true"><svg class="ico comida-svg" viewBox="0 0 24 24" focusable="false"><path d="M12 3.5c3.3 4 5.5 6.8 5.5 10a5.5 5.5 0 0 1-11 0c0-3.2 2.2-6 5.5-10z"/></svg></span><h2>Agua</h2><span class="comida-k" id="agua-l">${fmtG((vasos * ML_VASO) / 1000)} L</span></div>
      <div class="agua-vasos" aria-hidden="true">${Array.from({ length: meta }, (_, i) => `<i class="${i < vasos ? 'lleno' : ''}"></i>`).join('')}</div>
      <div class="agua-row">
        <button class="btn icon" type="button" id="agua-menos" aria-label="Quitar un vaso"${vasos <= 0 ? ' disabled' : ''}>−</button>
        <span class="agua-val" id="agua-val"><b>${vasos}</b> / ${meta} vasos</span>
        <button class="btn icon" type="button" id="agua-mas" aria-label="Agregar un vaso">+</button>
      </div>`;
}

// Sin ninguna comida en el día: ilustración y un solo llamado a la acción.
export function vacioDia(entries, dia) {
  if (entries.length) return '';
  const esHoy = !dia || dia >= todayCL();
  return vacioHtml({ tipo: 'plato', titulo: esHoy ? 'Tu día está en blanco' : 'Sin comidas este día', texto: esHoy ? 'Registra lo que comes y verás cómo se llena el anillo.' : 'No registraste comidas en esta fecha. Puedes agregarlas ahora.', cta: { texto: 'Registrar una comida', id: 'hoy-vacio-cta' } }, esc);
}

// Esqueleto estable: solo los nodos de kcal y medidores son regiones aria-live.
export function hoyBody({ entries, vasos, profile, editable = false, dia = null }) {
  const metas = metasDe(profile, dia);
  const tot = sumarMacros(entries);
  return `<p class="err hoy-err" role="alert"></p>
    ${metas.recarga ? '<p class="chip-sm recarga" id="hoy-recarga">Día de recarga</p>' : ''}
    <section class="card hero">
      <div class="kcal" id="kcal-card" aria-live="polite">${kcalHtml(tot, metas)}</div>
      <div class="meters" id="meters" aria-live="polite">${metersHtml(tot, metas)}</div>
    </section>
    <div id="hoy-vacio">${vacioDia(entries, dia)}</div>
    <div id="comidas">${comidasHtml(entries, editable)}</div>
    <section class="card agua" id="agua">${aguaHtml(vasos, profile)}</section>`;
}

export function mountHoy(el, ctx) {
  const { api } = ctx;
  const alive = ctx.alive || (() => true);
  const hoy = todayCL();
  const dia = diaActivo(state.dia); // null = hoy, resuelto en cada montaje
  const editable = !!(api.local && api.diary && typeof api.diary.update === 'function');
  el.innerHTML = `<section class="hoy">
    <header class="dia-nav">
      <button class="btn icon" type="button" id="dia-prev" aria-label="Día anterior">‹</button>
      <h1 id="dia-titulo">${esc(tituloDia(dia, hoy))}</h1>
      <button class="btn icon" type="button" id="dia-next" aria-label="Día siguiente"${dia >= hoy ? ' disabled' : ''}>›</button>
    </header>
    ${api.local && api.weights ? '<section class="card tira" id="hoy-tira" hidden></section><div id="hoy-alerta"></div>' : ''}
    <div id="hoy-body"><p class="muted">Cargando…</p></div>
    ${api.local && api.supplements ? '<section class="card supl" id="hoy-supl" hidden></section>' : ''}
  </section>
  ${editable ? '<div class="backdrop" id="backdrop" hidden></div><div class="sheet" id="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-nombre" hidden></div>' : ''}`;
  const body = el.querySelector('#hoy-body');
  if (ctx.onLeave) ctx.onLeave(() => { document.body.style.overflow = ''; });
  const ir = (n) => { state.dia = diaGuardado(addDays(dia, n)); mountHoy(el, ctx); };
  el.querySelector('#dia-prev').addEventListener('click', () => ir(-1));
  el.querySelector('#dia-next').addEventListener('click', () => { if (dia < todayCL()) ir(1); });

  let entries = [];
  let vasos = 0;
  let listo = false;
  const q = (sel) => body.querySelector(sel);
  function pintar() {
    if (!listo) { body.innerHTML = hoyBody({ entries, vasos, profile: ctx.profile, editable, dia }); listo = true; return; }
    const metas = metasDe(ctx.profile, dia);
    const tot = sumarMacros(entries);
    actualizarHero(q('#kcal-card'), q('#meters'), tot, metas);
    q('#hoy-vacio').innerHTML = vacioDia(entries, dia);
    q('#comidas').innerHTML = comidasHtml(entries, editable);
    pintarAgua();
  }
  const pintarAgua = () => { q('#agua').innerHTML = aguaHtml(vasos, ctx.profile); };
  const fallo = (msg) => { const p = q('.hoy-err'); if (p) p.textContent = msg; };
  const limpiarFallo = () => fallo('');
  const msgError = (e) => (e && e.code === 'offline' ? 'Sin conexión. Revisa tu internet.' : e && e.code === 'quota' ? e.message : 'Algo falló, intenta de nuevo.');

  // Agua: una sola escritura a la vez, siempre con el último valor deseado.
  // Si una falla, se descarta lo pendiente y se relee el valor del servidor.
  let deseado = null;
  let escribiendo = false;
  async function syncAgua() {
    if (escribiendo) return;
    escribiendo = true;
    let error = null;
    while (deseado != null) {
      const v = deseado;
      deseado = null;
      try { await api.water.set(dia, v); } catch (e) { error = e; break; }
    }
    if (error) {
      let srv = null;
      try { srv = Number(await api.water.get(dia)) || 0; } catch { /* sin lectura: queda lo local */ }
      deseado = null;
      if (alive()) {
        if (srv != null) vasos = srv;
        pintarAgua();
        fallo(msgError(error));
      }
    }
    escribiendo = false;
    if (deseado != null) syncAgua();
  }

  body.addEventListener('click', async (ev) => {
    const t = ev.target.closest('button');
    if (!t || !body.contains(t)) return;
    if (t.id === 'hoy-vacio-cta') {
      state.comer = { fecha: diaGuardado(dia), comida: comidaPorHora() };
      location.hash = 'comer';
    } else if (t.classList.contains('entry-edit')) {
      const entry = entries.find((e) => String(e.id) === t.dataset.id);
      if (!entry) return;
      let catalogo = [];
      try { catalogo = (await api.foods.catalog()) || []; } catch { /* sin catálogo: se ajustan los macros guardados */ }
      if (!alive()) return;
      const food = catalogo.find((f) => String(f.id) === String(entry.food_id)) || null;
      document.body.style.overflow = 'hidden';
      abrirEditarEntrada({
        api, entry, food, sheet: el.querySelector('#sheet'), backdrop: el.querySelector('#backdrop'),
        onCerrar: () => { document.body.style.overflow = ''; if (t.isConnected) t.focus({ preventScroll: true }); },
        onGuardado: (fila) => {
          if (!alive()) return;
          entries = fila.fecha === dia ? entries.map((e) => (String(e.id) === String(fila.id) ? fila : e)) : entries.filter((e) => String(e.id) !== String(fila.id));
          limpiarFallo(); pintar();
        },
        onEliminado: (id) => { if (!alive()) return; entries = entries.filter((e) => String(e.id) !== String(id)); limpiarFallo(); pintar(); },
      });
    } else if (t.classList.contains('agregar')) {
      state.comer = { fecha: diaGuardado(dia), comida: t.dataset.comida };
      location.hash = 'comer';
    } else if (t.classList.contains('del')) {
      t.disabled = true;
      try {
        await api.diary.remove(t.dataset.id);
        if (!alive()) return;
        entries = entries.filter((e) => String(e.id) !== t.dataset.id);
        limpiarFallo();
        pintar();
      } catch (e) { if (alive()) { t.disabled = false; fallo(msgError(e)); } }
    } else if (t.id === 'agua-mas' || t.id === 'agua-menos') {
      const nuevo = Math.max(0, vasos + (t.id === 'agua-mas' ? 1 : -1));
      if (nuevo === vasos) return;
      vasos = nuevo;
      limpiarFallo();
      pintarAgua();
      deseado = vasos;
      syncAgua();
    }
  });

  mountSuplementosHoy(el.querySelector('#hoy-supl'), { api, dia, hoy, alive });
  if (api.local && api.weights) cargarTira();
  async function cargarTira() {
    const tira = el.querySelector('#hoy-tira');
    let d;
    try { d = await cargarDatos(api, hoy); } catch { return; } // sin la franja la vista sigue funcionando
    if (!alive() || !tira.isConnected) return;
    const perfil = d.perfil || ctx.profile;
    const metas = perfil ? (f) => targetsParaFecha(perfil, f) : {};
    const ref = referenciaMantenimiento({ perfil, pesos: d.pesos, diario: d.diario, hoy });
    const prom = promedioSemana(d.diario, metas, hoy, { mantenimiento: ref.kcal });
    const pesoHoy = (limpiarPesos(d.pesos).find((p) => p.fecha === hoy) || {}).kg;
    const pintarTira = (p) => { tira.innerHTML = tiraHtml(prom, { seleccionado: dia, pesoHoy: p }); tira.hidden = false; };
    pintarTira(pesoHoy);
    el.querySelector('#hoy-alerta').innerHTML = alertaHoyHtml(calcAlertas({ perfil, pesos: d.pesos, diario: d.diario, metas, hoy }));
    tira.addEventListener('click', (ev) => {
      const b = ev.target.closest('button');
      if (!b) return;
      if (b.classList.contains('tira-dia')) { state.dia = diaGuardado(b.dataset.fecha); mountHoy(el, ctx); return; }
      if (b.id === 'hoy-peso-abrir') { const f = tira.querySelector('#hoy-peso-form'); f.hidden = !f.hidden; if (!f.hidden) f.querySelector('input').focus(); }
    });
    tira.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const msg = tira.querySelector('#hoy-peso-msg');
      const kg = parseNum(tira.querySelector('#hoy-peso-kg').value);
      if (!Number.isFinite(kg) || kg < 30 || kg > 400) { msg.textContent = 'Ingresa tu peso en kg, entre 30 y 400.'; return; }
      try {
        await api.weights.upsert({ fecha: hoy, kg });
        if (alive()) pintarTira(kg);
      } catch (e) { msg.textContent = e && e.message ? e.message : 'No se pudo guardar el peso.'; }
    });
  }

  Promise.all([api.diary.list(dia), api.water.get(dia)]).then(([es, w]) => {
    if (!alive()) return;
    entries = es || [];
    vasos = Number(w) || 0;
    pintar();
  }).catch((e) => {
    if (!alive()) return;
    body.innerHTML = `<p class="err" role="alert">${esc(msgError(e))}</p>`;
  });
}
