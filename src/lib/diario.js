// Helpers puros del diario (vista Hoy y flujo de agregar). Sin DOM.
import { methodsFor } from './cooking.js';
import { addDays, todayCL } from './dates.js';

const horaFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Santiago', hour: '2-digit', hourCycle: 'h23' });

export const COMIDAS = [
  ['desayuno', 'Desayuno'], ['almuerzo', 'Almuerzo'], ['cena', 'Cena'], ['snack', 'Snack'],
];

// Comida por defecto según la hora en Santiago.
export function comidaPorHora(now = new Date()) {
  const h = Number(horaFmt.format(now)) % 24;
  if (h < 11) return 'desayuno';
  if (h < 16) return 'almuerzo';
  if (h < 21) return 'cena';
  return 'snack';
}

// Día mostrado en Hoy: null significa "hoy" y se resuelve con el reloj en cada render.
export function diaActivo(guardado, now = new Date()) {
  const hoy = todayCL(now);
  return guardado && guardado < hoy ? guardado : hoy;
}

// Lo que se guarda en estado: solo un día pasado; hoy (o futuro) queda como null.
export function diaGuardado(iso, now = new Date()) {
  return iso && iso < todayCL(now) ? iso : null;
}

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

export function tituloDia(iso, hoy) {
  if (iso === hoy) return 'Hoy';
  if (iso === addDays(hoy, -1)) return 'Ayer';
  const [y, m, d] = iso.split('-');
  const wd = new Date(Date.UTC(+y, +m - 1, +d)).getUTCDay();
  return `${DIAS[wd]} ${d}-${m}-${y}`;
}

export function sumarMacros(entries) {
  const t = { k: 0, p: 0, c: 0, g: 0 };
  for (const e of entries || []) {
    const m = e && e.macros;
    if (!m) continue;
    for (const k of Object.keys(t)) t[k] += Number(m[k]) || 0;
  }
  return t;
}

const MIN_FRAC = 0.12;

// Altura relativa de un disco según % de la meta. sobre = más de 105 %.
export function escalaDisco(valor, meta) {
  const v = Number(valor) || 0;
  const m = Number(meta) || 0;
  if (m <= 0) return { pct: 0, frac: MIN_FRAC, sobre: false };
  const ratio = v / m;
  return { pct: Math.round(ratio * 100), frac: Math.max(MIN_FRAC, Math.min(1, ratio)), sobre: ratio > 1.05 };
}

export const MAX_GRAMOS = 5000;

// Número válido (0, 5000] o null. Acepta coma decimal.
export function parseGramos(raw) {
  if (raw == null) return null;
  const s = String(raw).trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return n > 0 && n <= MAX_GRAMOS ? n : null;
}

export function usadosDe(entries) {
  const m = new Map();
  for (const e of entries || []) if (e && e.food_id) m.set(e.food_id, (m.get(e.food_id) || 0) + 1);
  return m;
}

const clave = (e) => `${e.fecha || ''}|${e.created_at || ''}`;

export function ultimoMetodo(entries, foodId) {
  let best = null;
  for (const e of entries || []) {
    if (!e || e.food_id !== foodId || !e.metodo) continue;
    if (!best || clave(e) >= clave(best)) best = e;
  }
  return best ? best.metodo : null;
}

const COCIDOS_POR_DEFECTO = new Set(['ave', 'vacuno', 'cerdo', 'pescado', 'marisco', 'cereal', 'legumbre', 'tuberculo']);

export function metodoInicial(food, recientes) {
  const validos = methodsFor(food.categoria, food);
  if (validos.length === 1) return 'crudo'; // incluye alimentos listos
  const ult = ultimoMetodo(recientes, food.id);
  if (ult && validos.includes(ult)) return ult;
  // Cereal sin rendimiento propio ni variante cocida medida (harinas, maicena…): se pesa tal cual.
  if (food.categoria === 'cereal' && !(Number(food.rend) > 0) && !(food.variantes || []).some((v) => v && v.metodo !== 'crudo')) return 'crudo';
  if (COCIDOS_POR_DEFECTO.has(food.categoria) && validos.length > 1) return validos[1];
  return 'crudo';
}

// Cómo se pesó por defecto: preferencia guardada del alimento, si no "ya preparado".
export function pesadoInicial(food, prefs) {
  const v = prefs && food ? prefs[food.id] : null;
  return v === 'crudo' || v === 'preparado' ? v : 'preparado';
}

// Una porción declara si su peso es crudo/seco o cocido; al tocarla se fija "¿Cómo lo pesaste?".
export function pesadoDePorcion(porcion) {
  const e = porcion && porcion.estado;
  if (e === 'crudo') return 'crudo';
  if (e === 'cocido') return 'preparado';
  return null;
}

const CON_ACEITE = new Set(['plancha', 'salteado', 'frito', 'apanado_frito', 'horno', 'parrilla']);
export const conAceite = (metodo) => CON_ACEITE.has(metodo);

const CORTO = {
  hervido: 'hervido', vapor: 'al vapor', plancha: 'plancha', horno: 'horno', parrilla: 'parrilla',
  frito: 'frito', apanado_frito: 'apanado y frito', salteado: 'salteado', guisado: 'guisado', microondas: 'microondas',
};

export function chipMetodo(e) {
  if (!e || !e.metodo || e.metodo === 'crudo') return '';
  const m = CORTO[e.metodo] || e.metodo;
  return `${m} · ${e.pesado_como === 'crudo' ? (e.seco === true ? 'pesado en crudo (seco)' : 'pesado crudo') : 'pesado cocido'}`;
}

// base = resultado de per100For (origen, fuente).
export function etiquetaOrigen(food, base) {
  let s;
  if (base && base.origen === 'estimado') s = 'estimado · rendimiento de cocción';
  else {
    const fuente = (base && base.fuente) || (food && food.fuente);
    s = fuente ? `medido · ${fuente}` : 'medido';
  }
  if (food && food.verificado === false) s += ' · sin verificar';
  return s;
}

export const ML_VASO = 250;
export function metaVasos(aguaL) {
  const l = Number(aguaL);
  if (aguaL == null || !Number.isFinite(l) || l <= 0) return 8;
  return Math.ceil((l * 1000) / ML_VASO - 1e-9);
}

// ---- edición de entradas del diario ----
// Estado inicial de la hoja de edición a partir de la entrada guardada.
export function estadoEdicion(e) {
  const metodo = e && e.metodo ? e.metodo : 'crudo';
  const aceite = e && (e.aceite === 'cdta' || e.aceite === 'cda') ? e.aceite : 'nada';
  return { metodo, pesado: metodo !== 'crudo' && e && e.pesado_como === 'crudo' ? 'crudo' : 'preparado', aceite: conAceite(metodo) ? aceite : 'nada' };
}

// Sin el alimento en el catálogo (p. ej. se borró un alimento propio) se escalan los macros guardados.
export function escalarMacros(macros, g0, g1) {
  const a = Number(g0);
  const b = Number(g1);
  const f = a > 0 && b > 0 ? b / a : 0;
  const m = macros || {};
  const r = (x) => Math.round((Number(x) || 0) * f * 100) / 100;
  return { k: r(m.k), p: r(m.p), c: r(m.c), g: r(m.g) };
}

// Fecha válida para mover una entrada: ISO real, no futura.
export function fechaMovible(iso, hoy) {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso && iso <= hoy;
}
