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

const CLAVES = ['profile', 'diary', 'water', 'seq', 'foods', 'favs'];
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_FILAS = 200000;
const EDITABLES_DIARIO = ['fecha', 'comida', 'gramos', 'macros', 'origen', 'metodo', 'pesado_como', 'aceite'];
const EDITABLES_ALIMENTO = ['nombre', 'sinonimos', 'categoria', 'marca', 'barcode', 'per100', 'variantes', 'rend', 'listo', 'porciones', 'seccion_compra', 'receta'];
const esObjeto = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const numOk = (n) => typeof n === 'number' && Number.isFinite(n);

// Copia por JSON descartando claves que podrían alterar prototipos.
const limpio = (x) => JSON.parse(JSON.stringify(x), (k, v) => (k === '__proto__' || k === 'constructor' || k === 'prototype' ? undefined : v));

function validarAlimento(f) {
  const nombre = String(f.nombre == null ? '' : f.nombre).trim();
  if (!nombre) throw new Error('Ingresa el nombre del alimento.');
  if (nombre.length > 80) throw new Error('El nombre puede tener hasta 80 caracteres.');
  if (f.receta != null && !recetaValida(f.receta)) throw new Error('La receta no es válida.');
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

function defaultStorage() {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
}

async function defaultLoadSeed() {
  const r = await fetch(new URL('../../data/catalog/seed.json', import.meta.url));
  if (!r.ok) throw new Error('No se pudo cargar el catálogo');
  return r.json();
}

export function createLocalApi({ storage = defaultStorage(), loadSeed = defaultLoadSeed, now = () => new Date() } = {}) {
  const mem = { profile: null, diary: [], water: {}, seq: 0, foods: [], favs: [] };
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
        if (profile !== null && !esObjeto(profile)) throw malo();
        if (!Array.isArray(diary) || !Array.isArray(foods) || !Array.isArray(favs) || !esObjeto(water)) throw malo();
        if (diary.length > MAX_FILAS || foods.length > MAX_FILAS || favs.length > MAX_FILAS) throw grande();
        if (!numOk(seq)) throw malo();
        if (!diary.every((e) => esObjeto(e) && typeof e.id === 'string' && typeof e.fecha === 'string' && typeof e.created_at === 'string')) throw malo();
        if (!foods.every((f) => esObjeto(f) && idPropio(f.id) && typeof f.nombre === 'string' && esObjeto(f.per100) && (f.receta == null || recetaValida(f.receta)))) throw malo();
        if (!favs.every((x) => typeof x === 'string') || !Object.values(water).every(numOk)) throw malo();
        write({ profile, diary, water, seq, foods, favs });
        return { diario: diary.length, alimentos: foods.length };
      },
    },
  };
}
