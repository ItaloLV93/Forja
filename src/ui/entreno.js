// Vista "Entreno" (solo modo personal): rutinas, biblioteca de ejercicios, modo guiado de sesión,
// calculadora de discos y progreso por ejercicio.
import { ilustracion } from './iconos.js';
import { esc, FLECHA_VOLVER } from './html.js';
import { fmtN, parseNum } from './progreso.js';
import { crearReloj } from './reloj.js';
import { transcurridoSesionMs, pausarSesion, reanudarSesion, normalizaPausa } from '../lib/reloj.js';
import { todayCL, addDays, fmtCL } from '../lib/dates.js';
import {
  GRUPOS, EQUIPOS, nombreGrupo, nombreEquipo, incrementoPorEquipo, progresion, volumenSesion, volumenSemanalPorGrupo,
  recordPersonal, prsNuevos, serieE1rm, calcularDiscos, formatoDuracion,
  resumenSesion, reemplazarEjercicioEnSesion, reemplazarEnRutina, candidatosReemplazo,
} from '../lib/entreno.js';

export const CLAVE_SESION = 'forja:entreno:actual:v1';
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const COMUN = { series: 3, repMin: 8, repMax: 12, descansoSeg: 90 };
const kgTxt = (n) => `${fmtN(n, 2)} kg`;
export const volverHtml = (act, texto) => `<button type="button" class="volver" data-act="${esc(act)}">${FLECHA_VOLVER}<span>${esc(texto)}</span></button>`;
const rpeTxt = (s) => (s.rpe != null ? ` · RPE ${fmtN(s.rpe)}` : '');

let bib = null;
export async function cargarBiblioteca() {
  if (bib) return bib;
  const r = await fetch(new URL('../../data/ejercicios.json', import.meta.url));
  if (!r.ok) throw new Error('No se pudo cargar la biblioteca de ejercicios.');
  const j = await r.json();
  bib = { ejercicios: j.ejercicios || [], plantillas: j.plantillas || [] };
  return bib;
}

// ---- Sesión en curso persistida (por si se cierra la app) ----
export function leerSesionActual(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  try {
    const raw = storage && storage.getItem(CLAVE_SESION);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s || typeof s !== 'object' || !Array.isArray(s.plan) || !s.plan.length || !Array.isArray(s.series) || !Number.isFinite(s.inicio)) return null;
    const ok = (p) => p && typeof p.ejercicio_id === 'string' && Number.isInteger(p.series) && Number.isInteger(p.repMin) && Number.isInteger(p.repMax) && Number.isInteger(p.descansoSeg);
    if (!s.plan.every(ok)) return null;
    s.series = s.series.filter((x) => x && typeof x.ejercicio_id === 'string' && Number.isFinite(x.kg) && Number.isInteger(x.reps) && x.reps > 0 && Number.isInteger(x.ix) && x.ix >= 0 && x.ix < s.plan.length);
    s.idx = Number.isInteger(s.idx) && s.idx >= 0 && s.idx < s.plan.length ? s.idx : 0;
    return normalizaPausa(s);
  } catch { return null; }
}
function guardarActual(s) { try { localStorage.setItem(CLAVE_SESION, JSON.stringify(s)); } catch { /* sin espacio */ } }
function borrarActual() { try { localStorage.removeItem(CLAVE_SESION); } catch { /* nada */ } }

// ---- HTML puro ----
export function textoDiscos(res) {
  if (!res.porLado.length) return 'Solo la barra, sin discos.';
  const cuenta = new Map();
  for (const d of res.porLado) cuenta.set(d, (cuenta.get(d) || 0) + 1);
  const t = [...cuenta].map(([d, n]) => (n > 1 ? `${n} × ${fmtN(d, 2)}` : fmtN(d, 2))).join(' + ');
  return `Por lado: ${t} kg.`;
}

export function graficoE1rmSvg(pts) {
  if (!pts || pts.length < 2) return '<p class="muted" id="ej-grafico-vacio">Con dos sesiones o más verás aquí la evolución de tu 1RM estimado.</p>';
  const W = 320; const H = 140; const P = 24;
  const vals = pts.map((p) => p.valor);
  const lo = Math.min(...vals); const hi = Math.max(...vals);
  const span = hi - lo || 1;
  const x = (i) => P + (i * (W - 2 * P)) / (pts.length - 1);
  const y = (v) => H - P - ((v - lo) * (H - 2 * P)) / span;
  const linea = pts.map((p, i) => `${x(i).toFixed(1)},${y(p.valor).toFixed(1)}`).join(' ');
  const puntos = pts.map((p, i) => `<circle class="ent-pt" cx="${x(i).toFixed(1)}" cy="${y(p.valor).toFixed(1)}" r="4"/>`).join('');
  return `<svg class="grafico ent-grafico" viewBox="0 0 ${W} ${H}" role="img" data-n="${pts.length}" aria-label="1RM estimado en ${pts.length} sesiones, de ${fmtN(vals[0])} a ${fmtN(vals[vals.length - 1])} kg">
    <polyline class="ent-linea" points="${linea}"/>${puntos}
    <text class="ent-eje" x="${P}" y="${H - 4}">${esc(fmtCL(pts[0].fecha).slice(0, 5))}</text>
    <text class="ent-eje" x="${W - P}" y="${H - 4}" text-anchor="end">${esc(fmtCL(pts[pts.length - 1].fecha).slice(0, 5))}</text>
    <text class="ent-eje" x="${P}" y="12">${esc(fmtN(hi))} kg</text></svg>`;
}

