// Vista "Semana" (solo modo personal): promedio de 7 días, peso y tendencia, mantenimiento medido,
// alertas del coach, medidas y fotos de progreso.
import { ilustracion } from './iconos.js';
import { esc } from './html.js';
import { todayCL, addDays, fmtCL, diaCorto } from '../lib/dates.js';
import {
  alertas as calcAlertas, promedioSemana, tendenciaPeso, tendenciaSerie, limpiarPesos, mantenimientoMedido, datosMantenimiento,
  mantenimientoEstimado, grasaCorporalNavy,
} from '../lib/coach.js';
import { targetsParaFecha } from '../lib/metas.js';
import { fotos as fotosDb, redimensionar } from '../lib/fotos.js';

const VENTANA_DIAS = 42;
const SEMANAS_GRAFICO = 12;
const CAMPOS_MEDIDA = [['cintura', 'Cintura'], ['cadera', 'Cadera'], ['pecho', 'Pecho'], ['brazo', 'Brazo'], ['muslo', 'Muslo'], ['cuello', 'Cuello']];

export const fmtN = (n, d = 1) => (Number.isFinite(Number(n)) ? String(Math.round(Number(n) * 10 ** d) / 10 ** d).replace('.', ',') : '');
const signo = (n) => (n > 0 ? '+' : n < 0 ? '−' : '');
export function parseNum(s) {
  const t = String(s == null ? '' : s).trim().replace(',', '.');
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}

// Carga lo necesario (pesos y diario de las últimas 6 semanas) para coach y tira semanal.
export async function cargarDatos(api, hoy) {
  const desde = addDays(hoy, -VENTANA_DIAS);
  const [pesos, diario, perfil] = await Promise.all([api.weights.list(desde, hoy), api.diary.range(desde, hoy), api.profile.get()]);
  return { pesos: pesos || [], diario: diario || [], perfil };
}

// Referencia de mantenimiento: valor guardado por la persona > medido > estimado por actividad.
export function referenciaMantenimiento({ perfil, pesos, diario, hoy }) {
  const man = perfil && perfil.mantenimientoManual && Number(perfil.mantenimientoManual.kcal);
  const medido = mantenimientoMedido({ pesos, diario, hoy });
  if (man > 0) return { kcal: man, fuente: 'guardado', medido };
  if (medido) return { kcal: medido.kcal, fuente: 'medido', medido };
  const t = tendenciaPeso(pesos, { hoy });
  const est = mantenimientoEstimado(perfil, t.pesoTendencia);
  return { kcal: est, fuente: est ? 'estimado' : null, medido };
}
const FUENTE = { guardado: 'el que guardaste', medido: 'medido', estimado: 'estimado por tu actividad' };

// ---- Piezas de HTML (puras, exportadas para pruebas) ----

export function alertasHtml(lista) {
  if (!lista || !lista.length) return '';
  return lista.map((a) => `<section class="card alerta ${a.nivel === 'atencion' ? 'atencion' : 'info'}" data-id="${esc(a.id)}">
    <h2>${esc(a.titulo)}</h2><p>${esc(a.texto)}</p></section>`).join('');
}

function diffTxt(d, ref) {
  if (d == null) return '';
  if (Math.abs(d) < 25) return `Quedas a la par de ${ref}.`;
  return `${fmtN(Math.abs(d), 0)} kcal ${d < 0 ? 'por debajo de' : 'por encima de'} ${ref}.`;
}

