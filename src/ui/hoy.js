// Vista "Hoy": navegación de días, barra con discos, kcal disponibles, comidas y agua.
import { esc } from './html.js';
import { state } from './state.js';
import { todayCL, addDays } from '../lib/dates.js';
import { COMIDAS, tituloDia, diaActivo, diaGuardado, sumarMacros, escalaDisco, chipMetodo, metaVasos, ML_VASO } from '../lib/diario.js';

const MACROS = [
  ['p', 'Proteína', 'var(--plate-red)', '#d42a20'],
  ['c', 'Carbohidratos', 'var(--plate-blue)', '#2357d6'],
  ['g', 'Grasa', 'var(--plate-yellow)', '#e2a400'],
];
const r0 = (x) => Math.round(Number(x) || 0);
const fmtG = (n) => { const x = Number(n); return Number.isFinite(x) ? String(Math.round(x * 10) / 10).replace('.', ',') : '0'; };

// Barra olímpica en SVG (viewBox escalable). Discos de adentro hacia afuera: P, C, G.
export function barbellSvg(tot, metas) {
  const H = 108, W = 18, CY = 60;
  const xsIzq = [76, 56, 36];
  const xsDer = [246, 266, 286];
  const discos = MACROS.map(([k, , , color], i) => {
    const s = escalaDisco(tot[k], metas[k]);
    const h = Math.round(H * s.frac * 10) / 10;
    const y = Math.round((CY - h / 2) * 10) / 10;
    const borde = s.sobre ? ' stroke="#1b1b1b" stroke-width="4"' : '';
    return [xsIzq[i], xsDer[i]].map((x) =>
      `<rect class="disco-lleno" x="${x}" y="${CY - H / 2}" width="${W}" height="${H}" rx="3" fill="none" stroke="currentColor" stroke-opacity=".35" stroke-dasharray="4 3"/>` +
      `<rect class="disco${s.sobre ? ' sobre' : ''}" data-macro="${k}" data-pct="${s.pct}" x="${x}" y="${y}" width="${W}" height="${h}" rx="3" fill="${color}"${borde}/>`).join('');
  }).join('');
  const aria = MACROS.map(([k, nombre]) => `${nombre} ${escalaDisco(tot[k], metas[k]).pct} %`).join(', ');
  return `<svg class="barbell" viewBox="0 0 340 120" role="img" aria-label="${esc(aria)}" preserveAspectRatio="xMidYMid meet">
    <rect x="2" y="56" width="336" height="8" rx="4" fill="#8f8f8f"/>
    <rect x="120" y="55" width="100" height="10" rx="2" fill="#7a7a7a"/>
    <rect x="96" y="46" width="10" height="28" rx="2" fill="#5f5f5f"/>
    <rect x="234" y="46" width="10" height="28" rx="2" fill="#5f5f5f"/>
    ${discos}
    <rect x="24" y="50" width="9" height="20" rx="2" fill="#5f5f5f"/>
    <rect x="307" y="50" width="9" height="20" rx="2" fill="#5f5f5f"/>
  </svg>`;
}

function entradaHtml(e) {
  const chip = chipMetodo(e);
  const m = e.macros || {};
  return `<li class="entry" data-id="${esc(e.id)}">
    <div class="entry-main">
      <span class="entry-nombre">${esc(e.nombre)}</span>
      <span class="entry-meta"><span class="muted">${esc(fmtG(e.gramos))} g</span>${chip ? ` <span class="chip-sm">${esc(chip)}</span>` : ''}${e.origen === 'estimado' ? ' <span class="chip-sm est">estimado</span>' : ''}</span>
    </div>
    <div class="entry-num"><b>${r0(m.k)}</b> kcal<br><span class="muted">P ${r0(m.p)} g</span></div>
    <button class="del" type="button" data-id="${esc(e.id)}" aria-label="Eliminar ${esc(e.nombre)}">×</button>
  </li>`;
}

const metasDe = (profile) => (profile && profile.metas) || { k: 0, p: 0, c: 0, g: 0 };

export function kcalHtml(tot, metas) {
  const resto = r0(metas.k) - r0(tot.k);
  return resto >= 0
    ? `<div class="kcal-num" id="kcal-num">${resto}</div><p class="kcal-txt" id="kcal-txt">kcal disponibles de ${r0(metas.k)}</p>`
    : `<div class="kcal-num sobre" id="kcal-num">${-resto}</div><p class="kcal-txt" id="kcal-txt">kcal sobre la meta</p>`;
}

