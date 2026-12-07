// Metas por perfil: método "proteína primero", overrides manuales y día de recarga. Lógica pura, sin DOM.
import { targets, factorPorDias, DEFICIT_DEFECTO } from './nutrition.js';

export const KCAL_POR_KG = 7700;
export const RECARGA_PCT_DEFECTO = 15;
export const RANGOS_METAS = {
  pesoObjetivo: [35, 300, 'El peso objetivo debe estar entre 35 y 300 kg'],
  deficitPct: [0, 30, 'El déficit debe estar entre 0 y 30 %'],
  factorActividad: [1.2, 1.9, 'El factor de actividad debe estar entre 1,2 y 1,9'],
  proteinaGramos: [60, 400, 'La proteína debe estar entre 60 y 400 g'],
  grasaGramos: [30, 250, 'La grasa debe estar entre 30 y 250 g'],
  kcalManual: [1200, 6000, 'Las kcal deben estar entre 1200 y 6000'],
};
const RANGO_RECARGA_PCT = [0, 40, 'El porcentaje sobre mantenimiento debe estar entre 0 y 40 %'];
const CLAVES = Object.keys(RANGOS_METAS);

const num = (s) => {
  if (typeof s === 'number') return Number.isFinite(s) ? s : NaN;
  const t = String(s == null ? '' : s).trim().replace(',', '.');
  return t !== '' && /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
};
const vacio = (x) => x === undefined || x === null || (typeof x === 'string' && x.trim() === '');
const esObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

// Valida los campos nuevos (strings de formulario o valores guardados). Vacío = sin valor (null).
// Devuelve { errores, valores }; valores es null si hay errores.
export function validarMetas(f) {
  const src = esObj(f) ? f : {};
  const errores = {};
  const valores = {};
  for (const k of CLAVES) {
    const [min, max, msg] = RANGOS_METAS[k];
    if (vacio(src[k])) { valores[k] = null; continue; }
    const n = num(src[k]);
    if (Number.isNaN(n) || n < min || n > max) { errores[k] = Number.isNaN(n) ? 'Ingresa un número' : msg; continue; }
    if (k === 'kcalManual' || k === 'proteinaGramos' || k === 'grasaGramos') {
      if (!Number.isInteger(n)) { errores[k] = 'Usa un número entero'; continue; }
    }
    valores[k] = n;
  }
  const r = src.recarga;
  if (r === undefined || r === null) valores.recarga = null;
  else if (!esObj(r)) errores.recarga = 'Día de recarga no válido';
  else {
    const rv = { activa: r.activa === true, dias: [], sobreMantenimientoPct: RECARGA_PCT_DEFECTO, proteinaGramos: null, grasaGramos: null };
    if (r.activa !== undefined && typeof r.activa !== 'boolean') errores.recarga = 'Día de recarga no válido';
    const dias = r.dias === undefined ? [] : r.dias;
    if (!Array.isArray(dias) || dias.length > 7 || !dias.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)) errores.recarga = 'Los días de recarga deben ser de 0 a 6';
    else rv.dias = [...new Set(dias)].sort((a, b) => a - b);
    if (!vacio(r.sobreMantenimientoPct)) {
      const n = num(r.sobreMantenimientoPct);
      if (Number.isNaN(n) || n < RANGO_RECARGA_PCT[0] || n > RANGO_RECARGA_PCT[1]) errores.recargaPct = RANGO_RECARGA_PCT[2];
      else rv.sobreMantenimientoPct = n;
    }
    for (const k of ['proteinaGramos', 'grasaGramos']) {
      if (vacio(r[k])) continue;
      const [min, max, msg] = RANGOS_METAS[k];
      const n = num(r[k]);
      if (Number.isNaN(n) || !Number.isInteger(n) || n < min || n > max) errores['recarga_' + k] = msg;
      else rv[k] = n;
    }
    if (rv.activa && !rv.dias.length && !errores.recarga) errores.recargaDias = 'Elige al menos un día de recarga';
    valores.recarga = rv;
  }
  return { errores, valores: Object.keys(errores).length ? null : valores };
}

// Valida los campos nuevos de un perfil guardado (solo los presentes). Para guardar y para importar respaldos.
export function perfilMetasValido(p) {
  if (!esObj(p)) return false;
  if (!CLAVES.some((k) => k in p) && !('recarga' in p)) return true;
  const { recarga, ...resto } = p;
  return !!validarMetas({ ...Object.fromEntries(CLAVES.map((k) => [k, resto[k]])), recarga }).valores;
}

