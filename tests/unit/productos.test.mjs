import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  expandir, crearIndice, buscarEnIndice, buscarProductos, cargarProductos, olvidarProductos, distancia, claveProducto,
  alimentoDesdeProducto, asegurarPropio, buscarPropio, cantidadDeContenido,
} from '../../src/lib/productos.js';
import { validarEtiqueta } from '../../src/lib/etiqueta.js';
import { esLiquido, unidadDe } from '../../src/lib/unidad.js';
import { createLocalApi } from '../../src/lib/local.js';
import { listaCompras, fmtCantidad, entradasDePlan } from '../../src/lib/plan.js';

const json = JSON.parse(fs.readFileSync(new URL('../../data/productos_cl.json', import.meta.url), 'utf8'));
const productos = expandir(json);
const indice = crearIndice(productos);
const buscar = (q, n) => buscarEnIndice(indice, q, n);
const nombres = (q) => buscar(q).map((p) => `${p.nombre} ${p.marca}`);

test('catálogo: todas las filas se expanden con valores válidos', () => {
  assert.equal(json.items.length, 1200);
  assert.equal(productos.length, 1200);
  for (const p of productos) {
    assert.ok(p.nombre && p.per100.k >= 0 && p.per100.k <= 900);
    assert.ok(p.tienda);
    if (p.url) assert.match(p.url, /^https:\/\//);
  }
  assert.equal(new Set(productos.map((p) => p.clave)).size, productos.length, 'claves únicas');
  assert.ok(productos.some((p) => p.liquido));
});

test('búsqueda: espirales carozzi, plural, mayúsculas y tildes', () => {
  assert.match(nombres('espirales carozzi')[0], /Pasta Espiral N°49 Carozzi/);
  assert.match(nombres('ESPIRALES')[0], /Espiral/);
  assert.ok(nombres('espirales').length >= 3);
  assert.match(nombres('queso colún ranco')[0], /Ranco.*Colún/);
  assert.deepEqual(nombres('queso colun ranco'), nombres('QUESO COLÚN RANCO'));
  assert.deepEqual(nombres('ranco colun queso'), nombres('queso colun ranco'));
});

test('búsqueda: coca cola (guion en el nombre) y marca sola', () => {
  const r = buscar('coca cola');
  assert.ok(r.length >= 2 && r.slice(0, 3).every((p) => p.marca === 'Coca-Cola')); // luego pueden venir aproximados (Cola Cao)
  assert.ok(buscar('Colún').every((p) => /col[uú]n/i.test(p.marca) || /col[uú]n/i.test(p.nombre)));
});

test('búsqueda: errores de tipeo (carozi, transposición, letra de más) van después de los exactos', () => {
  assert.match(nombres('carozi espirales')[0], /Espiral N°49 Carozzi/);
  assert.match(nombres('carozzi espriales')[0], /Carozzi/);
  assert.ok(nombres('colunn ranco').some((n) => /Ranco/.test(n)));
  // exactos antes que aproximados
  const mezcla = crearIndice(expandir({ v: 1, items: [
    ['Pasta Carozi', '', '', 300, 10, 60, 2, null, 0, 'T', null],
    ['Pasta Carozzi', '', '', 300, 10, 60, 2, null, 0, 'T', null],
  ] }));
  assert.deepEqual(buscarEnIndice(mezcla, 'carozzi').map((p) => p.nombre), ['Pasta Carozzi', 'Pasta Carozi']);
  assert.deepEqual(buscar('zzqxwv'), []);
  assert.deepEqual(buscar('   '), []);
});

test('Damerau-Levenshtein: transposición cuenta 1', () => {
  assert.equal(distancia('carozzi', 'carozi', 3), 1);
  assert.equal(distancia('espriales', 'espirales', 3), 1);
  assert.equal(distancia('abc', 'xyz', 1), 2);
});

test('ñ y tildes se tratan sin acento', () => {
  const idx = crearIndice(expandir({ v: 1, items: [['Ñoquis de papa', 'Pastas Ñandú', '500 g', 150, 4, 30, 1, null, 0, 'T', null]] }));
  assert.equal(buscarEnIndice(idx, 'ñoquis').length, 1);
  assert.equal(buscarEnIndice(idx, 'NOQUIS nandu').length, 1);
});

test('carga perezosa: un solo fetch, caché y reintento tras fallo', async () => {
  olvidarProductos();
  let n = 0;
  const ok = async () => { n++; return { ok: true, json: async () => json }; };
  const [a, b] = await Promise.all([cargarProductos({ fetchFn: ok }), cargarProductos({ fetchFn: ok })]);
  assert.equal(n, 1); assert.equal(a, b);
  assert.equal((await buscarProductos('espirales carozzi', { fetchFn: ok }))[0].marca, 'Carozzi');
  assert.equal(n, 1);
  olvidarProductos();
  const mal = async () => ({ ok: false });
  assert.deepEqual(await buscarProductos('espirales', { fetchFn: mal }), []);
  assert.equal((await buscarProductos('espirales', { fetchFn: ok })).length > 0, true);
  olvidarProductos();
});

test('conversión a alimento propio: marca, contenido, porciones, líquido y fuente', () => {
  const p = productos.find((x) => x.marca === 'Carozzi' && /Espiral N/.test(x.nombre));
  const a = alimentoDesdeProducto(p);
  assert.equal(a.marca, 'Carozzi'); assert.equal(a.contenido, '400 g'); assert.equal(a.tienda, 'Jumbo'); assert.equal(a.liquido, false);
  // pasta seca: estado crudo, se puede cocinar (rendimiento 2,3) y su porción se pesa seca
  assert.equal(a.categoria, 'cereal'); assert.equal(a.listo, false); assert.equal(a.estado, 'crudo'); assert.equal(a.rend, 2.3);
  assert.deepEqual(a.porciones, [{ nombre: '1 porción', g: 80, estado: 'crudo' }, { nombre: 'Envase completo', g: 400, estado: 'crudo' }]);
  const coca = productos.find((x) => x.marca === 'Coca-Cola' && /Original/.test(x.nombre));
  const b = alimentoDesdeProducto(coca);
  assert.equal(b.liquido, true); assert.equal(b.categoria, 'bebida'); assert.equal(b.seccion_compra, 'bebidas');
  assert.ok(b.porciones.some((x) => x.g === 350));
});

test('cantidadDeContenido: g, kg, ml, L', () => {
  assert.equal(cantidadDeContenido('400 g'), 400);
  assert.equal(cantidadDeContenido('1,5 L'), 1500);
  assert.equal(cantidadDeContenido('1 kg'), 1000);
  assert.equal(cantidadDeContenido('591 ml'), 591);
  assert.equal(cantidadDeContenido(''), null);
});

const memStorage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const seed = [{ id: 's1', nombre: 'Arroz', categoria: 'cereal', per100: { k: 130, p: 2, c: 28, g: 0.3 } }];

test('dedupe: el mismo producto (marca+nombre+contenido, sin tildes ni mayúsculas) se reutiliza', async () => {
  const api = createLocalApi({ storage: memStorage(), loadSeed: async () => seed });
  const p = productos.find((x) => x.marca === 'Carozzi' && /Espiral N/.test(x.nombre));
  const a = await asegurarPropio(api, p);
  const b = await asegurarPropio(api, { ...p });
  assert.equal(a.id, b.id);
  assert.ok(a.id.startsWith('c-'));
  assert.equal((await api.foods.catalog()).filter((f) => f.id.startsWith('c-')).length, 1);
  // mismo nombre y marca pero otro contenido: es otro producto
  const c = await asegurarPropio(api, { ...p, contenido: '500 g', clave: claveProducto({ ...p, contenido: '500 g' }) });
  assert.notEqual(c.id, a.id);
  assert.equal(buscarPropio(await api.foods.catalog(), p).id, a.id);
  // marca con mayúsculas/tildes distintas
  assert.equal(claveProducto({ marca: 'COLÚN', nombre: 'Queso  Ranco', contenido: '150 G' }), claveProducto({ marca: 'colun', nombre: 'queso ranco', contenido: '150 g' }));
  // se puede editar
  const e = await api.foods.updateCustom(a.id, { nombre: 'Espirales míos', per100: { ...a.per100, k: 340 } });
  assert.equal(e.nombre, 'Espirales míos'); assert.equal(e.marca, 'Carozzi'); assert.equal(e.tienda, 'Jumbo');
});

test('respaldo: los alimentos con campos nuevos se exportan e importan; los viejos siguen válidos', async () => {
  const api = createLocalApi({ storage: memStorage(), loadSeed: async () => seed });
  const p = productos.find((x) => x.marca === 'Coca-Cola' && /Original/.test(x.nombre));
  await asegurarPropio(api, p);
  await api.foods.createCustom({ nombre: 'Viejo', per100: { k: 100, p: 1, c: 1, g: 1 } });
  const resp = await api.backup.exportJson();
  const api2 = createLocalApi({ storage: memStorage(), loadSeed: async () => seed });
  assert.equal((await api2.backup.importJson(resp)).alimentos, 2);
  const f = (await api2.foods.catalog()).find((x) => x.marca === 'Coca-Cola');
  assert.equal(f.liquido, true);
  // respaldo anterior: sin campos nuevos
  const viejo = { app: 'forja', v: 1, data: { foods: [{ id: 'c-a', nombre: 'A', per100: { k: 1, p: 0, c: 0, g: 0 } }] } };
  assert.equal((await api2.backup.importJson(viejo)).alimentos, 1);
  await assert.rejects(() => api2.foods.createCustom({ nombre: 'X', per100: { k: 1, p: 0, c: 0, g: 0 }, url: 'javascript:alert(1)' }), /enlace/);
});

// ---- etiqueta ----
const base = { nombre: 'Galletas', marca: 'Z', contenido: '200 g', modo: 'porcion', porcionG: '30', k: '120', p: '3', c: '20', g: '3', liquido: false };

test('etiqueta: por porción se convierte a 100 g y guarda la porción', () => {
  const r = validarEtiqueta(base);
  assert.deepEqual(r.errores, {});
  assert.deepEqual(r.valores.per100, { k: 400, p: 10, c: 66.7, g: 10 });
  assert.deepEqual(r.valores.porciones, [{ nombre: '1 porción', g: 30, estado: 'cocido' }, { nombre: 'Envase completo', g: 200, estado: 'cocido' }]);
  assert.equal(r.valores.origen, 'etiqueta'); assert.equal(r.valores.marca, 'Z'); assert.equal(r.valores.liquido, false);
  assert.deepEqual(r.avisos, []);
});

test('etiqueta: por 100 g con comas, y líquido en ml', () => {
  const r = validarEtiqueta({ ...base, modo: 'f100', k: '42,5', p: '0', c: '10,6', g: '0', liquido: true, contenido: '1 L', nombre: 'Bebida X' });
  assert.deepEqual(r.valores.per100, { k: 42.5, p: 0, c: 10.6, g: 0 });
  assert.equal(r.valores.liquido, true); assert.equal(r.valores.categoria, 'bebida');
  assert.equal(r.valores.porciones[0].g, 1000);
});

test('etiqueta: rangos, vacíos y avisos', () => {
  assert.ok(validarEtiqueta({ ...base, nombre: ' ' }).errores.nombre);
  assert.ok(validarEtiqueta({ ...base, porcionG: '' }).errores.porcionG);
  assert.ok(validarEtiqueta({ ...base, porcionG: '6000' }).errores.porcionG);
  assert.ok(validarEtiqueta({ ...base, k: 'x' }).errores.k);
  assert.ok(validarEtiqueta({ ...base, p: '-1' }).errores.p);
  assert.ok(validarEtiqueta({ ...base, modo: 'f100', k: '901' }).errores.k);
  assert.ok(validarEtiqueta({ ...base, modo: 'f100', p: '101', k: '400' }).errores.p);
  assert.ok(validarEtiqueta({ ...base, k: '400' }).errores.k); // 400 por 30 g = 1333 por 100 g
  assert.ok(validarEtiqueta({ ...base, marca: 'M'.repeat(41) }).errores.marca);
  const a = validarEtiqueta({ ...base, modo: 'f100', k: '800', p: '10', c: '10', g: '10' });
  assert.equal(a.avisos.length, 1); assert.match(a.avisos[0], /no calzan/);
  assert.ok(a.valores); // el aviso no bloquea
  const s = validarEtiqueta({ ...base, modo: 'f100', k: '500', p: '60', c: '40', g: '20' });
  assert.match(s.avisos.join(' '), /suman más de 100/);
});

// ---- unidad ml ----
test('unidad: líquido por bandera o por categoría bebida', () => {
  assert.equal(esLiquido({ liquido: true }), true);
  assert.equal(esLiquido({ categoria: 'bebida' }), true);
  assert.equal(esLiquido({ categoria: 'bebida', liquido: false }), false);
  assert.equal(esLiquido({ categoria: 'lacteo' }), false);
  assert.equal(esLiquido(null), false);
  assert.equal(unidadDe({ liquido: true }), 'ml'); assert.equal(unidadDe({ categoria: 'ave' }), 'g');
});

test('seed: bebidas y leches marcadas como líquidas; cola con valores de la ficha', () => {
  const seedReal = JSON.parse(fs.readFileSync(new URL('../../data/catalog/seed.json', import.meta.url), 'utf8'));
  for (const f of seedReal.filter((x) => x.categoria === 'bebida')) assert.equal(f.liquido, true, f.nombre);
  for (const n of ['Leche entera', 'Leche descremada', 'Leche semidescremada']) assert.equal(seedReal.find((x) => x.nombre === n).liquido, true);
  const cola = seedReal.find((x) => x.nombre === 'Bebida cola azucarada');
  assert.deepEqual([cola.per100.k, cola.per100.c], [44, 11]);
});

test('plan: lista de compras y diario usan ml en líquidos (1 ml = 1 g)', () => {
  const catalogo = [
    { id: 'a', nombre: 'Leche', categoria: 'lacteo', liquido: true, per100: { k: 60, p: 3, c: 5, g: 3 }, seccion_compra: 'lacteos', listo: true },
    { id: 'b', nombre: 'Pollo', categoria: 'ave', per100: { k: 120, p: 22, c: 0, g: 3 }, seccion_compra: 'carniceria' },
  ];
  const plan = { '2026-12-07': { almuerzo: [{ food_id: 'a', nombre: 'Leche', gramos: 1500, estado: 'cocido' }, { food_id: 'b', nombre: 'Pollo', gramos: 200, estado: 'crudo' }] } };
  const l = listaCompras({ plan, catalogo, desde: '2026-12-07', hasta: '2026-12-07', precios: {} });
  const items = l.secciones.flatMap((s) => s.items);
  assert.equal(items.find((i) => i.food_id === 'a').liquido, true);
  assert.equal(items.find((i) => i.food_id === 'b').liquido, undefined);
  assert.equal(fmtCantidad(1500, true), '1,5 L'); assert.equal(fmtCantidad(250, true), '250 ml'); assert.equal(fmtCantidad(250), '250 g');
  const { entradas } = entradasDePlan({ fecha: '2026-12-07', comida: null, dia: plan['2026-12-07'], catalogo });
  assert.equal(entradas.find((e) => e.food_id === 'a').unidad, 'ml');
  assert.equal('unidad' in entradas.find((e) => e.food_id === 'b'), false);
});

import { productoHtml, leyendaTienda } from '../../src/ui/addfood.js';

test('vista: producto con marca, contenido, macros por 100 y por porción, todo escapado', () => {
  const p = { nombre: 'Queso <b>x</b>', marca: 'Co"lún', contenido: '150 g', per100: { k: 330, p: 24, c: 0, g: 26 }, porcion: 30, liquido: false };
  const h = productoHtml(p, 3);
  assert.match(h, /data-pid="3"/);
  assert.match(h, /330 kcal · P 24 · C 0 · G 26 por 100 g/);
  assert.match(h, /Porción 30 g: 99 kcal/);
  assert.ok(!h.includes('<b>'));
  assert.match(productoHtml({ ...p, liquido: true }, 0), /por 100 ml/);
  assert.match(leyendaTienda({ tienda: 'Jumbo' }), /Datos de la ficha de Jumbo; verifica tu envase\./);
  assert.equal(leyendaTienda({}), '');
  assert.ok(!leyendaTienda({ tienda: '<i>' }).includes('<i>'));
});