export function metersHtml(tot, metas) {
  return MACROS.map(([k, nombre, cssColor]) => {
    const pct = Math.min(100, escalaDisco(tot[k], metas[k]).pct);
    return `<div class="meter-row"><span>${nombre}</span><span class="meter-val" id="m-${k}">${r0(tot[k])} / ${r0(metas[k])} g</span></div>
      <div class="meter"><i style="width:${pct}%;background:${cssColor}"></i></div>`;
  }).join('');
}

export function comidasHtml(entries) {
  return COMIDAS.map(([id, nombre]) => {
    const es = entries.filter((e) => e.comida === id);
    const k = r0(sumarMacros(es).k);
    return `<section class="card comida" data-comida="${id}">
      <div class="comida-head"><h2>${nombre}</h2><span class="muted">${k} kcal</span></div>
      ${es.length ? `<ul class="entries">${es.map(entradaHtml).join('')}</ul>` : ''}
      <button class="btn agregar" type="button" data-comida="${id}">Agregar</button>
    </section>`;
  }).join('');
}

export function aguaHtml(vasos, profile) {
  const meta = metaVasos(profile && profile.agua_l);
  return `<div class="comida-head"><h2>Agua</h2><span class="muted" id="agua-l">${fmtG((vasos * ML_VASO) / 1000)} L</span></div>
      <div class="agua-row">
        <button class="btn icon" type="button" id="agua-menos" aria-label="Quitar un vaso"${vasos <= 0 ? ' disabled' : ''}>−</button>
        <span class="agua-val" id="agua-val"><b>${vasos}</b> / ${meta} vasos</span>
        <button class="btn icon" type="button" id="agua-mas" aria-label="Agregar un vaso">+</button>
      </div>`;
}

// Esqueleto estable: solo los nodos de kcal y medidores son regiones aria-live.
export function hoyBody({ entries, vasos, profile }) {
  const metas = metasDe(profile);
  const tot = sumarMacros(entries);
  return `<p class="err hoy-err" role="alert"></p>
    <div class="card kcal" id="kcal-card" aria-live="polite">${kcalHtml(tot, metas)}</div>
    <div class="card barra"><div id="barbell-box">${barbellSvg(tot, metas)}</div><div class="meters" id="meters" aria-live="polite">${metersHtml(tot, metas)}</div></div>
    <div id="comidas">${comidasHtml(entries)}</div>
    <section class="card agua" id="agua">${aguaHtml(vasos, profile)}</section>`;
}

export function mountHoy(el, ctx) {
  const { api } = ctx;
  const alive = ctx.alive || (() => true);
  const hoy = todayCL();
  const dia = diaActivo(state.dia); // null = hoy, resuelto en cada montaje
  el.innerHTML = `<section class="hoy">
    <header class="dia-nav">
      <button class="btn icon" type="button" id="dia-prev" aria-label="Día anterior">‹</button>
      <h1 id="dia-titulo">${esc(tituloDia(dia, hoy))}</h1>
      <button class="btn icon" type="button" id="dia-next" aria-label="Día siguiente"${dia >= hoy ? ' disabled' : ''}>›</button>
    </header>
    <div id="hoy-body"><p class="muted">Cargando…</p></div>
  </section>`;
  const body = el.querySelector('#hoy-body');
  const ir = (n) => { state.dia = diaGuardado(addDays(dia, n)); mountHoy(el, ctx); };
  el.querySelector('#dia-prev').addEventListener('click', () => ir(-1));
  el.querySelector('#dia-next').addEventListener('click', () => { if (dia < todayCL()) ir(1); });

  let entries = [];
  let vasos = 0;
  let listo = false;
  const q = (sel) => body.querySelector(sel);
  function pintar() {
    if (!listo) { body.innerHTML = hoyBody({ entries, vasos, profile: ctx.profile }); listo = true; return; }
    const metas = metasDe(ctx.profile);
    const tot = sumarMacros(entries);
    q('#kcal-card').innerHTML = kcalHtml(tot, metas);
    q('#barbell-box').innerHTML = barbellSvg(tot, metas);
    q('#meters').innerHTML = metersHtml(tot, metas);
    q('#comidas').innerHTML = comidasHtml(entries);
    pintarAgua();
  }
  const pintarAgua = () => { q('#agua').innerHTML = aguaHtml(vasos, ctx.profile); };
  const fallo = (msg) => { const p = q('.hoy-err'); if (p) p.textContent = msg; };
  const limpiarFallo = () => fallo('');
  const msgError = (e) => (e && e.code === 'offline' ? 'Sin conexión. Revisa tu internet.' : 'Algo falló, intenta de nuevo.');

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
    if (t.classList.contains('agregar')) {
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
