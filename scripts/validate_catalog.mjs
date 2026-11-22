#!/usr/bin/env node
// Valida, fusiona y convierte el catálogo semilla en SQL idempotente.
//   node scripts/validate_catalog.mjs --merge > supabase/seed.sql
//   node scripts/validate_catalog.mjs data/catalog/seed.json > supabase/seed.sql
// SQL a stdout; problemas y conteo a stderr. Exit 1 si hay errores.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { YIELDS } from '../src/lib/yields.js';
import { METHODS } from '../src/lib/cooking.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PARTS_DIR = path.join(ROOT, 'data/catalog/parts');
const SEED = path.join(ROOT, 'data/catalog/seed.json');

const METHOD_IDS = new Set(METHODS.map((m) => m.id));
const SECCIONES = new Set(['feria', 'carniceria', 'pescaderia', 'almacen', 'lacteos', 'panaderia', 'congelados', 'bebidas', 'suplementos', 'comida_preparada']);
const MEAT = new Set(['ave', 'vacuno', 'cerdo', 'pescado']);
const MACROS = ['k', 'p', 'c', 'g'];

export const normalize = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');

export function foodId(nombre) {
  const h = createHash('sha1').update('forja:' + normalize(nombre)).digest();
  h[6] = (h[6] & 0x0f) | 0x50;
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.subarray(0, 16).toString('hex');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}`;
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const hasMacros = (per) => per && typeof per === 'object' && MACROS.every((m) => isNum(per[m]));
const hasNegative = (per) => MACROS.some((m) => per[m] < 0);
// Carbohidratos USDA incluyen fibra: kcal esperadas = rango [sin energía de fibra, con 4 kcal/g de fibra].
const kcalDiff = (per) => {
  const fib = isNum(per.fib) ? per.fib : 0;
  const base = 4 * per.p + 9 * per.g;
  const low = base + 4 * Math.max(0, per.c - fib); // fibra aporta 0 kcal
  const high = base + 4 * per.c; // fibra aporta 4 kcal (varía 0-4 kcal/g)
  if (per.k < low) return low - per.k;
  if (per.k > high) return per.k - high;
  return 0;
};
const KCAL_ABS_OK = 8; // alimentos muy bajos en kcal: Atwater específico de USDA
const blank = (v) => v == null || String(v).trim() === '';

// Devuelve { errors, warnings, foods } ; foods = items válidos con verificado resuelto.
export function validate(items) {
  const errors = [];
  const warnings = [];
  const seen = new Map();
  const foods = [];
  if (!Array.isArray(items)) return { errors: ['El catálogo debe ser un arreglo JSON'], warnings, foods };

  items.forEach((it, i) => {
    const label = blank(it?.nombre) ? `#${i}` : it.nombre;
    const err = (m) => errors.push(`${label}: ${m}`);
    let warned = false;
    const warn = (m) => { warned = true; warnings.push(`${label}: ${m}`); };
    let ok = true;
    const bad = (m) => { ok = false; err(m); };

    if (blank(it?.nombre)) bad('falta nombre');
    if (blank(it?.categoria)) bad('falta categoria');
    else if (!Object.hasOwn(YIELDS, it.categoria)) bad(`categoria desconocida "${it.categoria}"`);
    if (!hasMacros(it?.per100)) bad('per100 debe tener k, p, c, g numéricos');
    else if (hasNegative(it.per100)) bad('per100 tiene valores negativos');
    if (blank(it?.fuente)) bad('falta fuente');

    if (!blank(it?.nombre)) {
      const key = normalize(it.nombre);
      if (seen.has(key)) bad(`nombre duplicado (también en #${seen.get(key)})`);
      else seen.set(key, i);
    }
    if (!ok) return;

    const { k, p } = it.per100;
    const checkKcal = (per, where) => {
      if (!(per.k > 0)) return;
      const diff = kcalDiff(per);
      if (diff <= KCAL_ABS_OK) return;
      const dev = diff / per.k;
      const pct = (dev * 100).toFixed(0);
      if (dev > 0.30) {
        if (it.categoria === 'bebida') warn(`${where}kcal no cuadra con macros (${pct}%, bebida: alcohol tolerado)`);
        else bad(`${where}kcal no cuadra con macros (${pct}% de diferencia, máx 30%)`);
      } else if (dev > 0.15) warn(`${where}kcal difiere ${pct}% de 4p+4c_disp+9g`);
    };
    checkKcal(it.per100, '');

    if (blank(it.fuente_url) && !String(it.fuente).startsWith('Calculado desde receta')) warn('falta fuente_url');

    let seccion = it.seccion_compra ?? null;
    if (seccion != null && !SECCIONES.has(seccion)) {
      warn(`seccion_compra inválida "${seccion}", se usa null`);
      seccion = null;
    }

    if (it.listo != null && typeof it.listo !== 'boolean') bad('listo debe ser true o false');
    const cocina = Object.keys(YIELDS[it.categoria] || {}).length > 0;
    const porciones = Array.isArray(it.porciones) ? it.porciones : [];
    for (const po of porciones) {
      const est = po && po.estado;
      if (est != null && est !== 'crudo' && est !== 'cocido') bad(`porción "${po?.nombre}": estado inválido "${est}" (crudo|cocido)`);
      // Aviso informativo (no marca sin verificar): sin estado no se sabe si el peso es crudo o cocido.
      else if (cocina && est == null) warnings.push(`${label}: porción "${po?.nombre}" sin estado (crudo|cocido)`);
    }

    const variantes = Array.isArray(it.variantes) ? it.variantes : [];
    for (const v of variantes) {
      const tag = `variante ${v?.metodo ?? '?'}`;
      if (!METHOD_IDS.has(v?.metodo)) { bad(`${tag}: metodo desconocido "${v?.metodo}"`); continue; }
      if (v.origen !== 'medido' && v.origen !== 'estimado') { bad(`${tag}: origen inválido "${v.origen}" (medido|estimado)`); continue; }
      if (!hasMacros(v.per100)) { bad(`${tag}: per100 sin k, p, c, g numéricos`); continue; }
      if (hasNegative(v.per100)) { bad(`${tag}: per100 con valores negativos`); continue; }
      checkKcal(v.per100, `${tag}: `);
      if (MEAT.has(it.categoria) && v.metodo !== 'crudo' && v.per100.p <= p) {
        warn(`${tag}: p cocido (${v.per100.p}) <= p crudo (${p})`);
      }
      if ((it.categoria === 'cereal' || it.categoria === 'legumbre') && v.metodo === 'hervido' && v.per100.k >= k) {
        warn(`${tag}: k (${v.per100.k}) >= k seco (${k})`);
      }
    }
    if (!ok) return;

    const nul = (v) => (blank(v) ? null : v);
    foods.push({ ...it, marca: nul(it.marca), barcode: nul(it.barcode), fuente_url: nul(it.fuente_url), seccion_compra: seccion, variantes, listo: it.listo === true, verificado: warned ? false : it.verificado === true });
  });
  return { errors, warnings, foods };
}

