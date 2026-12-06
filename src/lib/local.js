// Modo personal: misma superficie que src/lib/api.js, pero todo se guarda en este dispositivo
// (sin cuenta ni servidor). Sirve para usar Forja solo, hasta que se configure Supabase.
import { recetaValida } from './receta.js';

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

const CLAVES = ['profile', 'diary', 'water', 'seq', 'foods', 'favs', 'weights', 'measures'];
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_FILAS = 200000;
const MAX_PROGRESO = 20000; // pesos y medidas: máximo de registros (uno por día)
export const CAMPOS_MEDIDA = ['cintura', 'cadera', 'pecho', 'brazo', 'muslo', 'cuello'];
const EDITABLES_DIARIO = ['fecha', 'comida', 'gramos', 'macros', 'origen', 'metodo', 'pesado_como', 'aceite'];
const EDITABLES_ALIMENTO = ['nombre', 'sinonimos', 'categoria', 'marca', 'barcode', 'codigo', 'per100', 'variantes', 'rend', 'listo', 'porciones', 'seccion_compra', 'receta'];
const esObjeto = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
// Código de barras opcional: texto de 1 a 14 dígitos.
export const codigoValido = (c) => typeof c === 'string' && /^\d{1,14}$/.test(c);
const numOk = (n) => typeof n === 'number' && Number.isFinite(n);

// Copia por JSON descartando claves que podrían alterar prototipos.
const limpio = (x) => JSON.parse(JSON.stringify(x), (k, v) => (k === '__proto__' || k === 'constructor' || k === 'prototype' ? undefined : v));

function validarAlimento(f) {
  const nombre = String(f.nombre == null ? '' : f.nombre).trim();
  if (!nombre) throw new Error('Ingresa el nombre del alimento.');
  if (nombre.length > 80) throw new Error('El nombre puede tener hasta 80 caracteres.');
  if (f.receta != null && !recetaValida(f.receta)) throw new Error('La receta no es válida.');
  if (f.codigo != null && !codigoValido(f.codigo)) throw new Error('El código de barras no es válido.');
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

function defaultStorage() {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
}

async function defaultLoadSeed() {
  const r = await fetch(new URL('../../data/catalog/seed.json', import.meta.url));
  if (!r.ok) throw new Error('No se pudo cargar el catálogo');
  return r.json();
}

export function createLocalApi({ storage = defaultStorage(), loadSeed = defaultLoadSeed, now = () => new Date() } = {}) {
  const mem = { profile: null, diary: [], water: {}, seq: 0, foods: [], favs: [], weights: [], measures: [] };
  const read = () => {
    try {
      const raw = storage && storage.getItem(KEY);
      return raw ? { ...mem, ...JSON.parse(raw) } : { ...mem };
    } catch { return { ...mem }; }
  };
  const write = (d) => {
    Object.assign(mem, d);
    try { if (storage) storage.setItem(KEY, JSON.stringify(d)); } catch { /* cuota o modo privado: queda en memoria */ }
  };
  let catalog = null;
  const getCatalog = async () => (catalog ||= withIds(await loadSeed()));
  const session = { user: USER };
  const propios = () => read().foods || [];
  const todos = async () => [...(await getCatalog()), ...propios()];
  const idPropio = (id) => typeof id === 'string' && id.startsWith('c-');

  return {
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
        if (profile !== null && !esObjeto(profile)) throw malo();
        if (!Array.isArray(diary) || !Array.isArray(foods) || !Array.isArray(favs) || !esObjeto(water)) throw malo();
        if (diary.length > MAX_FILAS || foods.length > MAX_FILAS || favs.length > MAX_FILAS) throw grande();
        if (!numOk(seq)) throw malo();
        if (!diary.every((e) => esObjeto(e) && typeof e.id === 'string' && typeof e.fecha === 'string' && typeof e.created_at === 'string')) throw malo();
        if (!foods.every((f) => esObjeto(f) && idPropio(f.id) && typeof f.nombre === 'string' && esObjeto(f.per100) && (f.receta == null || recetaValida(f.receta)) && (f.codigo == null || codigoValido(f.codigo)))) throw malo();
        if (!favs.every((x) => typeof x === 'string') || !Object.values(water).every(numOk)) throw malo();
        const weights = seriePorFecha(pesosIn, validarPeso, malo);
        const measures = seriePorFecha(medidasIn, validarMedida, malo);
        write({ profile, diary, water, seq, foods, favs, weights, measures });
        return { diario: diary.length, alimentos: foods.length, pesos: weights.length, medidas: measures.length };
      },
    },
  };
}
