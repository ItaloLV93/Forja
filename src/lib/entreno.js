// Entrenamiento: cálculos puros (progresión, e1RM, volumen, discos). Sin DOM ni almacenamiento.

export const GRUPOS = [
  ['pecho', 'Pecho'], ['espalda', 'Espalda'], ['hombros', 'Hombros'], ['biceps', 'Bíceps'],
  ['triceps', 'Tríceps'], ['piernas', 'Piernas'], ['gluteos', 'Glúteos'], ['core', 'Core'],
];
export const EQUIPOS = [
  ['barra', 'Barra'], ['mancuernas', 'Mancuernas'], ['maquina', 'Máquina'], ['polea', 'Polea'], ['peso_corporal', 'Peso corporal'], ['otro', 'Otro'],
];
export const IDS_GRUPO = GRUPOS.map(([id]) => id);
export const IDS_EQUIPO = EQUIPOS.map(([id]) => id);
export const nombreGrupo = (id) => (GRUPOS.find(([g]) => g === id) || [null, 'Otro'])[1];
export const nombreEquipo = (id) => (EQUIPOS.find(([g]) => g === id) || [null, 'Otro'])[1];

const num = (n) => typeof n === 'number' && Number.isFinite(n);
const r1 = (x) => Math.round(x * 10) / 10;
const r2 = (x) => Math.round(x * 100) / 100;

// Incremento de carga sugerido según el equipo.
export const incrementoPorEquipo = (equipo) => (equipo === 'mancuernas' ? 2 : 2.5);

// 1RM estimado (Epley). Con 1 repetición es el mismo peso; datos no válidos dan 0.
export function e1RM(kg, reps) {
  if (!num(kg) || !num(reps) || kg <= 0 || reps < 1) return 0;
  if (reps === 1) return r1(kg);
  return r1(kg * (1 + reps / 30));
}

// Doble progresión sobre las series de la última sesión de un ejercicio: [{ kg, reps, rpe? }].
// Si todas llegaron al tope de repeticiones con RPE <= 9 (o sin RPE), sube la carga; si no, mantiene y pide una repetición más.
export function progresion(historial, { repMin, repMax, incremento = 2.5 } = {}) {
  const series = (Array.isArray(historial) ? historial : []).filter((s) => s && num(s.kg) && num(s.reps) && s.reps > 0);
  if (!series.length || !num(repMin) || !num(repMax)) return null;
  const kg = Math.max(...series.map((s) => s.kg));
  const enTope = series.every((s) => s.reps >= repMax && (s.rpe == null || s.rpe <= 9));
  if (enTope) return { kg: r2(kg + incremento), reps: repMin, sube: true, motivo: `Lograste ${repMax} repeticiones en todas las series: sube ${incremento} kg.` };
  const minReps = Math.min(...series.map((s) => s.reps));
  const reps = Math.min(repMax, Math.max(repMin, minReps + 1));
  return { kg, reps, sube: false, motivo: `Mantén ${kg} kg y busca ${reps} repeticiones por serie.` };
}

export const volumenSerie = (s) => (s && num(s.kg) && num(s.reps) ? s.kg * s.reps : 0);
export const volumenSesion = (sesion) => r1(((sesion && sesion.series) || []).reduce((a, s) => a + volumenSerie(s), 0));

// Series y volumen por grupo muscular. `ejercicios` es la lista completa (biblioteca + propios).
export function volumenSemanalPorGrupo(sesiones, ejercicios) {
  const grupoDe = new Map((ejercicios || []).map((e) => [e.id, e.grupo]));
  const out = {};
  for (const ses of sesiones || []) {
    for (const s of ses.series || []) {
      const g = grupoDe.get(s.ejercicio_id) || 'otro';
      const o = (out[g] ||= { series: 0, volumen: 0 });
      o.series += 1;
      o.volumen = r1(o.volumen + volumenSerie(s));
    }
  }
  return out;
}

