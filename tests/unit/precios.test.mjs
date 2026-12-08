import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { withIds } from '../../src/lib/local.js';
import {
  validarPrecios, expandirPrecios, clavePrecio, precioDe, REGLAS_PRECIO, resumenPrecios, textoAvisoPrecios, cargarPrecios, olvidarPrecios, precios,
} from '../../src/lib/precios.js';

const ruta = new URL('../../data/precios_cl.json', import.meta.url);
const json = JSON.parse(fs.readFileSync(ruta, 'utf8'));
const mapa = expandirPrecios(json);
const seed = withIds(JSON.parse(fs.readFileSync(new URL('../../data/catalog/seed.json', import.meta.url), 'utf8')));

test('data/precios_cl.json: formato válido, sin filas descartadas, 80 o más líneas', () => {
  const { filas, errores } = validarPrecios(json);
  assert.deepEqual(errores, []);
  assert.equal(filas.length, json.length);
  assert.ok(filas.length >= 5);
  if (!filas.some((f) => f.ejemplo)) assert.ok(filas.length >= 80, `${filas.length} filas`);
  assert.equal(new Set(filas.map((f) => f.k)).size, filas.length, 'claves únicas');
  for (const f of filas) { assert.ok(['kg', 'l', 'un'].includes(f.u)); assert.ok(f.clp > 0 && Number.isInteger(f.clp)); assert.match(f.fecha, /^\d{4}-\d{2}-\d{2}$/); }
  assert.ok(fs.statSync(ruta).size < 60 * 1024);
});

test('validarPrecios descarta filas inválidas y lo explica', () => {
  const ok = { k: 'a', n: 'A', clp: 100, u: 'kg', q: '', f: 'Jumbo', url: 'https://x.cl', fecha: '2026-12-08' };
  const mal = [{ ...ok, k: 'A b' }, { ...ok, k: 'b', clp: 0 }, { ...ok, k: 'c', u: 'lb' }, { ...ok, k: 'd', fecha: '08-12-2026' }, { ...ok, k: 'e', g: -1 }, { ...ok, k: 'f', url: 'javascript:1' }, null, [], { ...ok, k: 'a' }, { ...ok, k: 'h', n: '' }, { ...ok, k: 'i', f: '' }];
  const r = validarPrecios([ok, ...mal]);
  assert.equal(r.filas.length, 1);
  assert.equal(r.errores.length, mal.length);
  assert.equal(validarPrecios({}).filas.length, 0);
  assert.equal(expandirPrecios('x').size, 0);
});

test('mapeo: toda clave de las reglas existe en el archivo de precios', () => {
  const claves = new Set(json.map((f) => f.k));
  for (const [, k] of REGLAS_PRECIO) assert.ok(claves.has(k), `la regla apunta a ${k}, que no está en data/precios_cl.json`);
});

test('mapeo: alimentos del catálogo, cortes y productos hallan su precio por palabras clave', () => {
  const k = (n, categoria) => clavePrecio({ nombre: n, categoria });
  assert.equal(k('Pechuga de pollo sin piel', 'ave'), 'pechuga_pollo');
  assert.equal(k('Pollo pechuga sin piel', 'ave'), 'pechuga_pollo');
  assert.equal(k('Posta negra', 'vacuno'), 'posta_negra');
  assert.equal(k('Carne molida 10% grasa', 'vacuno'), 'carne_molida');
  assert.equal(k('Carne molida de vacuno 10% grasa', 'vacuno'), 'carne_molida');
  assert.equal(k('Salmón atlántico (cultivo)', 'pescado'), 'salmon_filete');
  assert.equal(k('Chorito (mejillón)', 'marisco'), 'choritos');
  assert.equal(k('Camarón', 'marisco'), 'camarones');
  assert.equal(k('Huevo entero', 'huevo'), 'huevo_unidad');
  assert.equal(k('Pasta Spaghetti N°5', 'cereal'), 'fideos');
  assert.equal(k('Arroz Grado 1 Integral', 'cereal'), 'arroz_g1');
  assert.equal(k('Yogurt Proteína Natural', 'lacteo'), 'yogur_proteina');
  assert.equal(k('Leche semidescremada', 'lacteo'), 'leche_entera');
  assert.equal(k('Plátano', 'fruta'), 'platano');
  assert.equal(k('Palta Hass', 'grasa'), 'palta_hass');
  assert.equal(k('Creatina monohidrato', 'suplemento'), 'creatina');
  assert.equal(k('Omega 3', 'suplemento'), 'omega3');
  // sin precio: platos preparados, snacks, bebidas, cosas que no están en el archivo
  assert.equal(k('Pastel de choclo', 'preparacion'), null);
  assert.equal(k('Papas fritas de bolsa', 'snack'), null);
  assert.equal(k('Pan con palta', 'preparacion'), null);
  assert.equal(k('Papas fritas congeladas', 'tuberculo'), null);
  assert.equal(k('Kiwi', 'fruta'), null);
  assert.equal(k('Pomelo', 'fruta'), null);
  assert.equal(clavePrecio(null), null);
  assert.equal(precioDe({ nombre: 'Posta negra', categoria: 'vacuno' }, mapa).k, 'posta_negra');
  assert.equal(precioDe({ nombre: 'Kiwi', categoria: 'fruta' }, mapa), null);
});

