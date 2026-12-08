// Modo personal: misma superficie que src/lib/api.js, pero todo se guarda en este dispositivo
// (sin cuenta ni servidor). Sirve para usar Forja solo, hasta que se configure Supabase.
import { perfilMetasValido } from './metas.js';
import { recetaValida } from './receta.js';
import { IDS_COMIDA_PLAN, entradasDePlan, IDS_GRUPO as IDS_GRUPO_PLAN, MAX_FRECUENCIA, prefsVacias } from './plan.js';
import { IDS_GRUPO, IDS_EQUIPO } from './entreno.js';
import { MAX_SUPLEMENTOS, MAX_DIAS_SUPL } from './suplementos.js';

const KEY = 'forja:local:v1';
const USER = { id: 'local', email: null };

export const slug = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

// Asigna ids estables (derivados del nombre) al catálogo, que no los trae.
export function withIds(rows) {
  const seen = new Map();
  return (rows || []).map((r) => {
    const base = slug(r.nombre) || 'alimento';
    const n = (seen.get(base) || 0) + 1;
    seen.set(base, n);
    return { visibilidad: 'global', barcode: null, ...r, id: n === 1 ? base : `${base}-${n}` };
  });
}

const copy = (x) => (x == null ? x : structuredClone(x));

const CLAVES = ['profile', 'diary', 'water', 'seq', 'foods', 'favs', 'weights', 'measures', 'plan', 'compras', 'ejercicios', 'rutinas', 'sesiones', 'suplementos', 'supl_reg', 'planPrefs'];
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_FILAS = 200000;
const MAX_PROGRESO = 20000; // pesos y medidas: máximo de registros (uno por día)
export const MAX_DIAS_PLAN = 800; // días con plan guardados
export const MAX_ITEMS_COMIDA = 30;
export const MAX_GRAMOS_PLAN = 5000;
const MAX_MARCAS = 20000; // lista de compras: marcas y precios
const MAX_PRECIO_KG = 1000000;
export const MAX_PREFS_GRUPO = 300; // alimentos elegidos por grupo
export const MAX_EXCLUIDOS = 500;
export const MAX_EJERCICIOS = 500; // ejercicios propios
export const MAX_RUTINAS = 200;
export const MAX_SESIONES = 20000;
export const MAX_EJ_RUTINA = 40;
export const MAX_SERIES_SESION = 300;
const COMIDAS_DIARIO = ['desayuno', 'almuerzo', 'cena', 'snack'];
const PROHIBIDAS = new Set(['__proto__', 'constructor', 'prototype']);
export const CAMPOS_MEDIDA = ['cintura', 'cadera', 'pecho', 'brazo', 'muslo', 'cuello'];
const EDITABLES_DIARIO = ['fecha', 'comida', 'gramos', 'macros', 'origen', 'metodo', 'pesado_como', 'aceite', 'unidad', 'estado', 'seco'];
const EDITABLES_ALIMENTO = ['nombre', 'sinonimos', 'categoria', 'marca', 'barcode', 'codigo', 'origen', 'envase_g', 'contenido', 'liquido', 'tienda', 'url', 'per100', 'variantes', 'rend', 'listo', 'estado', 'porciones', 'seccion_compra', 'receta', 'nota', 'grupo'];
const esObjeto = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
// Código de barras opcional: texto de 1 a 14 dígitos.
export const codigoValido = (c) => typeof c === 'string' && /^\d{1,14}$/.test(c);
const numOk = (n) => typeof n === 'number' && Number.isFinite(n);

// Copia por JSON descartando claves que podrían alterar prototipos.
const limpio = (x) => JSON.parse(JSON.stringify(x), (k, v) => (k === '__proto__' || k === 'constructor' || k === 'prototype' ? undefined : v));

// Entrada de diario importada: deja tipos seguros para dibujarla (texto corto, números finitos, macros en objeto).
function saneaEntrada(e) {
  if ('nombre' in e) e.nombre = String(e.nombre == null ? '' : e.nombre).slice(0, 200);
  if ('gramos' in e && !numOk(e.gramos)) e.gramos = 0;
  if ('comida' in e && !COMIDAS_DIARIO.includes(e.comida)) e.comida = 'snack';
  for (const k of ['metodo', 'pesado_como', 'origen', 'aceite', 'unidad']) if (k in e && e[k] != null && typeof e[k] !== 'string') delete e[k];
  if ('unidad' in e && e.unidad !== 'ml') delete e.unidad;
  if ('estado' in e && e.estado !== 'crudo' && e.estado !== 'cocido') delete e.estado; // respaldos antiguos no lo traen
  if ('seco' in e && e.seco !== true) delete e.seco;
  if ('macros' in e) {
    const m = esObjeto(e.macros) ? e.macros : {};
    e.macros = {};
    for (const k of ['k', 'p', 'c', 'g']) e.macros[k] = numOk(m[k]) ? m[k] : 0;
  }
}

