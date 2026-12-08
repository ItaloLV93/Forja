#!/usr/bin/env node
// Genera data/cortes_cl.json (cortes genéricos de carnes, aves, pescados, mariscos y huevos) desde la lista de filas:
//   node scripts/build_cortes.mjs ruta/cortes.json [scripts/embutidos_usda.json ...]
// Entrada: arreglo de { n, k, p, c, g, estado ('crudo'|'cocido'), nota, grupo? } por 100 g (USDA SR Legacy vía tempo-food-db, CC-BY-4.0).
// Sin `grupo` se deduce del nombre (grupoDe). La entrada también puede ser el propio data/cortes_cl.json (formato compacto):
// se convierte de vuelta a filas, así que se pueden agregar grupos nuevos con un archivo extra sin la lista original.
// Los archivos extra (por ejemplo scripts/embutidos_usda.json) se agregan a la lista; una fila con el mismo nombre y estado reemplaza a la anterior.
// Salida compacta: { v, fecha, cols, items }, ordenada por grupo (vacuno, cerdo, cordero, ave, pescado, marisco, huevo, embutidos), corte y estado.
// No lleva precios: son alimentos genéricos, no productos de tienda.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

export const GRUPOS = ['vacuno', 'cerdo', 'cordero', 'ave', 'pescado', 'marisco', 'huevo', 'embutidos'];
const MARISCOS = /^(loco|machas|ostion|ostra|chorito|calamar|pulpo|caracol|jaiba|centolla|pancora|camaron|langosta)/;
const HUEVOS = /^(huevo|clara|yema)/;
const AVES = /^(pollo|pavo|pato)/;
const PESCADOS = /^(salmon|merluza|bacalao|reineta|congrio|corvina|lenguado|pejerrey|jurel|sierra|atun|trucha|robalo|albacora|tilapia|anchoveta|sardina|halibut|cojinova|huevas)/;

export function grupoDe(nombre) {
  const n = norm(nombre);
  if (HUEVOS.test(n)) return 'huevo';
  if (MARISCOS.test(n)) return 'marisco';
  if (AVES.test(n)) return 'ave';
  if (/^cerdo/.test(n)) return 'cerdo';
  if (/^cordero/.test(n)) return 'cordero';
  if (PESCADOS.test(n)) return 'pescado';
  return 'vacuno';
}

// "USDA bottom round; mediana de 6 muestra(s) USDA SR Legacy; cocido (asado/hervido/plancha)" -> "bottom round · 6 muestras"
export function limpiarNota(nota) {
  let t = String(nota || '').replace(/;\s*cocido \(asado\/hervido\/plancha\)\s*$/, '').replace(/^USDA\s+/, '');
  t = t.replace(/;\s*mediana de (\d+) muestra\(s\) USDA SR Legacy/, (_, n) => ` · ${n} ${Number(n) === 1 ? 'muestra' : 'muestras'}`);
  return t.trim();
}

// Filas de entrada (n, k, p, c, g, estado, nota, grupo) desde el formato compacto de data/cortes_cl.json.
export function desdeCompacto(json) {
  const ix = (n) => json.cols.indexOf(n);
  return json.items.map((r) => ({ n: r[ix('nombre')], grupo: r[ix('grupo')], k: r[ix('kcal')], p: r[ix('prot')], c: r[ix('carb')], g: r[ix('grasa')], estado: r[ix('estado')], nota: r[ix('nota')] }));
}

// Agrega filas extra a la lista; mismo nombre y estado reemplaza la fila anterior.
export function combinar(lista, extra) {
  const out = [...lista];
  for (const r of extra) {
    const i = out.findIndex((x) => x.n === r.n && x.estado === r.estado);
    if (i >= 0) out[i] = r; else out.push(r);
  }
  return out;
}

export function construir(lista) {
  const orden = new Map();
  lista.forEach((r, i) => { if (!orden.has(r.n)) orden.set(r.n, i); });
  const filas = lista.map((r) => ({ r, grupo: r.grupo || grupoDe(r.n) }));
  filas.sort((a, b) => GRUPOS.indexOf(a.grupo) - GRUPOS.indexOf(b.grupo) || orden.get(a.r.n) - orden.get(b.r.n) || (a.r.estado === 'crudo' ? 0 : 1) - (b.r.estado === 'crudo' ? 0 : 1));
  const items = filas.map(({ r, grupo }) => [r.n, grupo, r.k, r.p, r.c, r.g, r.estado, limpiarNota(r.nota)]);
  return {
    v: 1, fecha: '2026-12', fuente: 'USDA SR Legacy, vía tempo-food-db (CC-BY-4.0, TempoLife)',
    cols: ['nombre', 'grupo', 'kcal', 'prot', 'carb', 'grasa', 'estado', 'nota'], items,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const origen = process.argv[2];
  if (!origen) { console.error('Uso: node scripts/build_cortes.mjs ruta/cortes.json [extra.json ...]'); process.exit(1); }
  const leer = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
  const base = leer(origen);
  let lista = Array.isArray(base) ? base : desdeCompacto(base);
  for (const extra of process.argv.slice(3)) lista = combinar(lista, leer(extra));
  const out = construir(lista);
  const txt = '{"v":' + out.v + ',"fecha":' + JSON.stringify(out.fecha) + ',"fuente":' + JSON.stringify(out.fuente) + ',"cols":' + JSON.stringify(out.cols) + ',"items":[\n'
    + out.items.map((r) => JSON.stringify(r)).join(',\n') + '\n]}\n';
  fs.writeFileSync(path.join(ROOT, 'data/cortes_cl.json'), txt);
  const cuenta = {};
  for (const r of out.items) cuenta[r[1] + '/' + r[6]] = (cuenta[r[1] + '/' + r[6]] || 0) + 1;
  console.log(`${out.items.length} cortes`, cuenta, `${Buffer.byteLength(txt)} bytes`);
}