export function mountEntreno(el, ctx) {
  const { api } = ctx;
  const alive = ctx.alive || (() => true);
  const ac = new AbortController(); // los listeners de #app (persistente) se quitan al salir de la vista
  if (!api.local || !api.training) {
    el.innerHTML = '<section class="msg"><h1>Entreno</h1><p>Esta sección está disponible en el modo personal de Forja.</p></section>';
    return;
  }
  const hoy = todayCL();
  const forzado = Number(new URLSearchParams(location.search).get('descanso')); // parámetro de prueba: descanso fijo en segundos
  const st = {
    vista: 'home', biblioteca: [], plantillas: [], propios: [], rutinas: [], sesiones: [], mapa: new Map(), listo: false,
    ses: null, notas: '', editor: null, resumen: null, ejId: null, err: '', msg: '', discos: false, relojAbierto: false, wake: null, timer: null, buscar: '', grupo: '', confirmar: null, detId: null, reemp: null,
  };
  const $ = (s) => el.querySelector(s);
  const reloj = crearReloj({ getHost: () => $('#reloj-host') });
  const ej = (id) => st.mapa.get(id) || { id, nombre: 'Ejercicio eliminado', grupo: 'otro', equipo: 'otro' };
  const falla = (e) => { st.err = e && e.message ? e.message : 'Algo falló, intenta de nuevo.'; };

  // ---------- Datos ----------
  async function cargar() {
    const [b, propios, rutinas, sesiones] = await Promise.all([cargarBiblioteca(), api.training.ejercicios(), api.training.rutinas(), api.training.sesiones()]);
    st.biblioteca = b.ejercicios; st.plantillas = b.plantillas; st.propios = propios || []; st.rutinas = rutinas || []; st.sesiones = sesiones || [];
    st.mapa = new Map([...st.biblioteca, ...st.propios].map((e) => [e.id, e]));
    st.listo = true;
  }
  const todosEj = () => [...st.biblioteca, ...st.propios];
  const previasDe = (id) => {
    const ordenadas = [...st.sesiones].sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : a.id < b.id ? 1 : -1));
    for (const s of ordenadas) { const x = s.series.filter((y) => y.ejercicio_id === id); if (x.length) return x; }
    return [];
  };

  // ---------- Sesión guiada ----------
  const tiempoDescanso = (p) => (Number.isFinite(forzado) && forzado > 0 ? forzado : p.descansoSeg);
  const hechasDe = (i) => st.ses.series.filter((x) => x.ix === i && x.ejercicio_id === st.ses.plan[i].ejercicio_id);
  function valoresIniciales(i) {
    const p = st.ses.plan[i];
    const hechas = hechasDe(i);
    if (hechas.length) { const u = hechas[hechas.length - 1]; return { kg: u.kg, reps: u.reps, nota: `Igual que tu serie anterior: ${kgTxt(u.kg)} x ${u.reps}.` }; }
    const prev = previasDe(p.ejercicio_id);
    const inc = incrementoPorEquipo(ej(p.ejercicio_id).equipo);
    const sug = progresion(prev, { repMin: p.repMin, repMax: p.repMax, incremento: inc });
    if (sug) return { kg: sug.kg, reps: sug.reps, nota: `Última vez: ${prev.map((s) => `${fmtN(s.kg, 2)} x ${s.reps}`).join(', ')}. ${sug.motivo}` };
    return { kg: 0, reps: p.repMin, nota: 'Sin historial: parte con un peso cómodo.' };
  }
  function curActual() {
    const s = st.ses;
    const clave = `${s.idx}:${hechasDe(s.idx).length}`;
    if (!s.cur || s.cur.clave !== clave) { const v = valoresIniciales(s.idx); s.cur = { clave, kg: v.kg, reps: v.reps, rpe: null, nota: v.nota }; }
    return s.cur;
  }
  function empezar(r) {
    const plan = r.ejercicios.filter((x) => st.mapa.has(x.ejercicio_id)).map((x) => ({ ...x }));
    st.ses = { rutina_id: r.id, nombre: r.nombre, inicio: Date.now(), pausaAcum: 0, pausadoDesde: null, idx: 0, plan, series: [], rest: null, cur: null };
    guardarActual(st.ses);
    st.vista = 'sesion'; st.err = ''; st.discos = false; st.notas = ''; st.reemp = null;
    pedirWake(); iniciarTimer(); pintar();
  }
  function retomar() {
    const s = leerSesionActual();
    if (!s) { st.msg = 'No encontramos la sesión en curso.'; pintar(); return; }
    st.ses = s; st.vista = 'sesion'; st.err = ''; st.discos = false;
    pedirWake(); iniciarTimer(); pintar();
  }
  async function pedirWake() {
    try {
      if (st.wake || typeof navigator === 'undefined' || !navigator.wakeLock || !navigator.wakeLock.request) return;
      const w = await navigator.wakeLock.request('screen');
      if (!alive()) { try { w.release(); } catch { /* ya liberado */ } return; }
      st.wake = w;
    } catch { st.wake = null; }
  }
  function soltarWake() { try { if (st.wake) st.wake.release(); } catch { /* ya liberado */ } st.wake = null; }
  const alVolver = () => { if (!alive()) { limpiar(); return; } if (document.visibilityState === 'visible' && st.vista === 'sesion') pedirWake(); };
  document.addEventListener('visibilitychange', alVolver);
  function detener() {
    if (st.timer) { clearInterval(st.timer); st.timer = null; }
    soltarWake();
  }
  function limpiar() { detener(); reloj.destruir(); ac.abort(); document.removeEventListener('visibilitychange', alVolver); }
  if (ctx.onLeave) ctx.onLeave(limpiar);
  function iniciarTimer() {
    if (st.timer) clearInterval(st.timer);
    st.timer = setInterval(tick, 250);
  }
  function tick() {
    if (!alive()) { limpiar(); return; }
    if (st.vista !== 'sesion' || !st.ses) { detener(); return; }
    const s = st.ses;
    const t = $('#ses-tiempo');
    if (t) t.textContent = formatoDuracion(transcurridoSesionMs(s, Date.now()) / 1000);
    const d = $('#desc-tiempo');
    if (!d || !s.rest) return;
    const falta = Math.ceil((s.rest.fin - Date.now()) / 1000);
    if (falta > 0) { d.textContent = formatoDuracion(falta); return; }
    if (!s.rest.avisado) {
      s.rest.avisado = true; guardarActual(s);
      try { if (navigator.vibrate) navigator.vibrate([200, 100, 200]); } catch { /* sin vibración */ }
    }
    d.textContent = '0:00';
    const box = $('#descanso');
    if (box) { box.classList.add('listo'); const m = $('#desc-msg'); if (m) m.textContent = 'Descanso terminado. Haz la siguiente serie.'; }
  }
  function leerCampos() {
    const s = st.ses; const c = curActual();
    const kg = $('#ses-kg'); const reps = $('#ses-reps'); const rpe = $('#ses-rpe');
    if (kg) c.kg = kg.value.trim() === '' ? NaN : parseNum(kg.value);
    if (reps) c.reps = reps.value.trim() === '' ? NaN : parseNum(reps.value);
    if (rpe) c.rpe = rpe.value === '' ? null : Number(rpe.value);
    return { s, c };
  }
  function serieHecha() {
    const { s, c } = leerCampos();
    if (!Number.isFinite(c.kg) || c.kg < 0 || c.kg > 1000) { st.err = 'Ingresa los kg como número, por ejemplo 60 o 62,5.'; pintar(); return; }
    if (!Number.isInteger(c.reps) || c.reps < 1 || c.reps > 1000) { st.err = 'Ingresa las repeticiones como número entero.'; pintar(); return; }
    const p = s.plan[s.idx];
    const fila = { ix: s.idx, ejercicio_id: p.ejercicio_id, kg: Math.round(c.kg * 100) / 100, reps: c.reps, hecha_ts: Date.now() };
    if (c.rpe != null) fila.rpe = c.rpe;
    s.series.push(fila);
    const quedan = s.plan.some((q, i) => i > s.idx || s.series.filter((x) => x.ix === i).length < q.series);
    s.rest = quedan && tiempoDescanso(p) > 0 ? { fin: Date.now() + tiempoDescanso(p) * 1000, total: tiempoDescanso(p), avisado: false } : null;
    s.cur = null; st.err = '';
    guardarActual(s); pintar();
  }
  function irEjercicio(n) {
    const s = st.ses;
    if (n < 0 || n >= s.plan.length) return;
    s.idx = n; s.cur = null; st.err = ''; st.reemp = null; guardarActual(s); pintar();
  }
  async function terminar() {
    const s = st.ses;
    if (!s.series.length) { limpiarSesion(); st.msg = 'Sesión descartada: no tenía series.'; st.vista = 'home'; pintar(); return; }
    const notas = $('#ses-notas') ? $('#ses-notas').value.trim() : '';
    const dur = Math.max(0, Math.round(transcurridoSesionMs(s, Date.now()) / 1000));
    const datos = {
      fecha: Number.isFinite(s.inicio) ? todayCL(new Date(s.inicio)) : todayCL(), rutina_id: s.rutina_id, duracionSeg: dur, ...(notas ? { notas } : {}),
      series: s.series.map(({ ix, ...r }) => r),
    };
    try {
      const previas = [...st.sesiones];
      await api.training.guardarSesion(datos);
      st.resumen = { nombre: s.nombre, volumen: volumenSesion(datos), series: datos.series.length, duracion: dur, prs: prsNuevos(previas, datos) };
      limpiarSesion();
      st.sesiones = await api.training.sesiones();
      st.vista = 'resumen'; st.err = '';
    } catch (e) { falla(e); }
    if (alive()) pintar();
  }
  function limpiarSesion() { detener(); borrarActual(); st.ses = null; }

  // ---------- Editor de rutina ----------
  function abrirEditor(r) {
    st.editor = r ? { id: r.id, nombre: r.nombre, ejercicios: r.ejercicios.map((x) => ({ ...x })) } : { id: null, nombre: '', ejercicios: [] };
    st.vista = 'editor'; st.err = ''; st.buscar = ''; st.grupo = ''; st.confirmar = null; pintar();
  }
  async function guardarEditor() {
    try {
      const r = { ...(st.editor.id ? { id: st.editor.id } : {}), nombre: st.editor.nombre, ejercicios: st.editor.ejercicios };
      await api.training.guardarRutina(r);
      st.rutinas = await api.training.rutinas();
      st.vista = 'home'; st.err = ''; st.msg = 'Rutina guardada.';
    } catch (e) { falla(e); }
    if (alive()) pintar();
  }
  async function instalar(id) {
    const p = st.plantillas.find((x) => x.id === id);
    if (!p) return;
    try {
      await api.training.guardarRutina({ nombre: p.nombre, ejercicios: p.ejercicios.map((x) => ({ ...x })) });
      st.rutinas = await api.training.rutinas(); st.msg = `Se instaló la plantilla ${p.nombre}. Puedes editarla.`; st.err = '';
    } catch (e) { falla(e); }
    if (alive()) pintar();
  }

  // ---------- Vistas ----------
  function homeHtml() {
    const act = leerSesionActual();
    const retomarBox = act ? `<section class="card ent-retomar" id="retomar"><h2>Sesión en curso</h2>
      <p class="muted">${esc(act.nombre || 'Sesión')} · ${act.series.length} series hechas · ${esc(formatoDuracion(transcurridoSesionMs(act, Date.now()) / 1000))} de entrenamiento</p>
      <div class="ent-acc"><button type="button" class="btn primary" data-act="retomar">Retomar</button>
      <button type="button" class="btn peligro" data-act="descartar">${st.confirmar === 'descartar' ? 'Confirmar descarte' : 'Descartar'}</button></div></section>` : '';
    const rutinas = st.rutinas.length ? st.rutinas.map((r) => `<li class="card ent-rutina" data-id="${esc(r.id)}">
        <div><h3>${esc(r.nombre)}</h3><p class="muted">${r.ejercicios.length} ejercicios · ${r.ejercicios.reduce((a, x) => a + x.series, 0)} series</p></div>
        <div class="ent-acc"><button type="button" class="btn primary" data-act="empezar" data-id="${esc(r.id)}"${act || !r.ejercicios.length ? ' disabled' : ''}>Empezar</button>
        <button type="button" class="btn" data-act="editar" data-id="${esc(r.id)}">Editar</button></div></li>`).join('')
      : `<li class="vacio vacio-li" id="sin-rutinas">${ilustracion('pesa')}<h3 class="vacio-t">Sin rutinas todavía</h3><p class="vacio-x">Aún no tienes rutinas. Instala una plantilla o crea la tuya.</p></li>`;
    const nombres = new Set(st.rutinas.map((r) => r.nombre));
    const plantillas = st.plantillas.map((p) => `<li class="ent-plantilla"><span>${esc(p.nombre)} <span class="muted">· ${p.ejercicios.length} ejercicios</span></span>
        <button type="button" class="btn" data-act="instalar" data-id="${esc(p.id)}"${nombres.has(p.nombre) ? ' disabled' : ''}>${nombres.has(p.nombre) ? 'Instalada' : 'Instalar'}</button></li>`).join('');
    const recientes = [...st.sesiones].sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : a.id < b.id ? 1 : -1)).slice(0, 8);
    const hist = recientes.length ? recientes.map((s) => {
      const r = st.rutinas.find((x) => x.id === s.rutina_id);
      return `<li class="ent-hist"><button type="button" class="btn ent-prog" data-act="ver-ses" data-id="${esc(s.id)}"><span><b>${esc(fmtCL(s.fecha))}</b> ${esc(r ? r.nombre : 'Sesión libre')}</span>
        <span class="muted">${s.series.length} series · ${esc(fmtN(volumenSesion(s), 0))} kg${s.duracionSeg != null ? ` · ${esc(formatoDuracion(s.duracionSeg))}` : ''}</span></button></li>`;
    }).join('') : `<li class="vacio vacio-li" id="sin-historial">${ilustracion('historial')}<p class="vacio-x">Todavía no registras sesiones.</p></li>`;
    const sem = volumenSemanalPorGrupo(st.sesiones.filter((s) => s.fecha >= addDays(hoy, -6) && s.fecha <= hoy), todosEj());
    const grupos = [...GRUPOS, ['otro', 'Otro']].filter(([g]) => sem[g]);
    const semHtml = grupos.length ? `<ul class="ent-lista" id="vol-semana">${grupos.map(([g, n]) => `<li><span>${esc(n)}</span><span class="muted">${sem[g].series} series · ${esc(fmtN(sem[g].volumen, 0))} kg</span></li>`).join('')}</ul>` : '<p class="muted">Sin series en los últimos 7 días.</p>';
    return `<h1>Entreno</h1>${retomarBox}
      <h2>Rutinas</h2><ul class="ent-lista ent-rutinas">${rutinas}</ul>
      <button type="button" class="btn${st.rutinas.length ? '' : ' primary'}" data-act="nueva">Nueva rutina</button>
      <section class="card"><h2>Plantillas</h2><ul class="ent-lista" id="plantillas">${plantillas}</ul></section>
      <section class="card"><h2>Historial reciente</h2><ul class="ent-lista" id="historial">${hist}</ul></section>
      <section class="card"><h2>Últimos 7 días por grupo</h2>${semHtml}</section>
      <button type="button" class="btn" data-act="progreso">Progreso por ejercicio</button>
      <button type="button" class="btn" data-act="reloj">Reloj: cronómetro y cuenta regresiva</button>`;
  }

  function editorHtml() {
    const e = st.editor;
    const filas = e.ejercicios.map((x, i) => {
      const d = ej(x.ejercicio_id);
      return `<li class="card ent-fila" data-i="${i}"><div class="ent-fila-top"><b>${esc(d.nombre)}</b><span class="muted">${esc(nombreGrupo(d.grupo))} · ${esc(nombreEquipo(d.equipo))}</span></div>
        <div class="ent-campos">${[['series', 'Series'], ['repMin', 'Rep. mín.'], ['repMax', 'Rep. máx.'], ['descansoSeg', 'Descanso (s)']].map(([f, t]) => `<label>${t}
          <input inputmode="numeric" data-i="${i}" data-f="${f}" value="${esc(x[f])}"></label>`).join('')}</div>
        <div class="ent-acc"><button type="button" class="btn" data-act="subir" data-i="${i}" aria-label="Subir ${esc(d.nombre)}"${i === 0 ? ' disabled' : ''}>Subir</button>
        <button type="button" class="btn" data-act="bajar" data-i="${i}" aria-label="Bajar ${esc(d.nombre)}"${i === e.ejercicios.length - 1 ? ' disabled' : ''}>Bajar</button>
        <button type="button" class="btn peligro" data-act="quitar" data-i="${i}" aria-label="Quitar ${esc(d.nombre)}">Quitar</button></div></li>`;
    }).join('');
    const q = norm(st.buscar);
    const res = todosEj().filter((x) => (!st.grupo || x.grupo === st.grupo) && (!q || norm(x.nombre).includes(q))).slice(0, 30);
    return `<h1>${e.id ? 'Editar rutina' : 'Nueva rutina'}</h1>
      ${volverHtml('volver', 'Volver a Entreno')}
      <label class="ent-campo">Nombre de la rutina<input id="r-nombre" maxlength="60" autocomplete="off" value="${esc(e.nombre)}"></label>
      <ul class="ent-lista" id="r-ejercicios">${filas || '<li class="muted">Agrega ejercicios desde la biblioteca.</li>'}</ul>
      <section class="card"><h2>Agregar ejercicio</h2>
        <div class="ent-busca"><label class="sr" for="lib-buscar">Buscar ejercicio</label><input id="lib-buscar" type="search" placeholder="Buscar ejercicio" autocomplete="off" value="${esc(st.buscar)}">
        <label class="sr" for="lib-grupo">Grupo muscular</label><select id="lib-grupo"><option value="">Todos los grupos</option>${GRUPOS.map(([id, n]) => `<option value="${id}"${st.grupo === id ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
        <ul class="ent-lista" id="lib-res">${res.map((x) => `<li class="ent-res"><span>${esc(x.nombre)} <span class="muted">· ${esc(nombreGrupo(x.grupo))} · ${esc(nombreEquipo(x.equipo))}</span></span>
          <button type="button" class="btn" data-act="agregar-ej" data-id="${esc(x.id)}" aria-label="Agregar ${esc(x.nombre)}">Agregar</button></li>`).join('') || '<li class="muted">Sin resultados.</li>'}</ul>
        <details class="ent-propio"><summary>Crear ejercicio propio</summary>
          <label class="ent-campo">Nombre<input id="x-nombre" maxlength="60" autocomplete="off"></label>
          <label class="ent-campo">Grupo<select id="x-grupo">${GRUPOS.map(([id, n]) => `<option value="${id}">${n}</option>`).join('')}</select></label>
          <label class="ent-campo">Equipo<select id="x-equipo">${EQUIPOS.map(([id, n]) => `<option value="${id}">${n}</option>`).join('')}</select></label>
          <button type="button" class="btn" data-act="crear-ej">Crear y agregar</button></details></section>
      <div class="ent-acc"><button type="button" class="btn primary" data-act="guardar-rutina">Guardar rutina</button>
        ${e.id ? `<button type="button" class="btn peligro" data-act="borrar-rutina">${st.confirmar === 'borrar' ? 'Confirmar borrado' : 'Borrar rutina'}</button>` : ''}</div>`;
  }

  function sesionHtml() {
    const s = st.ses; const p = s.plan[s.idx]; const d = ej(p.ejercicio_id); const c = curActual();
    const hechas = hechasDe(s.idx);
    const completo = hechas.length >= p.series;
    const inc = incrementoPorEquipo(d.equipo);
    const ultimo = s.idx === s.plan.length - 1;
    const rest = s.rest ? `<div class="ent-descanso${s.rest.avisado ? ' listo' : ''}" id="descanso"><span class="muted">Descanso</span>
        <b id="desc-tiempo" role="timer" aria-live="off">${esc(formatoDuracion(Math.max(0, Math.ceil((s.rest.fin - Date.now()) / 1000))))}</b>
        <span id="desc-msg" role="status">${s.rest.avisado ? 'Descanso terminado. Haz la siguiente serie.' : ''}</span>
        <div class="ent-acc"><button type="button" class="btn" data-act="mas15">+15 s</button><button type="button" class="btn" data-act="saltar-descanso">Saltar descanso</button></div></div>` : '';
    const rpeOpts = ['', 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10].map((v) => `<option value="${v}"${(c.rpe == null ? '' : c.rpe) === v ? ' selected' : ''}>${v === '' ? 'Sin RPE' : fmtN(v)}</option>`).join('');
    const ctrl = completo ? `<p class="ent-completo" id="ej-completo">Ejercicio completo. ${ultimo ? 'Termina la sesión cuando quieras.' : 'Pasa al siguiente.'}</p>
        <div class="ent-acc"><button type="button" class="btn primary ent-grande" data-act="siguiente"${ultimo ? ' disabled' : ''}>Siguiente ejercicio</button>
        <button type="button" class="btn" data-act="mas-serie">Agregar serie</button></div>`
      : `<div class="ent-steppers"><div class="ent-step"><label for="ses-kg">Kg</label><div><button type="button" class="btn icon" data-act="kg-" aria-label="Bajar kg">−</button>
          <input id="ses-kg" inputmode="decimal" autocomplete="off" value="${esc(fmtN(c.kg, 2))}"><button type="button" class="btn icon" data-act="kg+" aria-label="Subir kg">+</button></div></div>
        <div class="ent-step"><label for="ses-reps">Repeticiones</label><div><button type="button" class="btn icon" data-act="reps-" aria-label="Bajar repeticiones">−</button>
          <input id="ses-reps" inputmode="numeric" autocomplete="off" value="${esc(Number.isFinite(c.reps) ? c.reps : '')}"><button type="button" class="btn icon" data-act="reps+" aria-label="Subir repeticiones">+</button></div></div></div>
        <label class="ent-campo">RPE (opcional)<select id="ses-rpe">${rpeOpts}</select></label>
        <button type="button" class="btn primary ent-grande" id="serie-hecha" data-act="hecha">Serie hecha</button>
        <div class="ent-acc"><button type="button" class="btn" data-act="saltar-serie">Saltar serie</button><button type="button" class="btn" data-act="mas-serie">Agregar serie</button></div>`;
    const lista = hechas.length ? `<ol class="ent-lista" id="series-hechas">${hechas.map((x) => `<li>Serie ${hechas.indexOf(x) + 1}: ${esc(kgTxt(x.kg))} x ${x.reps}${esc(rpeTxt(x))}</li>`).join('')}</ol>
        <button type="button" class="link" data-act="deshacer">Deshacer última serie</button>` : '';
    const discos = st.discos ? discosHtml(c.kg) : '';
    return `<h1>${esc(s.nombre)}</h1>
      <div class="ent-barra"><span class="muted">Ejercicio ${s.idx + 1} de ${s.plan.length}</span>
        <span class="ent-reloj-box"><span id="ses-tiempo" class="ent-reloj${s.pausadoDesde != null ? ' en-pausa' : ''}" role="timer" aria-live="off">${esc(formatoDuracion(transcurridoSesionMs(s, Date.now()) / 1000))}</span>
        <button type="button" class="btn" id="ses-pausa" data-act="pausa-ses" aria-pressed="${s.pausadoDesde != null}">${s.pausadoDesde != null ? 'Reanudar' : 'Pausar'}</button></span></div>
      ${s.pausadoDesde != null ? '<p class="muted" id="ses-pausada" role="status">Sesión en pausa: el tiempo no corre.</p>' : ''}
      <section class="card ent-actual"><h2 id="ses-ej">${esc(d.nombre)}</h2>
        <p class="muted">${esc(nombreGrupo(d.grupo))} · ${esc(nombreEquipo(d.equipo))} · serie ${Math.min(hechas.length + 1, p.series)} de ${p.series} · ${p.repMin}-${p.repMax} repeticiones</p>
        <p class="ent-sug" id="ses-sug">${esc(c.nota)}${hechas.length ? '' : ` (incremento ${fmtN(inc, 2)} kg)`}</p>
        ${ctrl}<p class="err" id="ses-err" role="alert">${esc(st.err)}</p>${lista}
        <button type="button" class="btn" id="btn-reemplazar" data-act="reemplazar" aria-expanded="${!!st.reemp}">Reemplazar ejercicio</button></section>
      ${st.reemp ? reemplazoHtml() : ''}
      ${rest}
      <div class="ent-acc"><button type="button" class="btn" data-act="anterior"${s.idx === 0 ? ' disabled' : ''}>Ejercicio anterior</button>
        ${completo ? '' : `<button type="button" class="btn" data-act="siguiente"${ultimo ? ' disabled' : ''}>Siguiente ejercicio</button>`}</div>
      <button type="button" class="btn" id="btn-discos" data-act="discos" aria-expanded="${st.discos}">Calculadora de discos</button>${discos}
      <button type="button" class="btn" id="btn-reloj" data-act="reloj-ses" aria-expanded="${st.relojAbierto}" aria-controls="reloj-host">Reloj</button>${st.relojAbierto ? reloj.html() : ''}
      <label class="ent-campo">Notas de la sesión (opcional)<textarea id="ses-notas" maxlength="500" rows="2">${esc(st.notas)}</textarea></label>
      <div class="ent-acc"><button type="button" class="btn primary" id="terminar" data-act="terminar">${s.series.length ? 'Terminar sesión' : 'Salir sin guardar'}</button>
        <button type="button" class="btn" data-act="pausar">Seguir después</button></div>`;
  }
  function discosHtml(kg) {
    const obj = Number.isFinite(kg) && kg >= 20 ? kg : 20;
    let salida = '';
    try { const r = calcularDiscos(obj, 20); salida = `${textoDiscos(r)}${r.resto > 0 ? ` Quedan ${fmtN(r.resto, 2)} kg sin cargar.` : ''}`; } catch (e) { salida = e.message; }
    return `<section class="card ent-discos" id="discos"><h2>Discos</h2>
      <div class="ent-campos"><label>Peso objetivo (kg)<input id="d-obj" inputmode="decimal" autocomplete="off" value="${esc(fmtN(obj, 2))}"></label>
      <label>Barra (kg)<input id="d-barra" inputmode="decimal" autocomplete="off" value="20"></label></div>
      <p id="d-res" role="status">${esc(salida)}</p></section>`;
  }
  function calcularDiscosDom() {
    const o = parseNum($('#d-obj').value); const b = parseNum($('#d-barra').value);
    let t;
    try { const r = calcularDiscos(o, b); t = `${textoDiscos(r)}${r.resto > 0 ? ` Quedan ${fmtN(r.resto, 2)} kg sin cargar.` : ''}`; } catch (e) { t = e.message; }
    $('#d-res').textContent = t;
  }

  // ---------- Detalle de sesión ----------
  const horaCL = (ts) => { try { return new Intl.DateTimeFormat('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Santiago' }).format(new Date(ts)); } catch { return ''; } };
  function detalleHtml() {
    const ses = st.sesiones.find((x) => x.id === st.detId);
    if (!ses) return `${volverHtml('volver', 'Volver a Entreno')}<h1>Sesión</h1><p class="muted" id="det-vacio">No encontramos esa sesión.</p>`;
    const r = resumenSesion(ses, st.sesiones);
    const rut = st.rutinas.find((x) => x.id === ses.rutina_id);
    const ts = ses.series.length ? Math.min(...ses.series.map((x) => x.hecha_ts)) : null;
    const hora = ts ? horaCL(ts) : '';
    const bloques = r.ejercicios.map((g) => `<section class="card ent-det-ej" data-ej="${esc(g.ejercicio_id)}"><h3>${esc(ej(g.ejercicio_id).nombre)}</h3>
        <p class="muted">${esc(nombreGrupo(ej(g.ejercicio_id).grupo))} · ${g.series.length} series · ${esc(fmtN(g.volumen, 0))} kg</p>
        <ol class="ent-lista ent-det-series">${g.series.map((x) => `<li><span>${esc(fmtN(x.kg, 2))} kg x ${x.reps}${x.rpe != null ? ` · RPE ${esc(fmtN(x.rpe))}` : ''}</span>${x.pr ? '<span class="ent-pr" data-pr="1">Récord personal</span>' : ''}</li>`).join('')}</ol></section>`).join('');
    return `${volverHtml('volver', 'Volver a Entreno')}<h1>${esc(rut ? rut.nombre : 'Sesión libre')}</h1>
      <section class="card" id="det-cab"><p><b>${esc(fmtCL(ses.fecha))}</b>${hora ? ` · ${esc(hora)}` : ''}</p>
        <p>Duración: <b>${r.duracionSeg != null ? esc(formatoDuracion(r.duracionSeg)) : 'sin dato'}</b></p>
        <p>Volumen total: <b>${esc(fmtN(r.volumen, 0))} kg</b> · Series: <b>${r.totalSeries}</b></p></section>
      <div id="det-ejercicios" class="ent-lista">${bloques || '<p class="muted">Esta sesión no tiene series.</p>'}</div>
      ${r.notas ? `<section class="card" id="det-notas"><h2>Notas</h2><p class="ent-notas">${esc(r.notas)}</p></section>` : ''}
      <button type="button" class="btn peligro" id="det-borrar" data-act="borrar-ses" data-id="${esc(ses.id)}">${st.confirmar === 'borrar-ses' ? 'Confirmar: borrar esta sesión' : 'Eliminar sesión'}</button>
      ${st.confirmar === 'borrar-ses' ? '<p class="muted" id="det-aviso" role="status">Se borrará la sesión y se recalcularán tus récords y el volumen. Toca de nuevo para confirmar.</p>' : ''}`;
  }

  function reemplazoHtml() {
    const s = st.ses; const p = s.plan[s.idx]; const d = ej(p.ejercicio_id);
    const res = candidatosReemplazo(todosEj(), d, st.reemp.buscar).slice(0, 40);
    return `<section class="card" id="reemplazo"><h2>Reemplazar ${esc(d.nombre)}</h2>
      <label class="ent-campo">Buscar ejercicio<input id="rep-buscar" type="search" autocomplete="off" placeholder="Buscar ejercicio" value="${esc(st.reemp.buscar)}"></label>
      <p class="muted">Primero los de ${esc(nombreGrupo(d.grupo))}.</p>
      <ul class="ent-lista" id="rep-res">${res.map((x) => `<li class="ent-res"><span>${esc(x.nombre)} <span class="muted">· ${esc(nombreGrupo(x.grupo))} · ${esc(nombreEquipo(x.equipo))}</span></span>
        <button type="button" class="btn" data-act="elegir-reemplazo" data-id="${esc(x.id)}" aria-label="Usar ${esc(x.nombre)}">Usar</button></li>`).join('') || '<li class="muted">Sin resultados.</li>'}</ul>
      ${s.rutina_id && st.rutinas.some((r) => r.id === s.rutina_id) ? `<label class="ent-check"><input type="checkbox" id="rep-guardar"${st.reemp.guardar ? ' checked' : ''}> Guardar el cambio en la rutina</label>` : ''}
      <button type="button" class="btn" data-act="cancelar-reemplazo">Cancelar</button></section>`;
  }
  async function elegirReemplazo(nuevoId) {
    const s = st.ses; const viejo = s.plan[s.idx].reemplaza || s.plan[s.idx].ejercicio_id; // el de la rutina
    const ultima = await api.training.ultimaSerie(nuevoId);
    const nueva = reemplazarEjercicioEnSesion(s, s.idx, nuevoId, ultima);
    if (st.reemp.guardar) {
      const r = reemplazarEnRutina(st.rutinas.find((x) => x.id === s.rutina_id), viejo, nuevoId);
      if (r) { await api.training.guardarRutina(r); st.rutinas = await api.training.rutinas(); }
    }
    st.ses = nueva; st.reemp = null; st.err = '';
    guardarActual(nueva); pintar();
  }

  function resumenHtml() {
    const r = st.resumen;
    const prs = r.prs.length ? `<ul class="ent-lista" id="prs">${r.prs.map((x) => `<li>Nuevo récord en ${esc(ej(x.ejercicio_id).nombre)}: 1RM estimado ${esc(fmtN(x.e1rm))} kg${x.primera ? '' : ` (antes ${esc(fmtN(x.anterior))} kg)`}</li>`).join('')}</ul>` : '<p class="muted" id="sin-prs">Sin récords nuevos esta vez.</p>';
    return `<h1>Sesión terminada</h1><section class="card" id="resumen"><h2>${esc(r.nombre)}</h2>
      <p>Volumen total: <b>${esc(fmtN(r.volumen, 0))} kg</b></p><p>Series: <b>${r.series}</b> · Duración: <b>${esc(formatoDuracion(r.duracion))}</b></p>${prs}</section>
      <button type="button" class="btn primary" data-act="volver">Listo</button>`;
  }

  function relojVistaHtml() {
    return `<h1>Reloj</h1>${volverHtml('volver', 'Volver a Entreno')}${reloj.html()}`;
  }
  function progresoHtml() {
    const con = todosEj().map((x) => ({ x, r: recordPersonal(st.sesiones, x.id) })).filter((o) => o.r).sort((a, b) => (a.r.e1rm.fecha < b.r.e1rm.fecha ? 1 : -1));
    return `<h1>Progreso</h1>${volverHtml('volver', 'Volver a Entreno')}
      <ul class="ent-lista" id="prog-lista">${con.map(({ x, r }) => `<li><button type="button" class="btn ent-prog" data-act="ver-ej" data-id="${esc(x.id)}"><span>${esc(x.nombre)}</span>
        <span class="muted">1RM est. ${esc(fmtN(r.e1rm.valor))} kg</span></button></li>`).join('') || '<li class="muted" id="prog-vacio">Cuando registres series verás aquí tu progreso.</li>'}</ul>`;
  }
  function ejercicioHtml() {
    const d = ej(st.ejId);
    const r = recordPersonal(st.sesiones, d.id);
    const ses = st.sesiones.filter((s) => s.series.some((x) => x.ejercicio_id === d.id)).sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : a.id < b.id ? 1 : -1)).slice(0, 8);
    return `<h1>${esc(d.nombre)}</h1>${volverHtml('progreso', 'Volver a Progreso')}
      <section class="card" id="ej-pr"><h2>Mejores marcas</h2>${r ? `<p>1RM estimado: <b>${esc(fmtN(r.e1rm.valor))} kg</b> (${esc(fmtN(r.e1rm.kg, 2))} x ${r.e1rm.reps}, ${esc(fmtCL(r.e1rm.fecha))})</p>
        <p>Mayor peso: <b>${esc(fmtN(r.pesoMax.kg, 2))} kg</b> x ${r.pesoMax.reps} (${esc(fmtCL(r.pesoMax.fecha))})</p>` : '<p class="muted">Sin registros.</p>'}</section>
      <section class="card"><h2>1RM estimado</h2>${graficoE1rmSvg(serieE1rm(st.sesiones, d.id))}</section>
      <section class="card"><h2>Últimas sesiones</h2><ul class="ent-lista" id="ej-hist">${ses.map((s) => `<li><b>${esc(fmtCL(s.fecha))}</b> <span class="muted">${s.series.filter((x) => x.ejercicio_id === d.id).map((x) => `${esc(fmtN(x.kg, 2))} x ${x.reps}`).join(', ')}</span></li>`).join('')}</ul></section>`;
  }

  function pintar() {
    if (!alive()) return;
    if (!st.listo) { el.innerHTML = '<section class="entreno"><h1>Entreno</h1><p class="muted">Cargando…</p></section>'; return; }
    const cuerpo = { home: homeHtml, editor: editorHtml, sesion: sesionHtml, resumen: resumenHtml, progreso: progresoHtml, reloj: relojVistaHtml, ejercicio: ejercicioHtml, detalle: detalleHtml }[st.vista]();
    el.innerHTML = `<section class="entreno" data-vista="${st.vista}">${cuerpo}${st.vista !== 'sesion' ? `<p class="err" id="ent-err" role="alert">${esc(st.err)}</p><p class="muted" id="ent-msg" role="status">${esc(st.msg)}</p>` : ''}</section>`;
    st.msg = '';
    reloj.asegurarTick();
    if (st.vista === 'sesion') tick();
  }

  // ---------- Eventos ----------
  const sincronizarEditor = (t) => {
    if (!st.editor) return;
    if (t.id === 'r-nombre') st.editor.nombre = t.value;
    else if (t.dataset && t.dataset.f) { const x = st.editor.ejercicios[Number(t.dataset.i)]; if (x) x[t.dataset.f] = t.value.trim() === '' ? NaN : Number(t.value.replace(',', '.')); }
  };
  const on = (tipo, fn) => el.addEventListener(tipo, fn, { signal: ac.signal });
  reloj.conectar(el, ac.signal);
  on('input', (ev) => {
    const t = ev.target;
    if (st.vista === 'editor') {
      sincronizarEditor(t);
      if (t.id === 'lib-buscar') {
        st.buscar = t.value;
        const pos = t.selectionStart; pintar();
        const n = $('#lib-buscar'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch { /* tipo search */ } }
      }
    } else if (st.vista === 'sesion') {
      if (t.id === 'd-obj' || t.id === 'd-barra') calcularDiscosDom();
      else if (t.id === 'ses-kg' || t.id === 'ses-reps') leerCampos();
      else if (t.id === 'ses-notas') st.notas = t.value;
      else if (t.id === 'rep-buscar' && st.reemp) {
        st.reemp.buscar = t.value; leerCampos();
        const pos = t.selectionStart; pintar();
        const n = $('#rep-buscar'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch { /* tipo search */ } }
      }
    }
  });
  on('change', (ev) => {
    const t = ev.target;
    if (st.vista === 'editor') {
      sincronizarEditor(t);
      if (t.id === 'lib-grupo') { st.grupo = t.value; pintar(); }
    } else if (st.vista === 'sesion' && t.id === 'ses-rpe') leerCampos();
    else if (st.vista === 'sesion' && t.id === 'rep-guardar' && st.reemp) st.reemp.guardar = t.checked;
  });
  on('click', async (ev) => {
    const b = ev.target.closest('[data-act]');
    if (!b || !el.contains(b)) return;
    const a = b.dataset.act; const id = b.dataset.id; const i = Number(b.dataset.i);
    const s = st.ses;
    try {
      switch (a) {
        case 'empezar': empezar(st.rutinas.find((r) => r.id === id)); break;
        case 'retomar': retomar(); break;
        case 'descartar':
          if (st.confirmar === 'descartar') { st.confirmar = null; borrarActual(); st.msg = 'Sesión descartada.'; } else st.confirmar = 'descartar';
          pintar(); break;
        case 'editar': abrirEditor(st.rutinas.find((r) => r.id === id)); break;
        case 'nueva': abrirEditor(null); break;
        case 'instalar': await instalar(id); break;
        case 'progreso': st.vista = 'progreso'; pintar(); break;
        case 'reloj': st.vista = 'reloj'; st.err = ''; pintar(); break;
        case 'reloj-ses': st.relojAbierto = !st.relojAbierto; leerCampos(); pintar(); break;
        case 'pausa-ses': st.ses = s.pausadoDesde != null ? reanudarSesion(s, Date.now()) : pausarSesion(s, Date.now()); guardarActual(st.ses); pintar(); break;
        case 'ver-ses': st.detId = id; st.confirmar = null; st.err = ''; st.vista = 'detalle'; pintar(); window.scrollTo(0, 0); break;
        case 'borrar-ses':
          if (st.confirmar === 'borrar-ses') {
            await api.training.borrarSesion(id);
            st.sesiones = await api.training.sesiones(); st.confirmar = null; st.detId = null; st.vista = 'home'; st.msg = 'Sesión eliminada.';
          } else st.confirmar = 'borrar-ses';
          pintar(); break;
        case 'reemplazar': leerCampos(); st.reemp = st.reemp ? null : { buscar: '', guardar: false }; pintar(); break;
        case 'cancelar-reemplazo': st.reemp = null; pintar(); break;
        case 'elegir-reemplazo': await elegirReemplazo(id); break;
        case 'ver-ej': st.ejId = id; st.vista = 'ejercicio'; pintar(); break;
        case 'volver': st.vista = 'home'; st.confirmar = null; st.err = ''; pintar(); break;
        case 'subir': case 'bajar': {
          const l = st.editor.ejercicios; const j = a === 'subir' ? i - 1 : i + 1;
          if (j >= 0 && j < l.length) { [l[i], l[j]] = [l[j], l[i]]; pintar(); }
          break;
        }
        case 'quitar': st.editor.ejercicios.splice(i, 1); pintar(); break;
        case 'agregar-ej': st.editor.ejercicios.push({ ejercicio_id: id, ...COMUN }); st.err = ''; pintar(); break;
        case 'crear-ej': {
          const nuevo = await api.training.guardarEjercicio({ nombre: $('#x-nombre').value, grupo: $('#x-grupo').value, equipo: $('#x-equipo').value });
          st.propios = await api.training.ejercicios();
          st.mapa = new Map([...st.biblioteca, ...st.propios].map((e) => [e.id, e]));
          st.editor.ejercicios.push({ ejercicio_id: nuevo.id, ...COMUN }); st.err = ''; pintar(); break;
        }
        case 'guardar-rutina': await guardarEditor(); break;
        case 'borrar-rutina':
          if (st.confirmar === 'borrar') { await api.training.borrarRutina(st.editor.id); st.rutinas = await api.training.rutinas(); st.confirmar = null; st.vista = 'home'; st.msg = 'Rutina borrada.'; } else st.confirmar = 'borrar';
          pintar(); break;
        case 'kg-': case 'kg+': { const { c } = leerCampos(); const inc = incrementoPorEquipo(ej(s.plan[s.idx].ejercicio_id).equipo); c.kg = Math.max(0, Math.round(((Number.isFinite(c.kg) ? c.kg : 0) + (a === 'kg+' ? inc : -inc)) * 100) / 100); pintar(); break; }
        case 'reps-': case 'reps+': { const { c } = leerCampos(); c.reps = Math.max(1, (Number.isFinite(c.reps) ? c.reps : 0) + (a === 'reps+' ? 1 : -1)); pintar(); break; }
        case 'hecha': serieHecha(); break;
        case 'deshacer': { const l = hechasDe(s.idx); if (l.length) { s.series.splice(s.series.lastIndexOf(l[l.length - 1]), 1); s.rest = null; s.cur = null; guardarActual(s); pintar(); } break; }
        case 'saltar-serie': {
          const p = s.plan[s.idx]; const h = hechasDe(s.idx).length;
          if (p.series > h && p.series > 1) p.series -= 1;
          else if (s.idx < s.plan.length - 1) { irEjercicio(s.idx + 1); break; }
          s.cur = null; guardarActual(s);
          if (h >= p.series && s.idx < s.plan.length - 1) irEjercicio(s.idx + 1); else pintar();
          break;
        }
        case 'mas-serie': { const p = s.plan[s.idx]; if (p.series < 20) { p.series += 1; s.cur = null; guardarActual(s); pintar(); } break; }
        case 'siguiente': irEjercicio(s.idx + 1); break;
        case 'anterior': irEjercicio(s.idx - 1); break;
        case 'mas15': if (s.rest) { s.rest.fin = Math.max(s.rest.fin, Date.now()) + 15000; s.rest.avisado = false; guardarActual(s); pintar(); } break;
        case 'saltar-descanso': s.rest = null; guardarActual(s); pintar(); break;
        case 'discos': st.discos = !st.discos; leerCampos(); pintar(); break;
        case 'terminar': await terminar(); break;
        case 'pausar': detener(); st.ses = null; st.vista = 'home'; pintar(); break;
        default: break;
      }
    } catch (e) { falla(e); if (alive()) pintar(); }
  });

  cargar().then(() => {
    if (!alive()) return;
    pintar();
  }).catch((e) => {
    if (!alive()) return;
    el.innerHTML = `<section class="entreno"><h1>Entreno</h1><p class="err" role="alert">${esc(e && e.message ? e.message : 'No pudimos cargar tus entrenamientos.')}</p></section>`;
  });
  pintar();
  return undefined;
}