export function barrasHtml(prom) {
  const max = Math.max(prom.meta ? prom.meta * 1.25 : 0, ...prom.dias.map((d) => (d.meta || 0) * 1.25), ...prom.dias.map((d) => d.kcal), 1);
  const barras = prom.dias.map((d) => {
    const h = Math.round((d.kcal / max) * 100);
    return `<li class="barra ${d.registrado ? `e-${d.estado}` : 'e-sin'}${d.hoy ? ' hoy' : ''}" data-fecha="${esc(d.fecha)}" data-estado="${esc(d.estado)}">
      <span class="barra-k">${d.registrado ? esc(d.kcal) : '—'}</span>
      <span class="barra-pista"><i style="--h:${h}%"></i>${(d.meta || prom.meta) ? `<b class="barra-meta" style="--m:${Math.round(((d.meta || prom.meta) / max) * 100)}%"></b>` : ''}</span>
      <span class="barra-d">${esc(diaCorto(d.fecha))}</span></li>`;
  }).join('');
  return `<ul class="barras" aria-label="Calorías por día">${barras}</ul>`;
}

export function promedioHtml(prom, ref) {
  if (prom.promedio == null) {
    return `<h2>Últimos 7 días</h2><div class="vacio vacio-chico">${ilustracion('grafico')}<p class="vacio-x">Aún no hay días con comidas registradas esta semana. Cuando registres, aquí verás tu promedio.</p></div>${barrasHtml(prom)}`;
  }
  const lineas = [`<p class="prom-num"><b id="prom-kcal">${esc(prom.promedio)}</b> kcal al día en promedio <span class="muted">(${esc(prom.diasRegistrados)} de 7 días con registro)</span></p>`];
  if (prom.meta) lineas.push(`<p class="muted" id="prom-meta">Meta${prom.dias.some((d) => d.meta && d.meta !== prom.dias[0].meta) ? ' promedio' : ''}: ${esc(prom.meta)} kcal. ${esc(diffTxt(prom.vsMeta, 'tu meta'))}</p>`);
  if (ref && ref.kcal) lineas.push(`<p class="muted" id="prom-mant">Mantenimiento ${esc(FUENTE[ref.fuente] || '')}: ${esc(ref.kcal)} kcal. ${esc(diffTxt(prom.vsMantenimiento, 'tu mantenimiento'))}</p>`);
  return `<h2>Últimos 7 días</h2>${lineas.join('')}${barrasHtml(prom)}`;
}

const dm = (iso) => fmtCL(iso).slice(0, 5);

// Gráfico de peso: puntos de cada pesaje y línea de tendencia (últimas 12 semanas).
export function pesoGraficoSvg(pesos, hoy, semanas = SEMANAS_GRAFICO) {
  const desde = addDays(hoy, -(semanas * 7 - 1));
  const serie = tendenciaSerie(pesos).filter((p) => p.fecha >= desde && p.fecha <= hoy);
  if (serie.length < 2) return '';
  const W = 320; const H = 170; const L = 38; const R = 10; const T = 10; const B = 24;
  const vals = serie.flatMap((p) => [p.kg, p.tendencia]);
  const ymin = Math.floor(Math.min(...vals) - 0.5);
  const ymax = Math.ceil(Math.max(...vals) + 0.5);
  const dias = semanas * 7 - 1;
  const x = (f) => Math.round((L + ((new Date(`${f}T00:00:00Z`) - new Date(`${desde}T00:00:00Z`)) / 86400000 / dias) * (W - L - R)) * 10) / 10;
  const y = (kg) => Math.round((T + (1 - (kg - ymin) / (ymax - ymin)) * (H - T - B)) * 10) / 10;
  const puntos = serie.map((p) => `<circle class="g-pt" cx="${x(p.fecha)}" cy="${y(p.kg)}" r="3.5"/>`).join('');
  const linea = serie.map((p) => `${x(p.fecha)},${y(p.tendencia)}`).join(' ');
  const ult = serie[serie.length - 1];
  return `<svg class="grafico" viewBox="0 0 ${W} ${H}" role="img" aria-label="Peso de las últimas ${semanas} semanas: ${serie.length} registros, tendencia actual ${fmtN(ult.tendencia)} kg" data-n="${serie.length}">
    <line class="g-eje" x1="${L}" y1="${y(ymax)}" x2="${W - R}" y2="${y(ymax)}"/><line class="g-eje" x1="${L}" y1="${y(ymin)}" x2="${W - R}" y2="${y(ymin)}"/>
    <text class="g-txt" x="${L - 4}" y="${y(ymax) + 4}" text-anchor="end">${ymax}</text><text class="g-txt" x="${L - 4}" y="${y(ymin) + 4}" text-anchor="end">${ymin}</text>
    <text class="g-txt" x="${L}" y="${H - 6}">${esc(dm(desde))}</text><text class="g-txt" x="${W - R}" y="${H - 6}" text-anchor="end">${esc(dm(hoy))}</text>
    <polyline class="g-tend" points="${linea}" fill="none"/>${puntos}</svg>`;
}