const q = (s) => (s == null ? 'null' : `'${String(s).replace(/'/g, "''")}'`);
const jsonb = (v) => `'${JSON.stringify(v ?? null).replace(/'/g, "''")}'::jsonb`;
const textArr = (a) => {
  const arr = Array.isArray(a) ? a : [];
  const lit = `{${arr.map((s) => `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`).join(',')}}`;
  return `${q(lit)}::text[]`;
};
const numOrNull = (v) => (isNum(v) ? String(v) : 'null');

const COLS = ['id', 'nombre', 'sinonimos', 'marca', 'barcode', 'categoria', 'per100', 'variantes', 'rend', 'porciones', 'listo', 'seccion_compra', 'fuente', 'fuente_url', 'visibilidad', 'creado_por', 'verificado'];

export function toSql(foods) {
  const out = ['begin;'];
  for (const f of foods) {
    const vals = [
      q(foodId(f.nombre)), q(f.nombre), textArr(f.sinonimos), q(f.marca), q(f.barcode), q(f.categoria),
      jsonb(f.per100), jsonb(f.variantes ?? []), numOrNull(f.rend), jsonb(f.porciones ?? []), f.listo === true ? 'true' : 'false',
      q(f.seccion_compra), q(f.fuente), q(f.fuente_url), "'global'", 'null', f.verificado ? 'true' : 'false',
    ];
    const sets = COLS.slice(1).map((c) => `${c} = excluded.${c}`).join(', ');
    out.push(`insert into public.foods (${COLS.join(', ')}) values (${vals.join(', ')})\non conflict (id) do update set ${sets};`);
  }
  out.push('commit;');
  return out.join('\n') + '\n';
}

export function mergeParts() {
  const files = fs.readdirSync(PARTS_DIR).filter((f) => f.endsWith('.json')).sort();
  const all = files.flatMap((f) => {
    let data;
    try { data = JSON.parse(fs.readFileSync(path.join(PARTS_DIR, f), 'utf8')); } catch (e) { throw new Error(`${f}: ${e.message}`); }
    if (!Array.isArray(data)) throw new Error(`${f}: debe ser un arreglo JSON`);
    return data;
  });
  all.sort((a, b) => String(a.categoria).localeCompare(String(b.categoria), 'es') || String(a.nombre).localeCompare(String(b.nombre), 'es'));
  fs.writeFileSync(SEED, JSON.stringify(all, null, 1) + '\n');
  process.stderr.write(`Fusionados ${files.length} archivos -> ${path.relative(ROOT, SEED)} (${all.length} items)\n`);
  return all;
}

function main() {
  const args = process.argv.slice(2);
  let items;
  try {
    items = args.includes('--merge')
      ? mergeParts()
      : JSON.parse(fs.readFileSync(args.find((a) => !a.startsWith('--')) ?? SEED, 'utf8'));
  } catch (e) {
    process.stderr.write(`No se pudo leer el catálogo: ${e.message}\n`);
    process.exit(1);
  }
  const { errors, warnings, foods } = validate(items);
  for (const w of warnings) process.stderr.write(`WARN  ${w}\n`);
  for (const e of errors) process.stderr.write(`ERROR ${e}\n`);
  process.stderr.write(`${foods.length} foods válidos de ${items.length} (objetivo etapa 1: >=240); ${warnings.length} warnings, ${errors.length} errores\n`);
  if (errors.length) process.exit(1);
  process.stdout.write(toSql(foods));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
