#!/usr/bin/env node
// Genera data/productos_cl.json (formato compacto v2, con columna `estado`) desde una lista de productos en JSON:
//   node scripts/build_productos.mjs ruta/merged.json [--check]
// Entrada: arreglo de { n, m, q, k, p, c, g, por, liq, f, u, nota?, estado? } (estado: "crudo" | "cocido" | "").
// A las filas sin estado se les asigna por reglas de palabras clave (ver docs/estado-productos.md).
// La tienda se normaliza a "Jumbo", "All Nutrition" u "Open Food Facts".
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

// Orden de las reglas = prioridad. Se aplican al nombre normalizado (sin tildes, minúsculas).
export const REGLAS_ESTADO = [
  // 1) Ya cocido / listo para servir / conservas / precocinados: los valores son del alimento tal como se come.
  ['cocido', /\b(cocid[oa]s?|listos?( para servir)?|drenado|asad[oa]|jamon|fiambre|mortadela|salchichas?|vienesas?|pate|atun|sardinas|jurel|machas|choritos|empanada|lasagna bolognesa|nuggets|prefritas|pre fritas|duquesas|fritas extra fina)\b/],
  ['cocido', /^pizza/],
  // 2) Ahumados y curados: se comen tal cual, no aplica crudo/cocido.
  ['', /\b(ahumad[oa]s?|salame)\b/],
  // 3) Productos secos o crudos que se cocinan antes de comer (valores del producto como viene en el paquete).
  ['crudo', /^(pasta (?!de )|fideos|spag+h?etti|spaguetti|espirales|tallarin|rigati|rigatoni|lasana (tradicional|precocida)|mariposas|ravioli|cous ?cous|arroz|lentejas|poroto|garbanzos|arvejas (verdes|secas)|harina|quinoa|semola|avena|almidon|proteina vegetal de soya)/],
  // 4) Carnes, pescados y huevos frescos o congelados sin cocer.
  ['crudo', /^(pechuga|filetillos|cubitos|carne molida|bistec|pulpa|lomo centro|tartaro|chuleta|hamburguesa|huevos|salmon (filete|congelado)|merluza|reineta|trucha|longaniza)/],
];

export function estadoPorReglas(nombre) {
  const n = norm(nombre);
  for (const [estado, re] of REGLAS_ESTADO) if (re.test(n)) return estado;
  return '';
}

export function tiendaNormal(f, url = '') {
  const t = norm(f);
  if (/openfoodfacts|open food facts/.test(t) || /openfoodfacts\.org/.test(url)) return 'Open Food Facts';
  if (/allnutrition|all nutrition/.test(t)) return 'All Nutrition';
  if (/jumbo/.test(t)) return 'Jumbo';
  return String(f || '').trim().slice(0, 30);
}

const PREFIJOS = [['~', 'https://www.jumbo.cl/'], ['@', 'https://world.openfoodfacts.org/'], ['^', 'https://allnutrition.cl/']];
const urlCorta = (u) => {
  if (!u) return null;
  for (const [pre, base] of PREFIJOS) if (u.startsWith(base)) return pre + u.slice(base.length);
  return u;
};

export function construir(lista) {
  const items = lista.map((x) => {
    const estado = x.estado === 'crudo' || x.estado === 'cocido' ? x.estado : estadoPorReglas(x.n);
    const fila = [x.n, x.m || '', x.q || '', x.k, x.p, x.c, x.g, x.por ?? null, x.liq ? 1 : 0, tiendaNormal(x.f, x.u), urlCorta(x.u), estado];
    if (x.nota) fila.push(x.nota);
    return fila;
  });
  return { v: 2, fecha: '2026-12', cols: ['nombre', 'marca', 'contenido', 'kcal', 'prot', 'carb', 'grasa', 'porcion', 'liquido', 'tienda', 'url', 'estado', 'nota'], items };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const origen = process.argv[2];
  if (!origen) { console.error('Uso: node scripts/build_productos.mjs ruta/merged.json'); process.exit(1); }
  const out = construir(JSON.parse(fs.readFileSync(origen, 'utf8')));
  const txt = '{"v":2,"fecha":' + JSON.stringify(out.fecha) + ',"cols":' + JSON.stringify(out.cols) + ',"items":[\n'
    + out.items.map((r) => JSON.stringify(r)).join(',\n') + '\n]}\n';
  fs.writeFileSync(path.join(ROOT, 'data/productos_cl.json'), txt);
  const cuenta = {};
  for (const r of out.items) cuenta[r[11] || '(vacío)'] = (cuenta[r[11] || '(vacío)'] || 0) + 1;
  console.log(`${out.items.length} productos`, cuenta, `${Buffer.byteLength(txt)} bytes`);
}