export function pesoResumenHtml(pesos, hoy) {
  const L = limpiarPesos(pesos);
  if (!L.length) return '<p class="muted">Registra tu peso unas veces por semana, siempre en condiciones parecidas (por ejemplo, en ayunas). Lo importante es la tendencia, no cada día.</p>';
  const t = tendenciaPeso(L, { hoy });
  const ult = L[L.length - 1];
  let ritmo = '';
  if (t.kgPorSemana != null) {
    const a = Math.abs(t.kgPorSemana);
    ritmo = a < 0.1 ? ' Tu peso se mantiene estable.' : ` Va ${t.kgPorSemana < 0 ? 'bajando' : 'subiendo'} unos ${fmtN(a, 2)} kg por semana.`;
  }
  return `<p id="peso-tend">Tendencia: <b>${fmtN(t.pesoTendencia)} kg</b>. Último registro: ${fmtN(ult.kg)} kg (${esc(fmtCL(ult.fecha))}).${esc(ritmo)}</p>
    <p class="muted">El peso sube y baja un poco por agua y digestión; la línea de tendencia suaviza esas variaciones.</p>`;
}

export function pesoListaHtml(pesos, max = 8) {
  const L = limpiarPesos(pesos);
  const notas = new Map((pesos || []).filter((p) => p && p.nota).map((p) => [p.fecha, p.nota]));
  const ultimos = L.slice(-max).reverse();
  if (!ultimos.length) return '';
  return `<ul class="lista-fina" id="peso-lista">${ultimos.map((p) => `<li data-fecha="${esc(p.fecha)}">
    <span><b>${esc(fmtN(p.kg))} kg</b> <span class="muted">${esc(fmtCL(p.fecha))}${notas.has(p.fecha) ? ` · ${esc(notas.get(p.fecha))}` : ''}</span></span>
    <button class="del" type="button" data-accion="peso-borrar" data-fecha="${esc(p.fecha)}" aria-label="Borrar peso del ${esc(fmtCL(p.fecha))}">×</button></li>`).join('')}</ul>`;
}

export function pesoFormHtml(hoy) {
  return `<form id="peso-form" class="fila-form" novalidate>
    <div class="field"><label for="peso-kg">Peso (kg)</label><input id="peso-kg" inputmode="decimal" autocomplete="off" placeholder="Ej. 82,4"></div>
    <div class="field"><label for="peso-fecha">Fecha</label><input id="peso-fecha" type="date" value="${esc(hoy)}" max="${esc(hoy)}"></div>
    <div class="field campo-ancho"><label for="peso-nota">Nota (opcional)</label><input id="peso-nota" maxlength="200" autocomplete="off"></div>
    <button class="btn primary" id="peso-guardar" type="submit">Guardar peso</button></form>
    <p class="err" id="peso-msg" role="alert"></p>`;
}