// Mejores marcas de un ejercicio: mejor e1RM y mayor peso. Devuelve null si no hay series.
export function recordPersonal(sesiones, ejercicioId) {
  let e1 = null;
  let max = null;
  for (const ses of sesiones || []) {
    for (const s of ses.series || []) {
      if (s.ejercicio_id !== ejercicioId || !num(s.kg) || !num(s.reps) || s.reps < 1) continue;
      const v = e1RM(s.kg, s.reps);
      if (!e1 || v > e1.valor) e1 = { valor: v, kg: s.kg, reps: s.reps, fecha: ses.fecha };
      if (!max || s.kg > max.kg || (s.kg === max.kg && s.reps > max.reps)) max = { kg: s.kg, reps: s.reps, fecha: ses.fecha };
    }
  }
  return e1 ? { e1rm: e1, pesoMax: max } : null;
}

// Récords nuevos de una sesión frente a las anteriores (solo si ya había historial del ejercicio).
export function prsNuevos(previas, sesion) {
  const out = [];
  const ids = [...new Set(((sesion && sesion.series) || []).map((s) => s.ejercicio_id))];
  for (const id of ids) {
    const antes = recordPersonal(previas, id);
    const ahora = recordPersonal([sesion], id);
    if (ahora && (!antes || ahora.e1rm.valor > antes.e1rm.valor)) out.push({ ejercicio_id: id, e1rm: ahora.e1rm.valor, anterior: antes ? antes.e1rm.valor : null, primera: !antes });
  }
  return out;
}

// Puntos de e1RM por sesión (mejor serie de cada una), en orden de fecha.
export function serieE1rm(sesiones, ejercicioId) {
  const pts = [];
  for (const ses of [...(sesiones || [])].sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0))) {
    const r = recordPersonal([ses], ejercicioId);
    if (r) pts.push({ fecha: ses.fecha, valor: r.e1rm.valor });
  }
  return pts;
}

export const DISCOS_DEFAULT = [25, 20, 15, 10, 5, 2.5, 1.25];

// Discos por lado para llegar al peso objetivo. `resto` son los kg totales que no se pueden cargar con los discos disponibles.
export function calcularDiscos(pesoObjetivoKg, barraKg = 20, discos = DISCOS_DEFAULT) {
  if (!num(pesoObjetivoKg) || !num(barraKg)) throw new Error('Ingresa números válidos.');
  if (barraKg < 0 || barraKg > 100) throw new Error('El peso de la barra debe estar entre 0 y 100 kg.');
  if (pesoObjetivoKg > 1000) throw new Error('El peso objetivo no puede superar 1000 kg.');
  if (pesoObjetivoKg < barraKg) throw new Error(`El peso objetivo debe ser al menos el de la barra (${barraKg} kg).`);
  const lista = (Array.isArray(discos) ? discos : []).filter((d) => num(d) && d > 0).sort((a, b) => b - a);
  if (!lista.length) throw new Error('No hay discos disponibles.');
  let porLado = (pesoObjetivoKg - barraKg) / 2;
  const out = [];
  for (const d of lista) {
    while (porLado + 1e-9 >= d) { out.push(d); porLado = r2(porLado - d); }
  }
  return { porLado: out, resto: r2(Math.max(0, porLado) * 2) };
}

