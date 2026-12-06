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