export function mantenimientoHtml({ ref, datos, medido, hoy, estimado }) {
  const man = ref && ref.fuente === 'guardado';
  let cuerpo;
  if (medido) {
    cuerpo = `<p class="prom-num"><b id="mant-kcal">${esc(medido.kcal)}</b> kcal al día</p>
      <p class="muted" id="mant-conf">Confianza: <b>${esc(medido.confianza)}</b>, con ${esc(medido.dias)} días de comidas registradas. Se calcula con lo que comes y cómo cambia tu peso; mientras más días registres, más preciso es.</p>`;
  } else {
    cuerpo = `<p class="muted" id="mant-falta">Para medir tu mantenimiento necesitas al menos 14 días con comidas registradas y 3 pesos en las últimas 6 semanas. Llevas ${esc(datos.diasRegistro)} días y ${esc(datos.pesos)} pesos.</p>
      ${estimado ? `<p class="muted">Mientras tanto, tu mantenimiento estimado por actividad es de unas ${esc(estimado)} kcal.</p>` : ''}`;
  }
  const guardado = man ? `<p id="mant-guardado" class="ok-txt">Estás usando ${esc(ref.kcal)} kcal como tu mantenimiento. Se aplica al recalcular tus metas: abre tu perfil y guárdalo.</p>
      <button class="btn" type="button" id="mant-quitar">Volver al estimado por actividad</button>` : '';
  const usar = medido && !(man && ref.kcal === medido.kcal) ? '<button class="btn primary" type="button" id="mant-usar">Usar como mi mantenimiento</button>' : '';
  return `<h2>Mantenimiento medido</h2>${cuerpo}${usar}${guardado}<p class="err" id="mant-msg" role="alert"></p>`;
}

export function medidasFormHtml(hoy) {
  return `<form id="med-form" novalidate><div class="field"><label for="med-fecha">Fecha</label><input id="med-fecha" type="date" value="${esc(hoy)}" max="${esc(hoy)}"></div>
    <div class="crear-grid">${CAMPOS_MEDIDA.map(([k, t]) => `<div class="field"><label for="med-${k}">${t} (cm)</label><input id="med-${k}" inputmode="decimal" autocomplete="off"></div>`).join('')}</div>
    <button class="btn" id="med-guardar" type="submit">Guardar medidas</button></form>
    <p class="err" id="med-msg" role="alert"></p>`;
}

export function medidasResumenHtml(medidas, perfil) {
  const L = [...(medidas || [])].sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
  if (!L.length) return '';
  const ult = L[L.length - 1];
  const ant = L.length > 1 ? L[L.length - 2] : null;
  const filas = CAMPOS_MEDIDA.filter(([k]) => ult[k] != null).map(([k, t]) => {
    const d = ant && ant[k] != null ? Math.round((ult[k] - ant[k]) * 10) / 10 : null;
    return `<li><span>${t}</span><span><b>${esc(fmtN(ult[k]))} cm</b>${d ? ` <span class="muted">(${signo(d)}${esc(fmtN(Math.abs(d)))} cm desde ${esc(fmtCL(ant.fecha))})</span>` : ''}</span></li>`;
  }).join('');
  let navy = '';
  const conBase = [...L].reverse().find((m) => m.cintura != null && m.cuello != null);
  if (conBase && perfil) {
    const r = grasaCorporalNavy({ sexo: perfil.sexo, alturaCm: Number(perfil.estatura_cm), cinturaCm: conBase.cintura, cuelloCm: conBase.cuello, caderaCm: conBase.cadera });
    if (r.pct != null) navy = `<p id="med-navy">Grasa corporal estimada (método de la Marina de EE. UU.): <b>${esc(fmtN(r.pct))} %</b>. Es una aproximación; úsala para comparar en el tiempo, no como valor exacto.</p>`;
    else if (conBase.cadera == null && perfil.sexo === 'm') navy = '<p class="muted">Agrega la cadera para estimar el porcentaje de grasa.</p>';
  }
  return `<p class="muted">Último registro: ${esc(fmtCL(ult.fecha))}</p><ul class="lista-fina" id="med-lista">${filas}</ul>${navy}
    <button class="link" type="button" data-accion="med-borrar" data-fecha="${esc(ult.fecha)}">Borrar el registro del ${esc(fmtCL(ult.fecha))}</button>`;
}