// 75 -> "1:15", 3725 -> "1:02:05".
export function formatoDuracion(seg) {
  const t = Math.max(0, Math.floor(num(seg) ? seg : 0));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  const ss = String(s).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

// Orden estable de sesiones: por fecha, luego por la hora de su primera serie y por id.
const claveOrden = (s) => [s.fecha, Math.min(...((s.series || []).map((x) => (num(x.hecha_ts) ? x.hecha_ts : 0))), Infinity), s.id || ''];
const cmpSes = (a, b) => {
  const x = claveOrden(a); const y = claveOrden(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
};

// Detalle de una sesión: series por ejercicio (en el orden en que se hicieron) y marca de récord por serie.
// Una serie es récord si su 1RM estimado supera todo lo anterior del ejercicio (sesiones previas y series previas de la
// misma sesión); sin historial previo del ejercicio no se marca (igual que prsNuevos con "primera").
export function resumenSesion(sesion, todas) {
  const series = [...((sesion && sesion.series) || [])].map((s, i) => ({ s, i })).sort((a, b) => ((a.s.hecha_ts || 0) - (b.s.hecha_ts || 0)) || (a.i - b.i)).map((o) => o.s);
  const previas = (todas || []).filter((o) => o && o.id !== sesion.id && cmpSes(o, sesion) < 0);
  const mejor = new Map(); // ejercicio_id -> mejor e1RM previo (null si no hay historial)
  const grupos = new Map();
  let total = 0;
  for (const s of series) {
    if (!mejor.has(s.ejercicio_id)) { const r = recordPersonal(previas, s.ejercicio_id); mejor.set(s.ejercicio_id, r ? r.e1rm.valor : null); }
    const v = e1RM(s.kg, s.reps);
    const previo = mejor.get(s.ejercicio_id);
    const pr = previo != null && v > previo;
    if (pr) mejor.set(s.ejercicio_id, v);
    if (!grupos.has(s.ejercicio_id)) grupos.set(s.ejercicio_id, { ejercicio_id: s.ejercicio_id, series: [], volumen: 0 });
    const g = grupos.get(s.ejercicio_id);
    g.series.push({ kg: s.kg, reps: s.reps, ...(s.rpe != null ? { rpe: s.rpe } : {}), pr });
    g.volumen = r1(g.volumen + volumenSerie(s));
    total += volumenSerie(s);
  }
  return {
    id: sesion.id, fecha: sesion.fecha, rutina_id: sesion.rutina_id || null, duracionSeg: sesion.duracionSeg != null ? sesion.duracionSeg : null,
    notas: sesion.notas || '', volumen: r1(total), totalSeries: series.length, ejercicios: [...grupos.values()],
  };
}

// Reemplaza el ejercicio del paso `idx` de una sesión en curso, conservando series, repeticiones y descanso objetivo.
// Las series ya hechas se quedan con el ejercicio original. No modifica la rutina. Devuelve una sesión nueva.
export function reemplazarEjercicioEnSesion(ses, idx, nuevoId, ultima = null) {
  if (!ses || !Array.isArray(ses.plan) || !ses.plan[idx]) throw new Error('No encontramos ese ejercicio en la sesión.');
  if (typeof nuevoId !== 'string' || !nuevoId) throw new Error('Elige un ejercicio.');
  const viejo = ses.plan[idx];
  if (viejo.ejercicio_id === nuevoId) return ses;
  const plan = ses.plan.map((p, i) => (i === idx ? { ...p, ejercicio_id: nuevoId, reemplaza: p.reemplaza || p.ejercicio_id } : p));
  const hechas = (ses.series || []).filter((x) => x.ix === idx && x.ejercicio_id === nuevoId).length;
  const out = { ...ses, plan, rest: null, cur: null };
  if (ultima && num(ultima.kg) && num(ultima.reps) && ultima.reps > 0) {
    out.cur = { clave: `${idx}:${hechas}`, kg: ultima.kg, reps: ultima.reps, rpe: null, nota: `Última vez: ${r2(ultima.kg)} kg x ${ultima.reps}.` };
  }
  return out;
}

// Sustituye en una rutina el ejercicio `viejoId` por `nuevoId` (el primero que coincida), sin tocar series, repeticiones ni descanso.
export function reemplazarEnRutina(rutina, viejoId, nuevoId) {
  const i = ((rutina && rutina.ejercicios) || []).findIndex((x) => x.ejercicio_id === viejoId);
  if (i < 0) return null;
  return { ...rutina, ejercicios: rutina.ejercicios.map((x, j) => (j === i ? { ...x, ejercicio_id: nuevoId } : x)) };
}

// Candidatos para reemplazar: mismo grupo muscular primero, luego los demás; dentro de cada bloque los propios (id "c-") van antes.
export function candidatosReemplazo(ejercicios, actual, consulta = '') {
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const q = norm(consulta).trim();
  const rango = (e) => (e.grupo === actual.grupo ? 0 : 2) + (typeof e.id === 'string' && e.id.startsWith('c-') ? 0 : 1);
  return (ejercicios || []).filter((e) => e.id !== actual.id && (!q || norm(e.nombre).includes(q)))
    .map((e, i) => ({ e, i })).sort((a, b) => (rango(a.e) - rango(b.e)) || (a.i - b.i)).map((o) => o.e);
}