export const tieneMetasNuevas = (p) => !!p && (CLAVES.some((k) => !vacio(p[k])) || !!(p.recarga && p.recarga.activa));

function entrada(p, kg) {
  const man = p.mantenimientoManual && Number(p.mantenimientoManual.kcal);
  return {
    sexo: p.sexo, kg: Number(kg || p.peso_ini), cm: Number(p.estatura_cm), edad: Number(p.edad), dias: Number(p.dias) || 0,
    objetivo: p.objetivo, pesoMeta: Number(p.peso_meta) || Number(kg || p.peso_ini),
    mantenimiento: man > 0 ? man : null,
  };
}
const optados = (p) => ({
  pesoObjetivo: p.pesoObjetivo, deficitPct: p.deficitPct, factor: p.factorActividad,
  proteinaGramos: p.proteinaGramos, grasaGramos: p.grasaGramos, kcalManual: p.kcalManual,
});
export const factorDePerfil = (p) => (!vacio(p && p.factorActividad) ? Number(p.factorActividad) : factorPorDias(p && p.dias));

// Metas del día normal calculadas desde el perfil (ignora las guardadas). Incluye mantenimiento y aviso.
export function metasCalculadas(p, kg) {
  const e = entrada(p, kg);
  const o = optados(p);
  const forzar = tieneMetasNuevas(p);
  return targets(forzar ? { ...e, ...o, factor: factorDePerfil(p), deficitPct: vacio(o.deficitPct) ? DEFICIT_DEFECTO : o.deficitPct } : e);
}

// Metas de recarga (o null si no está activa).
export function metasRecarga(p, normal) {
  const r = p && p.recarga;
  if (!r || !r.activa || !Array.isArray(r.dias) || !r.dias.length) return null;
  const calc = metasCalculadas(p);
  const n = normal || calc;
  const pct = vacio(r.sobreMantenimientoPct) ? RECARGA_PCT_DEFECTO : Number(r.sobreMantenimientoPct);
  const k = Math.round((calc.mantenimiento * (1 + pct / 100)) / 10) * 10;
  const pr = !vacio(r.proteinaGramos) ? Math.round(r.proteinaGramos) : Math.round((0.8 * n.p) / 5) * 5;
  const g = !vacio(r.grasaGramos) ? Math.round(r.grasaGramos) : Math.round((0.8 * n.g) / 5) * 5;
  return { k, p: pr, g, c: Math.max(0, Math.floor((k - 4 * pr - 9 * g) / 4)) };
}

const diaSemana = (iso) => new Date(`${iso}T12:00:00Z`).getUTCDay();
export const esDiaRecarga = (p, fecha) => !!(p && p.recarga && p.recarga.activa && Array.isArray(p.recarga.dias) && p.recarga.dias.includes(diaSemana(fecha)));

// Metas guardadas del día normal; si no hay, las calculadas.
function normalDe(p) {
  const m = p.metas;
  if (m && Number(m.k) > 0) return { k: Number(m.k), p: Number(m.p) || 0, c: Number(m.c) || 0, g: Number(m.g) || 0 };
  try { const t = metasCalculadas(p); return { k: t.k, p: t.p, c: t.c, g: t.g }; } catch { return { k: 0, p: 0, c: 0, g: 0 }; }
}

// Metas de una fecha ISO: recarga si cae en un día de recarga activo, normales en otro caso.
export function targetsParaFecha(perfil, fechaISO) {
  if (!perfil) return { k: 0, p: 0, c: 0, g: 0, recarga: false };
  const normal = normalDe(perfil);
  if (esDiaRecarga(perfil, fechaISO)) {
    const r = metasRecarga(perfil, normal);
    if (r) return { ...r, recarga: true };
  }
  return { ...normal, recarga: false };
}

// Resumen semanal con los días ya definidos: promedio diario de metas, déficit y ritmo estimado.
export function resumenSemanal(p, normal, recarga) {
  const calc = metasCalculadas(p);
  const nr = recarga && Array.isArray(p.recarga.dias) ? new Set(p.recarga.dias).size : 0;
  const prom = recarga ? Math.round((normal.k * (7 - nr) + recarga.k * nr) / 7) : normal.k;
  const deficit = Math.round(calc.mantenimiento - prom);
  return { promedio: prom, mantenimiento: calc.mantenimiento, deficitDiario: deficit, kgPorSemana: Math.round(((deficit * 7) / KCAL_POR_KG) * 100) / 100 };
}