function validarAlimento(f) {
  const nombre = String(f.nombre == null ? '' : f.nombre).trim();
  if (!nombre) throw new Error('Ingresa el nombre del alimento.');
  if (nombre.length > 80) throw new Error('El nombre puede tener hasta 80 caracteres.');
  if (f.receta != null && !recetaValida(f.receta)) throw new Error('La receta no es válida.');
  if (f.codigo != null && !codigoValido(f.codigo)) throw new Error('El código de barras no es válido.');
  if (f.marca != null && (typeof f.marca !== 'string' || f.marca.length > 40)) throw new Error('La marca puede tener hasta 40 caracteres.');
  if (f.origen != null && (typeof f.origen !== 'string' || f.origen.length > 20)) throw new Error('El origen no es válido.');
  if (f.envase_g != null && (!numOk(f.envase_g) || f.envase_g < 1 || f.envase_g > 20000)) throw new Error('El tamaño del envase debe estar entre 1 y 20000 g.');
  if (f.contenido != null && (typeof f.contenido !== 'string' || f.contenido.length > 24)) throw new Error('El contenido puede tener hasta 24 caracteres.');
  if (f.liquido != null && typeof f.liquido !== 'boolean') throw new Error('El dato de líquido no es válido.');
  if (f.estado != null && f.estado !== 'crudo' && f.estado !== 'cocido' && f.estado !== '') throw new Error('El estado debe ser crudo, cocido o vacío.');
  if (f.tienda != null && (typeof f.tienda !== 'string' || f.tienda.length > 30)) throw new Error('La tienda no es válida.');
  if (f.nota != null && (typeof f.nota !== 'string' || f.nota.length > 200)) throw new Error('La nota puede tener hasta 200 caracteres.');
  if (f.grupo != null && (typeof f.grupo !== 'string' || f.grupo.length > 12)) throw new Error('El grupo no es válido.');
  if (f.url != null && (typeof f.url !== 'string' || f.url.length > 200 || !/^https:\/\//.test(f.url))) throw new Error('El enlace no es válido.');
  const p = f.per100;
  if (!esObjeto(p)) throw new Error('Faltan los valores por 100 g.');
  const per100 = {};
  for (const [k, t] of [['k', 'las kcal'], ['p', 'la proteína'], ['c', 'los carbohidratos'], ['g', 'la grasa']]) {
    if (!numOk(p[k])) throw new Error(`Ingresa un número para ${t} por 100 g.`);
    if (p[k] < 0 || p[k] > 900) throw new Error(`${t[0].toUpperCase()}${t.slice(1)} por 100 g debe estar entre 0 y 900.`);
    per100[k] = p[k];
  }
  for (const k of Object.keys(p)) if (!(k in per100) && numOk(p[k]) && p[k] >= 0 && p[k] <= 100000 && /^[a-z]{1,8}$/.test(k)) per100[k] = p[k];
  return { nombre, per100 };
}

export function fechaValida(f) {
  if (typeof f !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(f)) return false;
  const [y, m, d] = f.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return y >= 1900 && dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

// Peso: fecha aaaa-mm-dd, kg entre 30 y 400, nota opcional (hasta 200 caracteres).
export function validarPeso(w) {
  if (!esObjeto(w)) throw new Error('Peso no válido.');
  if (!fechaValida(w.fecha)) throw new Error('La fecha no es válida.');
  if (!numOk(w.kg) || w.kg < 30 || w.kg > 400) throw new Error('El peso debe estar entre 30 y 400 kg.');
  const row = { fecha: w.fecha, kg: Math.round(w.kg * 100) / 100 };
  if (w.nota != null && w.nota !== '') {
    if (typeof w.nota !== 'string') throw new Error('La nota no es válida.');
    const nota = w.nota.trim();
    if (nota.length > 200) throw new Error('La nota puede tener hasta 200 caracteres.');
    if (nota) row.nota = nota;
  }
  return row;
}

// Medidas: fecha y hasta seis medidas en cm (10 a 300), todas opcionales pero con al menos una.
export function validarMedida(m) {
  if (!esObjeto(m)) throw new Error('Medida no válida.');
  if (!fechaValida(m.fecha)) throw new Error('La fecha no es válida.');
  const row = { fecha: m.fecha };
  for (const k of CAMPOS_MEDIDA) {
    const v = m[k];
    if (v === undefined || v === null || v === '') continue;
    if (!numOk(v) || v < 10 || v > 300) throw new Error('Las medidas deben estar entre 10 y 300 cm.');
    row[k] = Math.round(v * 10) / 10;
  }
  if (Object.keys(row).length < 2) throw new Error('Ingresa al menos una medida.');
  return row;
}

// Ítem del plan: { food_id, nombre, gramos (0-5000), estado crudo|cocido, metodo?, aceite? }.
export function validarItemPlan(it) {
  if (!esObjeto(it)) throw new Error('Ítem del plan no válido.');
  if (typeof it.food_id !== 'string' || !it.food_id || it.food_id.length > 80) throw new Error('Falta el alimento.');
  const nombre = typeof it.nombre === 'string' ? it.nombre.trim() : '';
  if (!nombre || nombre.length > 80) throw new Error('El nombre del alimento no es válido.');
  if (!numOk(it.gramos) || it.gramos <= 0 || it.gramos > MAX_GRAMOS_PLAN) throw new Error(`Los gramos deben estar entre 1 y ${MAX_GRAMOS_PLAN}.`);
  const estado = it.estado === undefined ? 'crudo' : it.estado;
  if (estado !== 'crudo' && estado !== 'cocido') throw new Error('El estado debe ser crudo o cocido.');
  const row = { food_id: it.food_id, nombre, gramos: Math.round(it.gramos * 10) / 10, estado };
  if (it.metodo != null && it.metodo !== '') {
    if (typeof it.metodo !== 'string' || !/^[a-z_]{1,20}$/.test(it.metodo)) throw new Error('El método no es válido.');
    if (it.metodo !== 'crudo') row.metodo = it.metodo;
  }
  if (it.aceite != null && it.aceite !== 'nada') {
    if (it.aceite !== 'cdta' && it.aceite !== 'cda') throw new Error('El aceite no es válido.');
    row.aceite = it.aceite;
  }
  return row;
}
function validarComida(comida) {
  if (!IDS_COMIDA_PLAN.includes(comida)) throw new Error('La comida no es válida.');
}
function validarItems(items) {
  if (!Array.isArray(items)) throw new Error('Los ítems del plan no son válidos.');
  if (items.length > MAX_ITEMS_COMIDA) throw new Error(`Una comida puede tener hasta ${MAX_ITEMS_COMIDA} ítems.`);
  return items.map(validarItemPlan);
}
// Plan completo { fecha: { comida: [item] } }; las comidas vacías se descartan.
function validarPlan(plan, malo) {
  if (!esObjeto(plan)) throw malo();
  const out = {};
  const fechas = Object.keys(plan);
  if (fechas.length > MAX_DIAS_PLAN) throw new Error('El respaldo es demasiado grande.');
  for (const f of fechas) {
    if (!fechaValida(f) || !esObjeto(plan[f])) throw malo();
    const dia = {};
    for (const c of Object.keys(plan[f])) {
      if (!IDS_COMIDA_PLAN.includes(c)) throw malo();
      try { const items = validarItems(plan[f][c]); if (items.length) dia[c] = items; } catch { throw malo(); }
    }
    if (Object.keys(dia).length) out[f] = dia;
  }
  return out;
}
// Lista de compras: { checks: { clave: true }, precios: { food_id: CLP por kg } }.
function validarCompras(c, malo) {
  if (!esObjeto(c)) throw malo();
  const checks = {};
  const precios = {};
  const ch = c.checks === undefined ? {} : c.checks;
  const pr = c.precios === undefined ? {} : c.precios;
  if (!esObjeto(ch) || !esObjeto(pr)) throw malo();
  if (Object.keys(ch).length > MAX_MARCAS || Object.keys(pr).length > MAX_MARCAS) throw new Error('El respaldo es demasiado grande.');
  for (const [k, v] of Object.entries(ch)) {
    if (!claveValida(k) || typeof v !== 'boolean') throw malo();
    if (v) checks[k] = true;
  }
  for (const [k, v] of Object.entries(pr)) {
    if (!claveValida(k) || !numOk(v) || v < 0 || v > MAX_PRECIO_KG) throw malo();
    if (v > 0) precios[k] = Math.round(v);
  }
  return { checks, precios };
}
const claveValida = (k) => typeof k === 'string' && k.length > 0 && k.length <= 160 && !PROHIBIDAS.has(k);

const entero = (n, a, b) => Number.isInteger(n) && n >= a && n <= b;
const idSeguro = (id) => typeof id === 'string' && id.length > 0 && id.length <= 80 && /^[a-z0-9-]+$/.test(id);

// Preferencias de generación del plan: { seleccion: { grupo: [food_id] }, frecuencia: { grupo: 0-14 }, excluidos: [food_id], porComida?: { comida: [food_id] } }.
export function validarPrefs(p, malo = () => new Error('Las preferencias del plan no son válidas.')) {
  if (!esObjeto(p)) throw malo();
  const ids = (l, max) => {
    if (!Array.isArray(l) || l.length > max || !l.every((x) => typeof x === 'string' && x.length <= 160 && claveValida(x))) throw malo();
    return [...new Set(l)];
  };
  const excluidos = ids(p.excluidos === undefined ? [] : p.excluidos, MAX_EXCLUIDOS);
  const fuera = new Set(excluidos);
  const sel = p.seleccion === undefined ? {} : p.seleccion;
  const fr = p.frecuencia === undefined ? {} : p.frecuencia;
  if (!esObjeto(sel) || !esObjeto(fr)) throw malo();
  const seleccion = {};
  for (const [g, l] of Object.entries(sel)) {
    if (!IDS_GRUPO_PLAN.includes(g)) throw malo();
    const lista = ids(l, MAX_PREFS_GRUPO).filter((id) => !fuera.has(id));
    if (lista.length) seleccion[g] = lista;
  }
  const frecuencia = {};
  for (const [g, v] of Object.entries(fr)) {
    if (!IDS_GRUPO_PLAN.includes(g) || !entero(v, 0, MAX_FRECUENCIA)) throw malo();
    frecuencia[g] = v;
  }
  const out = { seleccion, frecuencia, excluidos };
  // Alimentos elegidos por comida (opcional: los respaldos anteriores no lo traen y quedan sin él).
  const pcIn = p.porComida === undefined ? {} : p.porComida;
  if (!esObjeto(pcIn)) throw malo();
  const porComida = {};
  for (const [c, l] of Object.entries(pcIn)) {
    if (!IDS_COMIDA_PLAN.includes(c)) throw malo();
    const lista = ids(l, MAX_PREFS_GRUPO).filter((id) => !fuera.has(id));
    if (lista.length) porComida[c] = lista;
  }
  if (Object.keys(porComida).length) out.porComida = porComida;
  return out;
}

// Ejercicio propio: { id: 'x-...', nombre (1-60), grupo, equipo }.
export function validarEjercicio(e) {
  if (!esObjeto(e)) throw new Error('Ejercicio no válido.');
  const nombre = typeof e.nombre === 'string' ? e.nombre.trim() : '';
  if (!nombre) throw new Error('Ingresa el nombre del ejercicio.');
  if (nombre.length > 60) throw new Error('El nombre puede tener hasta 60 caracteres.');
  if (!IDS_GRUPO.includes(e.grupo)) throw new Error('El grupo muscular no es válido.');
  if (!IDS_EQUIPO.includes(e.equipo)) throw new Error('El equipo no es válido.');
  return { nombre, grupo: e.grupo, equipo: e.equipo };
}

// Rutina: { nombre (1-60), ejercicios: [{ ejercicio_id, series 1-20, repMin, repMax (1-100), descansoSeg 0-900 }] }.
export function validarRutina(r) {
  if (!esObjeto(r)) throw new Error('Rutina no válida.');
  const nombre = typeof r.nombre === 'string' ? r.nombre.trim() : '';
  if (!nombre) throw new Error('Ingresa el nombre de la rutina.');
  if (nombre.length > 60) throw new Error('El nombre puede tener hasta 60 caracteres.');
  if (!Array.isArray(r.ejercicios)) throw new Error('Los ejercicios de la rutina no son válidos.');
  if (r.ejercicios.length > MAX_EJ_RUTINA) throw new Error(`Una rutina puede tener hasta ${MAX_EJ_RUTINA} ejercicios.`);
  const ejercicios = r.ejercicios.map((x) => {
    if (!esObjeto(x) || !idSeguro(x.ejercicio_id)) throw new Error('Falta el ejercicio.');
    if (!entero(x.series, 1, 20)) throw new Error('Las series deben ser un entero entre 1 y 20.');
    if (!entero(x.repMin, 1, 100) || !entero(x.repMax, 1, 100) || x.repMax < x.repMin) throw new Error('Las repeticiones deben estar entre 1 y 100, y el máximo no puede ser menor al mínimo.');
    if (!entero(x.descansoSeg, 0, 900)) throw new Error('El descanso debe estar entre 0 y 900 segundos.');
    return { ejercicio_id: x.ejercicio_id, series: x.series, repMin: x.repMin, repMax: x.repMax, descansoSeg: x.descansoSeg };
  });
  return { nombre, ejercicios };
}

// Sesión: { fecha, rutina_id?, series: [{ ejercicio_id, kg 0-1000, reps 1-1000, rpe? 1-10, hecha_ts }], notas? (500), duracionSeg? }.
export function validarSesion(s) {
  if (!esObjeto(s)) throw new Error('Sesión no válida.');
  if (!fechaValida(s.fecha)) throw new Error('La fecha no es válida.');
  if (!Array.isArray(s.series)) throw new Error('Las series no son válidas.');
  if (s.series.length > MAX_SERIES_SESION) throw new Error(`Una sesión puede tener hasta ${MAX_SERIES_SESION} series.`);
  const series = s.series.map((x) => {
    if (!esObjeto(x) || !idSeguro(x.ejercicio_id)) throw new Error('Falta el ejercicio de una serie.');
    if (!numOk(x.kg) || x.kg < 0 || x.kg > 1000) throw new Error('Los kg deben estar entre 0 y 1000.');
    if (!entero(x.reps, 1, 1000)) throw new Error('Las repeticiones deben ser un entero entre 1 y 1000.');
    const row = { ejercicio_id: x.ejercicio_id, kg: Math.round(x.kg * 100) / 100, reps: x.reps };
    if (x.rpe != null) {
      if (!numOk(x.rpe) || x.rpe < 1 || x.rpe > 10) throw new Error('El RPE debe estar entre 1 y 10.');
      row.rpe = x.rpe;
    }
    if (!Number.isSafeInteger(x.hecha_ts) || x.hecha_ts < 0) throw new Error('La hora de la serie no es válida.');
    row.hecha_ts = x.hecha_ts;
    return row;
  });
  const row = { fecha: s.fecha, series };
  if (s.rutina_id != null && s.rutina_id !== '') {
    if (!idSeguro(s.rutina_id)) throw new Error('La rutina no es válida.');
    row.rutina_id = s.rutina_id;
  }
  if (s.notas != null && s.notas !== '') {
    if (typeof s.notas !== 'string' || s.notas.trim().length > 500) throw new Error('Las notas pueden tener hasta 500 caracteres.');
    if (s.notas.trim()) row.notas = s.notas.trim();
  }
  if (s.duracionSeg != null) {
    if (!entero(s.duracionSeg, 0, 86400)) throw new Error('La duración no es válida.');
    row.duracionSeg = s.duracionSeg;
  }
  return row;
}

// Suplemento: { id: 'u-...', nombre (1-40), dosis texto libre (0-40), veces?: 2-6 (veces al día; sin él, 1) }.
export function validarSuplemento(x) {
  if (!esObjeto(x)) throw new Error('Suplemento no válido.');
  const nombre = typeof x.nombre === 'string' ? x.nombre.trim() : '';
  if (!nombre) throw new Error('Ingresa el nombre del suplemento.');
  if (nombre.length > 40) throw new Error('El nombre puede tener hasta 40 caracteres.');
  const dosis = x.dosis == null ? '' : x.dosis;
  if (typeof dosis !== 'string' || dosis.trim().length > 40) throw new Error('La dosis puede tener hasta 40 caracteres.');
  const row = { nombre, dosis: dosis.trim() };
  // Veces al día (opcional, 1 a 6): multiplica la dosis al calcular lo que se necesita en la semana.
  if (x.veces !== undefined && x.veces !== null && x.veces !== '') {
    if (!Number.isInteger(x.veces) || x.veces < 1 || x.veces > 6) throw new Error('Las veces al día deben ser entre 1 y 6.');
    if (x.veces > 1) row.veces = x.veces;
  }
  return row;
}
// Registro { fecha: [ids] }; solo conserva ids de suplementos definidos.
function validarSuplReg(reg, ids, malo) {
  if (reg === undefined) return {};
  if (!esObjeto(reg)) throw malo();
  const fechas = Object.keys(reg);
  if (fechas.length > MAX_DIAS_SUPL) throw new Error('El respaldo es demasiado grande.');
  const out = {};
  for (const f of fechas) {
    const l = reg[f];
    if (!fechaValida(f) || !Array.isArray(l) || l.length > MAX_SUPLEMENTOS || !l.every((i) => typeof i === 'string')) throw malo();
    const ok = [...new Set(l)].filter((i) => ids.has(i));
    if (ok.length) out[f] = ok;
  }
  return out;
}

// Lista con ids de un prefijo dado, sin repetidos, validada con `validar`; lanza `malo` si algo no cuadra.
function validarLista(lista, prefijo, max, validar, malo) {
  if (lista === undefined) return [];
  if (!Array.isArray(lista)) throw malo();
  if (lista.length > max) throw new Error('El respaldo es demasiado grande.');
  const vistos = new Set();
  return lista.map((x) => {
    if (!esObjeto(x) || typeof x.id !== 'string' || !x.id.startsWith(prefijo) || !idSeguro(x.id) || vistos.has(x.id)) throw malo();
    vistos.add(x.id);
    try { return { id: x.id, ...validar(x) }; } catch { throw malo(); }
  });
}

const porFecha = (a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0);
const enRango = (desde, hasta) => (r) => (!desde || r.fecha >= desde) && (!hasta || r.fecha <= hasta);

// Una fila por fecha: el último gana. Valida cada fila con `validar`.
function seriePorFecha(filas, validar, vacio) {
  if (!Array.isArray(filas)) throw vacio();
  if (filas.length > MAX_PROGRESO) throw new Error('El respaldo es demasiado grande.');
  const m = new Map();
  for (const f of filas) {
    try { const r = validar(f); m.set(r.fecha, r); } catch { throw vacio(); }
  }
  return [...m.values()].sort(porFecha);
}

export const MSG_CUOTA = 'No hay espacio para guardar en este dispositivo. Exporta un respaldo (Perfil > Respaldo) y libera espacio.';
export const esCuota = (e) => !!e && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014);

function defaultStorage() {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
}

async function defaultLoadSeed() {
  const r = await fetch(new URL('../../data/catalog/seed.json', import.meta.url));
  if (!r.ok) throw new Error('No se pudo cargar el catálogo');
  return r.json();
}

export function createLocalApi({ storage = defaultStorage(), loadSeed = defaultLoadSeed, now = () => new Date() } = {}) {
  const mem = { profile: null, diary: [], water: {}, seq: 0, foods: [], favs: [], weights: [], measures: [], plan: {}, compras: { checks: {}, precios: {} }, ejercicios: [], rutinas: [], sesiones: [], suplementos: [], supl_reg: {}, planPrefs: prefsVacias() };
  const read = () => {
    try {
      const raw = storage && storage.getItem(KEY);
      return raw ? { ...mem, ...JSON.parse(raw) } : { ...mem };
    } catch { return { ...mem }; }
  };
  const write = (d) => {
    try { if (storage) storage.setItem(KEY, JSON.stringify(d)); } catch (e) {
      // Cuota llena: no se guarda y se avisa. Otros fallos (modo privado): queda en memoria.
      if (esCuota(e)) throw Object.assign(new Error(MSG_CUOTA), { code: 'quota' });
    }
    Object.assign(mem, d);
  };
  let catalog = null;
  const getCatalog = async () => (catalog ||= withIds(await loadSeed()));
  const session = { user: USER };
  const propios = () => read().foods || [];
  const todos = async () => [...(await getCatalog()), ...propios()];
  const idPropio = (id) => typeof id === 'string' && id.startsWith('c-');

  const api = {
    local: true,
    auth: {
      google: async () => {},
      sendCode: async () => {},
      verifyCode: async () => copy(session),
      session: async () => copy(session),
      onChange: () => () => {},
      signOut: async () => {},
    },
    profile: {
      get: async () => copy(read().profile),
      save: async (p) => {
        if (!perfilMetasValido(p)) throw new Error('Las metas del perfil no son válidas.');
        const d = read();
        d.profile = { ...(d.profile || {}), ...p, id: USER.id };
        write(d);
        return copy(d.profile);
      },
    },
    foods: {
      catalog: async () => copy(await todos()),
      byId: async (id) => copy((await todos()).find((f) => f.id === id) || null),
      createCustom: async (food) => {
        if (!esObjeto(food)) throw new Error('Alimento no válido.');
        const { nombre, per100 } = validarAlimento(food);
        const d = read();
        const usados = new Set([...(await getCatalog()).map((f) => f.id), ...(d.foods || []).map((f) => f.id)]);
        const base = `c-${slug(nombre) || 'alimento'}`;
        let id = base;
        for (let n = 2; usados.has(id); n++) id = `${base}-${n}`;
        const row = {
          sinonimos: [], categoria: null, variantes: [], rend: null, porciones: [], listo: false, seccion_compra: 'almacen', marca: null, barcode: null, receta: null,
          ...Object.fromEntries(EDITABLES_ALIMENTO.filter((k) => food[k] !== undefined).map((k) => [k, food[k]])),
          id, nombre, per100, visibilidad: 'privado', fuente: 'Propio', fuente_url: null, verificado: false,
        };
        d.foods = [...(d.foods || []), copy(row)];
        write(d);
        return copy(row);
      },
      updateCustom: async (id, patch) => {
        if (!idPropio(id)) throw new Error('Solo se pueden editar alimentos propios.');
        const d = read();
        const i = (d.foods || []).findIndex((f) => f.id === id);
        if (i < 0) throw new Error('No encontramos ese alimento.');
        if (!esObjeto(patch)) throw new Error('Cambios no válidos.');
        const next = { ...d.foods[i] };
        for (const k of EDITABLES_ALIMENTO) if (patch[k] !== undefined) next[k] = patch[k];
        const v = validarAlimento(next);
        next.nombre = v.nombre;
        next.per100 = v.per100;
        d.foods = d.foods.map((f, j) => (j === i ? copy(next) : f));
        write(d);
        return copy(next);
      },
      removeCustom: async (id) => {
        if (!idPropio(id)) throw new Error('Solo se pueden borrar alimentos propios.');
        const d = read();
        d.foods = (d.foods || []).filter((f) => f.id !== id);
        d.favs = (d.favs || []).filter((x) => x !== id);
        write(d);
      },
      favoritos: async () => copy(read().favs || []),
      toggleFavorito: async (id) => {
        const d = read();
        const favs = d.favs || [];
        const quedo = !favs.includes(id);
        d.favs = quedo ? [...favs, id] : favs.filter((x) => x !== id);
        write(d);
        return quedo;
      },
    },
    diary: {
      list: async (fecha) => copy(read().diary.filter((e) => e.fecha === fecha).sort((a, b) => a.created_at.localeCompare(b.created_at))),
      add: async (entry) => {
        const d = read();
        d.seq = (d.seq || 0) + 1;
        const row = { id: `l${now().getTime().toString(36)}${d.seq}`, user_id: USER.id, created_at: now().toISOString(), ...entry };
        d.diary = [...d.diary, row];
        write(d);
        return copy(row);
      },
      update: async (id, patch) => {
        const d = read();
        const i = d.diary.findIndex((e) => e.id === id);
        if (i < 0) throw new Error('No encontramos esa entrada del diario.');
        const next = { ...d.diary[i] };
        for (const k of EDITABLES_DIARIO) if (patch && patch[k] !== undefined) next[k] = copy(patch[k]);
        d.diary = d.diary.map((e, j) => (j === i ? next : e));
        write(d);
        return copy(next);
      },
      remove: async (id) => { const d = read(); d.diary = d.diary.filter((e) => e.id !== id); write(d); },
      range: async (desde, hasta) => copy(read().diary
        .filter((e) => e.fecha >= desde && e.fecha <= hasta)
        .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.created_at.localeCompare(b.created_at))),
    },
    water: {
      get: async (fecha) => read().water[fecha] || 0,
      set: async (fecha, vasos) => { const d = read(); d.water = { ...d.water, [fecha]: vasos }; write(d); return vasos; },
    },
    weights: {
      list: async (desde, hasta) => copy((read().weights || []).filter(enRango(desde, hasta)).sort(porFecha)),
      upsert: async (w) => {
        const row = validarPeso(w);
        const d = read();
        const otros = (d.weights || []).filter((x) => x.fecha !== row.fecha);
        if (otros.length >= MAX_PROGRESO) throw new Error('Hay demasiados pesos guardados.');
        d.weights = [...otros, row].sort(porFecha);
        write(d);
        return copy(row);
      },
      remove: async (fecha) => { const d = read(); d.weights = (d.weights || []).filter((x) => x.fecha !== fecha); write(d); },
    },
    measures: {
      list: async (desde, hasta) => copy((read().measures || []).filter(enRango(desde, hasta)).sort(porFecha)),
      upsert: async (m) => {
        const row = validarMedida(m);
        const d = read();
        const otros = (d.measures || []).filter((x) => x.fecha !== row.fecha);
        if (otros.length >= MAX_PROGRESO) throw new Error('Hay demasiadas medidas guardadas.');
        d.measures = [...otros, row].sort(porFecha);
        write(d);
        return copy(row);
      },
      remove: async (fecha) => { const d = read(); d.measures = (d.measures || []).filter((x) => x.fecha !== fecha); write(d); },
    },
    plan: {
      getPrefs: async () => copy(read().planPrefs || prefsVacias()),
      setPrefs: async (prefs) => {
        const limpias = validarPrefs(prefs);
        const d = read();
        d.planPrefs = limpias;
        write(d);
        return copy(limpias);
      },
      get: async (desde, hasta) => {
        const out = {};
        for (const [f, dia] of Object.entries(read().plan || {})) if (enRango(desde, hasta)({ fecha: f })) out[f] = dia;
        return copy(out);
      },
      set: async (fecha, comida, items) => {
        if (!fechaValida(fecha)) throw new Error('La fecha no es válida.');
        validarComida(comida);
        const nuevos = validarItems(items);
        const d = read();
        const plan = { ...(d.plan || {}) };
        const dia = { ...(plan[fecha] || {}) };
        if (nuevos.length) dia[comida] = nuevos; else delete dia[comida];
        if (Object.keys(dia).length) {
          if (!plan[fecha] && Object.keys(plan).length >= MAX_DIAS_PLAN) throw new Error('Hay demasiados días en el plan.');
          plan[fecha] = dia;
        } else delete plan[fecha];
        d.plan = plan;
        write(d);
        return copy(nuevos);
      },
      clear: async (fecha, comida) => {
        if (!fechaValida(fecha)) throw new Error('La fecha no es válida.');
        if (comida !== undefined && comida !== null) validarComida(comida);
        const d = read();
        const plan = { ...(d.plan || {}) };
        if (comida == null) delete plan[fecha];
        else if (plan[fecha]) {
          const dia = { ...plan[fecha] };
          delete dia[comida];
          if (Object.keys(dia).length) plan[fecha] = dia; else delete plan[fecha];
        }
        d.plan = plan;
        write(d);
      },
      copiarDia: async (origen, destino) => {
        if (!fechaValida(origen) || !fechaValida(destino)) throw new Error('La fecha no es válida.');
        const d = read();
        const plan = { ...(d.plan || {}) };
        const src = plan[origen];
        if (!src || !Object.keys(src).length) throw new Error('El día de origen no tiene comidas para copiar.');
        if (origen === destino) return copy(src);
        if (!plan[destino] && Object.keys(plan).length >= MAX_DIAS_PLAN) throw new Error('Hay demasiados días en el plan.');
        plan[destino] = copy(src);
        d.plan = plan;
        write(d);
        return copy(plan[destino]);
      },
      // Agrega al diario las entradas del plan (misma forma que diary.add); devuelve cuántas y cuántas se omitieron.
      aplicarAlDiario: async (fecha, comida) => {
        if (!fechaValida(fecha)) throw new Error('La fecha no es válida.');
        if (comida !== undefined && comida !== null) validarComida(comida);
        const dia = (read().plan || {})[fecha] || {};
        const { entradas, omitidas } = entradasDePlan({ fecha, comida: comida || null, dia, catalogo: await todos() });
        const filas = [];
        for (const e of entradas) filas.push(await api.diary.add(e));
        return { agregadas: filas.length, omitidas };
      },
    },
    shopping: {
      getChecks: async () => copy((read().compras || {}).checks || {}),
      setCheck: async (clave, marcado) => {
        if (!claveValida(clave)) throw new Error('La marca no es válida.');
        const d = read();
        const c = d.compras || {};
        const checks = { ...(c.checks || {}) };
        if (marcado) {
          if (!checks[clave] && Object.keys(checks).length >= MAX_MARCAS) throw new Error('Hay demasiadas marcas guardadas.');
          checks[clave] = true;
        } else delete checks[clave];
        d.compras = { ...c, checks };
        write(d);
        return !!marcado;
      },
      getPrecios: async () => copy((read().compras || {}).precios || {}),
      setPrecio: async (foodId, clpPorKg) => {
        if (!claveValida(foodId)) throw new Error('El alimento no es válido.');
        if (clpPorKg !== null && clpPorKg !== undefined && (!numOk(clpPorKg) || clpPorKg < 0 || clpPorKg > MAX_PRECIO_KG)) throw new Error(`El precio debe estar entre 0 y ${MAX_PRECIO_KG} por kg.`);
        const d = read();
        const c = d.compras || {};
        const precios = { ...(c.precios || {}) };
        if (clpPorKg > 0) {
          if (!precios[foodId] && Object.keys(precios).length >= MAX_MARCAS) throw new Error('Hay demasiados precios guardados.');
          precios[foodId] = Math.round(clpPorKg);
        } else delete precios[foodId];
        d.compras = { ...c, precios };
        write(d);
        return precios[foodId] || 0;
      },
    },
    training: {
      ejercicios: async () => copy(read().ejercicios || []),
      guardarEjercicio: async (e) => {
        const v = validarEjercicio(e);
        const d = read();
        const lista = d.ejercicios || [];
        const i = esObjeto(e) && typeof e.id === 'string' ? lista.findIndex((x) => x.id === e.id) : -1;
        let row;
        if (i >= 0) { row = { id: e.id, ...v }; d.ejercicios = lista.map((x, j) => (j === i ? row : x)); } else {
          if (lista.length >= MAX_EJERCICIOS) throw new Error('Hay demasiados ejercicios propios.');
          const usados = new Set(lista.map((x) => x.id));
          const base = `x-${slug(v.nombre) || 'ejercicio'}`;
          let id = base;
          for (let n = 2; usados.has(id); n++) id = `${base}-${n}`;
          row = { id, ...v };
          d.ejercicios = [...lista, row];
        }
        write(d);
        return copy(row);
      },
      borrarEjercicio: async (id) => {
        if (typeof id !== 'string' || !id.startsWith('x-')) throw new Error('Solo se pueden borrar ejercicios propios.');
        const d = read();
        d.ejercicios = (d.ejercicios || []).filter((x) => x.id !== id);
        d.rutinas = (d.rutinas || []).map((r) => ({ ...r, ejercicios: r.ejercicios.filter((x) => x.ejercicio_id !== id) }));
        write(d);
      },
      rutinas: async () => copy(read().rutinas || []),
      guardarRutina: async (r) => {
        const v = validarRutina(r);
        const d = read();
        const lista = d.rutinas || [];
        const i = esObjeto(r) && typeof r.id === 'string' ? lista.findIndex((x) => x.id === r.id) : -1;
        let row;
        if (i >= 0) { row = { id: r.id, ...v }; d.rutinas = lista.map((x, j) => (j === i ? row : x)); } else {
          if (lista.length >= MAX_RUTINAS) throw new Error('Hay demasiadas rutinas.');
          d.seq = (d.seq || 0) + 1;
          row = { id: `r-${now().getTime().toString(36)}${d.seq}`, ...v };
          d.rutinas = [...lista, row];
        }
        write(d);
        return copy(row);
      },
      borrarRutina: async (id) => { const d = read(); d.rutinas = (d.rutinas || []).filter((x) => x.id !== id); write(d); },
      sesiones: async (desde, hasta) => copy((read().sesiones || []).filter(enRango(desde, hasta)).sort((a, b) => porFecha(a, b) || (a.id < b.id ? -1 : 1))),
      guardarSesion: async (s) => {
        const v = validarSesion(s);
        const d = read();
        const lista = d.sesiones || [];
        const i = esObjeto(s) && typeof s.id === 'string' ? lista.findIndex((x) => x.id === s.id) : -1;
        let row;
        if (i >= 0) { row = { id: s.id, ...v }; d.sesiones = lista.map((x, j) => (j === i ? row : x)); } else {
          if (lista.length >= MAX_SESIONES) throw new Error('Hay demasiadas sesiones guardadas.');
          d.seq = (d.seq || 0) + 1;
          row = { id: `s-${now().getTime().toString(36)}${d.seq}`, ...v };
          d.sesiones = [...lista, row];
        }
        write(d);
        return copy(row);
      },
      borrarSesion: async (id) => { const d = read(); d.sesiones = (d.sesiones || []).filter((x) => x.id !== id); write(d); },
      // Última serie registrada del ejercicio (la de mayor fecha y hora), con la fecha de su sesión.
      ultimaSerie: async (ejercicioId) => {
        let mejor = null;
        for (const ses of read().sesiones || []) {
          for (const x of ses.series) {
            if (x.ejercicio_id !== ejercicioId) continue;
            if (!mejor || ses.fecha > mejor.fecha || (ses.fecha === mejor.fecha && x.hecha_ts >= mejor.hecha_ts)) mejor = { ...x, fecha: ses.fecha };
          }
        }
        return copy(mejor);
      },
    },
    supplements: {
      list: async () => copy(read().suplementos || []),
      save: async (x) => {
        const v = validarSuplemento(x);
        const d = read();
        const lista = d.suplementos || [];
        const i = esObjeto(x) && typeof x.id === 'string' ? lista.findIndex((y) => y.id === x.id) : -1;
        let row;
        if (i >= 0) { row = { id: x.id, ...v }; d.suplementos = lista.map((y, j) => (j === i ? row : y)); } else {
          if (lista.length >= MAX_SUPLEMENTOS) throw new Error(`Puedes tener hasta ${MAX_SUPLEMENTOS} suplementos.`);
          d.seq = (d.seq || 0) + 1;
          row = { id: `u-${now().getTime().toString(36)}${d.seq}`, ...v };
          d.suplementos = [...lista, row];
        }
        write(d);
        return copy(row);
      },
      remove: async (id) => {
        const d = read();
        d.suplementos = (d.suplementos || []).filter((x) => x.id !== id);
        const reg = {};
        for (const [f, l] of Object.entries(d.supl_reg || {})) { const r = l.filter((i) => i !== id); if (r.length) reg[f] = r; }
        d.supl_reg = reg;
        write(d);
      },
      // { fecha: [ids tomados] } entre dos fechas (inclusive).
      registro: async (desde, hasta) => {
        const out = {};
        for (const [f, l] of Object.entries(read().supl_reg || {})) if (enRango(desde, hasta)({ fecha: f })) out[f] = l;
        return copy(out);
      },
      marcar: async (fecha, id, tomado) => {
        if (!fechaValida(fecha)) throw new Error('La fecha no es válida.');
        const d = read();
        if (!(d.suplementos || []).some((x) => x.id === id)) throw new Error('No encontramos ese suplemento.');
        const reg = { ...(d.supl_reg || {}) };
        const dia = new Set(reg[fecha] || []);
        if (tomado) dia.add(id); else dia.delete(id);
        if (dia.size) {
          if (!reg[fecha] && Object.keys(reg).length >= MAX_DIAS_SUPL) throw new Error('Hay demasiados días de suplementos guardados.');
          reg[fecha] = [...dia];
        } else delete reg[fecha];
        d.supl_reg = reg;
        write(d);
        return !!tomado;
      },
    },
    backup: {
      exportJson: async () => {
        const d = read();
        return { app: 'forja', v: 1, at: now().toISOString(), data: copy(Object.fromEntries(CLAVES.map((k) => [k, d[k]]))) };
      },
      importJson: async (obj) => {
        const malo = () => new Error('Este archivo no es un respaldo de Forja.');
        const grande = () => new Error('El respaldo es demasiado grande.');
        if (!esObjeto(obj) || obj.app !== 'forja' || obj.v !== 1 || !esObjeto(obj.data)) throw malo();
        let data;
        try {
          if (JSON.stringify(obj.data).length > MAX_BYTES) throw grande();
          data = limpio(obj.data);
        } catch (e) {
          throw e.message === grande().message ? e : malo();
        }
        const { profile = null, diary = [], water = {}, seq = 0, foods = [], favs = [] } = data;
        const { weights: pesosIn = [], measures: medidasIn = [] } = data;
        if (profile !== null && (!esObjeto(profile) || !perfilMetasValido(profile))) throw malo();
        if (!Array.isArray(diary) || !Array.isArray(foods) || !Array.isArray(favs) || !esObjeto(water)) throw malo();
        if (diary.length > MAX_FILAS || foods.length > MAX_FILAS || favs.length > MAX_FILAS) throw grande();
        if (!numOk(seq)) throw malo();
        if (!diary.every((e) => esObjeto(e) && typeof e.id === 'string' && typeof e.created_at === 'string' && fechaValida(e.fecha))) throw malo();
        for (const e of diary) saneaEntrada(e);
        if (!foods.every((f) => esObjeto(f) && idPropio(f.id) && typeof f.nombre === 'string' && esObjeto(f.per100) && (f.receta == null || recetaValida(f.receta)) && (f.codigo == null || codigoValido(f.codigo)))) throw malo();
        for (const f of foods) if ('estado' in f && f.estado !== 'crudo' && f.estado !== 'cocido' && f.estado !== '') delete f.estado; // se deduce al mostrar
        if (!favs.every((x) => typeof x === 'string') || !Object.values(water).every(numOk)) throw malo();
        const weights = seriePorFecha(pesosIn, validarPeso, malo);
        const measures = seriePorFecha(medidasIn, validarMedida, malo);
        const plan = validarPlan(data.plan === undefined ? {} : data.plan, malo);
        const compras = validarCompras(data.compras === undefined ? {} : data.compras, malo);
        const ejercicios = validarLista(data.ejercicios, 'x-', MAX_EJERCICIOS, validarEjercicio, malo);
        const rutinas = validarLista(data.rutinas, 'r-', MAX_RUTINAS, validarRutina, malo);
        const sesiones = validarLista(data.sesiones, 's-', MAX_SESIONES, validarSesion, malo).sort(porFecha);
        const suplementos = validarLista(data.suplementos, 'u-', MAX_SUPLEMENTOS, validarSuplemento, malo);
        const supl_reg = validarSuplReg(data.supl_reg, new Set(suplementos.map((x) => x.id)), malo);
        const planPrefs = validarPrefs(data.planPrefs === undefined ? prefsVacias() : data.planPrefs, malo);
        write({ profile, diary, water, seq, foods, favs, weights, measures, plan, compras, ejercicios, rutinas, sesiones, suplementos, supl_reg, planPrefs });
        return { diario: diary.length, alimentos: foods.length, pesos: weights.length, medidas: measures.length };
      },
    },
  };
  return api;
}