export function fotosHtml(lista, urls = new Map()) {
  const thumbs = (lista || []).map((f) => `<li class="foto" data-id="${esc(f.id)}">
    <img src="${esc(urls.get(f.id) || '')}" alt="Foto de progreso del ${esc(fmtCL(f.fecha))}" loading="lazy">
    <span class="foto-f">${esc(fmtCL(f.fecha))}</span>
    <button class="del" type="button" data-accion="foto-borrar" data-id="${esc(f.id)}" aria-label="Borrar foto del ${esc(fmtCL(f.fecha))}">×</button></li>`).join('');
  return `<p class="muted" id="fotos-aviso">Las fotos se guardan solo en este dispositivo y no van en el respaldo. Si cambias de teléfono o borras los datos del navegador, se pierden.</p>
    <div class="sheet-acciones"><label class="btn" for="foto-cam" id="foto-tomar">Tomar foto</label><label class="btn" for="foto-gal" id="foto-elegir">Elegir de la galería</label></div>
    <input id="foto-cam" type="file" accept="image/*" capture="environment" hidden><input id="foto-gal" type="file" accept="image/*" hidden>
    <p class="err" id="foto-msg" role="alert"></p>
    ${thumbs ? `<ul class="fotos" id="fotos-lista">${thumbs}</ul>` : `<div class="vacio vacio-chico" id="fotos-vacio">${ilustracion('foto')}<p class="vacio-x">Aún no hay fotos.</p></div>`}`;
}

// ---- Montaje ----