test('mapeo: embutidos y fiambres hallan su precio (jamón, vienesa, chorizo, longaniza, mortadela, paté, tocino)', () => {
  const k = (n) => clavePrecio({ nombre: n, categoria: 'cerdo' });
  assert.equal(k('Jamón cocido'), 'jamon_cocido');
  assert.equal(k('Jamón de pavo'), 'jamon_pavo');
  assert.equal(k('Pechuga de pavo fileteada'), 'pechuga_pavo_fiambre');
  assert.equal(k('Vienesa'), 'vienesas');
  assert.equal(k('Chorizo'), 'chorizo');
  assert.equal(k('Longaniza'), 'longaniza');
  assert.equal(k('Mortadela'), 'mortadela');
  assert.equal(k('Paté'), 'pate');
  assert.equal(k('Tocino ahumado'), 'tocino');
  // sin precio referencial: salame, pollo fileteado, jamón serrano, panceta cruda
  for (const n of ['Salame', 'Pollo fileteado', 'Jamón serrano', 'Cerdo panceta']) assert.equal(k(n), null, n);
  // la pechuga de pavo fresca sigue con su precio
  assert.equal(k('Pavo pechuga sin piel'), 'pavo_pechuga');
  for (const clave of ['jamon_cocido', 'jamon_pavo', 'pechuga_pavo_fiambre', 'vienesas', 'chorizo', 'longaniza', 'mortadela', 'pate', 'tocino']) {
    const f = mapa.get(clave); assert.ok(f, clave); assert.equal(f.u, 'kg'); assert.equal(f.f, 'Jumbo'); assert.match(f.url, /^https:\/\/www\.jumbo\.cl\//); assert.equal(f.fecha, '2026-12-08');
  }
  assert.equal(precioDe({ nombre: 'Vienesa', categoria: 'cerdo' }, mapa).k, 'vienesas');
  assert.equal(precioDe({ nombre: 'Salame', categoria: 'cerdo' }, mapa), null);
});

test('mapeo: cubre los alimentos básicos del catálogo (carnes, pescados, lácteos, granos, verduras comunes)', () => {
  const basicos = ['pechuga-de-pollo-sin-piel', 'trutro-corto-sin-piel', 'posta-rosada', 'carne-molida-de-vacuno-10-grasa', 'merluza', 'salmon', 'huevo-entero', 'leche-semidescremada',
    'yogur-natural', 'queso-fresco', 'arroz-blanco', 'avena', 'marraqueta', 'papa', 'lentejas', 'garbanzos', 'platano', 'manzana', 'tomate', 'lechuga', 'brocoli', 'zanahoria', 'palta-hass', 'nueces', 'aceite-de-oliva'];
  for (const id of basicos) { const f = seed.find((x) => x.id === id); assert.ok(f, id); assert.ok(precioDe(f, mapa), `sin precio: ${id}`); }
  const cand = seed.filter((f) => !['preparacion', 'snack', 'bebida'].includes(f.categoria));
  const con = cand.filter((f) => precioDe(f, mapa)).length;
  assert.ok(con / cand.length > 0.4, `${con} de ${cand.length}`);
});

test('resumen y aviso: fecha, tienda principal y ejemplos', () => {
  const r = resumenPrecios(mapa);
  assert.match(r.fecha, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(r.tiendas[0], 'Jumbo');
  const t = textoAvisoPrecios(mapa, (f) => f.split('-').reverse().join('-'));
  assert.match(t, /^Precios referenciales de \d{2}-\d{2}-\d{4} \(Jumbo y otras tiendas\); pueden variar\.$/);
  assert.match(textoAvisoPrecios(new Map()), /Sin precios referenciales/);
  const uno = expandirPrecios([{ k: 'a', n: 'A', clp: 1, u: 'kg', f: 'Jumbo', fecha: '2026-12-01' }]);
  assert.match(textoAvisoPrecios(uno), /\(Jumbo\)/);
  const ej = expandirPrecios([{ k: 'a', n: 'A', clp: 1, u: 'kg', f: 'ejemplo', fecha: '2026-12-01' }]);
  assert.equal(resumenPrecios(ej).ejemplo, true);
});

test('carga: usa el fetch inyectado, cachea y nunca lanza', async () => {
  olvidarPrecios();
  let n = 0;
  const fetchFn = async () => { n++; return { ok: true, json: async () => json }; };
  const a = await cargarPrecios({ fetchFn });
  const b = await cargarPrecios({ fetchFn });
  assert.equal(a, b); assert.equal(n, 1); assert.ok(a.size >= 5);
  olvidarPrecios();
  assert.equal((await precios({ fetchFn: async () => ({ ok: false }) })).size, 0);
  olvidarPrecios();
});