export function mountProgreso(el, ctx) {
  const { api } = ctx;
  const alive = ctx.alive || (() => true);
  const ac = new AbortController(); // #app es persistente: los listeners se quitan al salir de la vista
  const on = (tipo, fn) => el.addEventListener(tipo, fn, { signal: ac.signal });
  if (!api.local || !api.weights) {
    el.innerHTML = '<section class="msg"><h1>Semana</h1><p>Esta sección está disponible en el modo personal de Forja.</p></section>';
    return;
  }
  const hoy = todayCL();
  el.innerHTML = `<section class="semana"><h1>Semana</h1>
    <a class="card enlace-plan" href="#plan" id="sem-plan"><h2>Plan semanal</h2><p class="muted">Arma tus comidas de la semana y obtén la lista de compras.</p><span class="link-txt">Abrir Plan</span></a>
    <p class="err" id="sem-err" role="alert"></p>
    <div id="sem-alertas"></div>
    <section class="card" id="sem-promedio"><p class="muted">Cargando…</p></section>
    <section class="card" id="sem-peso"><h2>Peso</h2><div id="peso-grafico"></div><div id="peso-resumen"></div>${pesoFormHtml(hoy)}<div id="peso-lista-box"></div></section>
    <section class="card" id="sem-mant"></section>
    <section class="card" id="sem-medidas"><h2>Medidas</h2><div id="med-resumen"></div>${medidasFormHtml(hoy)}</section>
    <section class="card" id="sem-fotos"><h2>Fotos de progreso</h2><div id="fotos-box"></div></section>
  </section>`;
  const $ = (s) => el.querySelector(s);
  const st = { pesos: [], diario: [], medidas: [], perfil: ctx.profile, fotos: [], urls: new Map() };
  const metas = () => { const pf = st.perfil || ctx.profile; return pf ? (f) => targetsParaFecha(pf, f) : {}; };
  const msgErr = (e) => (e && e.message ? e.message : 'No se pudo completar la acción. Intenta de nuevo.');
  const decir = (id, t, ok = false) => { const p = $(id); if (p) { p.textContent = t; p.classList.toggle('ok', ok); } };

  function pintarSemana() {
    const ref = referenciaMantenimiento({ perfil: st.perfil, pesos: st.pesos, diario: st.diario, hoy });
    const prom = promedioSemana(st.diario, metas(), hoy, { mantenimiento: ref.kcal });
    $('#sem-promedio').innerHTML = promedioHtml(prom, ref);
    $('#sem-alertas').innerHTML = alertasHtml(calcAlertas({ perfil: st.perfil, pesos: st.pesos, diario: st.diario, metas: metas(), hoy }));
    const datos = datosMantenimiento({ pesos: st.pesos, diario: st.diario, hoy });
    const t = tendenciaPeso(st.pesos, { hoy });
    $('#sem-mant').innerHTML = mantenimientoHtml({ ref, datos, medido: ref.medido, hoy, estimado: mantenimientoEstimado(st.perfil, t.pesoTendencia) });
  }
  function pintarPeso() {
    const g = pesoGraficoSvg(st.pesos, hoy);
    $('#peso-grafico').innerHTML = g || (st.pesos.length ? '<p class="muted">Con dos registros o más verás aquí el gráfico de tu tendencia.</p>' : '');
    $('#peso-resumen').innerHTML = pesoResumenHtml(st.pesos, hoy);
    $('#peso-lista-box').innerHTML = pesoListaHtml(st.pesos);
  }
  if (ctx.onLeave) ctx.onLeave(() => { ac.abort(); for (const u of st.urls.values()) URL.revokeObjectURL(u); st.urls = new Map(); });
  const pintarMedidas = () => { $('#med-resumen').innerHTML = medidasResumenHtml(st.medidas, st.perfil); };
  function pintarFotos() {
    for (const u of st.urls.values()) URL.revokeObjectURL(u);
    st.urls = new Map(st.fotos.map((f) => [f.id, URL.createObjectURL(f.blob)]));
    $('#fotos-box').innerHTML = fotosHtml(st.fotos, st.urls);
  }
  const recargarPesos = async () => { st.pesos = (await api.weights.list(addDays(hoy, -VENTANA_DIAS * 2), hoy)) || []; };

  // Pesos de 12 semanas para el gráfico; diario de 6 semanas para promedio y mantenimiento.
  Promise.all([api.weights.list(addDays(hoy, -SEMANAS_GRAFICO * 7), hoy), api.diary.range(addDays(hoy, -VENTANA_DIAS), hoy), api.measures.list(), api.profile.get()])
    .then(([pesos, diario, medidas, perfil]) => {
      if (!alive()) return;
      st.pesos = pesos || []; st.diario = diario || []; st.medidas = medidas || []; st.perfil = perfil || ctx.profile;
      pintarSemana(); pintarPeso(); pintarMedidas();
    })
    .catch((e) => { if (alive()) decir('#sem-err', 'No pudimos cargar tus datos. Recarga la app.'); console.error(e); });
  fotosDb.listar().then((l) => { if (alive()) { st.fotos = l; pintarFotos(); } })
    .catch(() => { if (alive()) { $('#fotos-box').innerHTML = '<p class="muted">Este navegador no permite guardar fotos.</p>'; } });

  // Peso
  $('#peso-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    decir('#peso-msg', '');
    const kg = parseNum($('#peso-kg').value);
    if (!Number.isFinite(kg) || kg < 30 || kg > 400) { decir('#peso-msg', 'Ingresa tu peso en kg, entre 30 y 400.'); return; }
    const fecha = $('#peso-fecha').value || hoy;
    if (fecha > hoy) { decir('#peso-msg', 'La fecha no puede ser futura.'); return; }
    const btn = $('#peso-guardar');
    btn.disabled = true;
    try {
      await api.weights.upsert({ fecha, kg, nota: $('#peso-nota').value });
      if (!alive()) return;
      await recargarPesos();
      $('#peso-kg').value = ''; $('#peso-nota').value = '';
      pintarPeso(); pintarSemana();
      decir('#peso-msg', 'Peso guardado.', true);
    } catch (e) { if (alive()) decir('#peso-msg', msgErr(e)); } finally { btn.disabled = false; }
  });

  // Medidas
  $('#med-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    decir('#med-msg', '');
    const row = { fecha: $('#med-fecha').value || hoy };
    for (const [k] of CAMPOS_MEDIDA) {
      const raw = $(`#med-${k}`).value.trim();
      if (!raw) continue;
      const n = parseNum(raw);
      if (!Number.isFinite(n) || n < 10 || n > 300) { decir('#med-msg', 'Las medidas deben estar entre 10 y 300 cm.'); return; }
      row[k] = n;
    }
    if (Object.keys(row).length < 2) { decir('#med-msg', 'Ingresa al menos una medida.'); return; }
    if (row.fecha > hoy) { decir('#med-msg', 'La fecha no puede ser futura.'); return; }
    try {
      await api.measures.upsert(row);
      if (!alive()) return;
      st.medidas = (await api.measures.list()) || [];
      for (const [k] of CAMPOS_MEDIDA) $(`#med-${k}`).value = '';
      pintarMedidas();
      decir('#med-msg', 'Medidas guardadas.', true);
    } catch (e) { if (alive()) decir('#med-msg', msgErr(e)); }
  });

  // Fotos
  async function agregarFoto(input) {
    const f = input.files && input.files[0];
    if (!f) return;
    decir('#foto-msg', 'Guardando foto…', true);
    try {
      const blob = await redimensionar(f);
      await fotosDb.guardar(blob, { fecha: hoy });
      st.fotos = await fotosDb.listar();
      if (!alive()) return;
      pintarFotos();
      decir('#foto-msg', 'Foto guardada.', true);
    } catch (e) { if (alive()) decir('#foto-msg', msgErr(e)); } finally { input.value = ''; }
  }
  on('change', (ev) => { if (ev.target.id === 'foto-cam' || ev.target.id === 'foto-gal') agregarFoto(ev.target); });

  // Acciones por delegación: borrar y mantenimiento
  on('click', async (ev) => {
    const t = ev.target.closest('button');
    if (!t || !el.contains(t)) return;
    decir('#sem-err', '');
    try {
      if (t.dataset.accion === 'peso-borrar') {
        await api.weights.remove(t.dataset.fecha);
        await recargarPesos();
        if (alive()) { pintarPeso(); pintarSemana(); }
      } else if (t.dataset.accion === 'med-borrar') {
        await api.measures.remove(t.dataset.fecha);
        st.medidas = (await api.measures.list()) || [];
        if (alive()) pintarMedidas();
      } else if (t.dataset.accion === 'foto-borrar') {
        if (t.dataset.armado !== '1') { t.dataset.armado = '1'; t.textContent = 'Borrar'; t.classList.add('armado'); t.setAttribute('aria-label', 'Confirmar: borrar esta foto'); return; }
        await fotosDb.borrar(t.dataset.id);
        st.fotos = await fotosDb.listar();
        if (alive()) pintarFotos();
      } else if (t.id === 'mant-usar') {
        const ref = referenciaMantenimiento({ perfil: st.perfil, pesos: st.pesos, diario: st.diario, hoy });
        if (!ref.medido) return;
        const saved = await api.profile.save({ mantenimientoManual: { kcal: ref.medido.kcal, fecha: hoy, confianza: ref.medido.confianza } });
        st.perfil = saved; if (ctx.setProfile) ctx.setProfile(saved);
        if (alive()) pintarSemana();
      } else if (t.id === 'mant-quitar') {
        const saved = await api.profile.save({ mantenimientoManual: null });
        st.perfil = saved; if (ctx.setProfile) ctx.setProfile(saved);
        if (alive()) pintarSemana();
      }
    } catch (e) { if (alive()) decir('#sem-err', msgErr(e)); }
  });
}
