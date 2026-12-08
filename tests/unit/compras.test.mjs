import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { withIds, createLocalApi } from '../../src/lib/local.js';
import { expandirPrecios } from '../../src/lib/precios.js';
import {
  listaSemana, cantidadCompra, seccionDe, progresoCompras, textoTotal, listaSemanaTexto, lineasSuplementos, fmtCLP, estimarSuplemento,
} from '../../src/lib/compras.js';
import { parsearDosis, cantidadPeriodo, textoCantidad, VITAMINAS, AVISO_DOSIS } from '../../src/lib/suplementos.js';
import { listaHtml } from '../../src/ui/plan.js';

const seed = withIds(JSON.parse(fs.readFileSync(new URL('../../data/catalog/seed.json', import.meta.url), 'utf8')));
const pj = JSON.parse(fs.readFileSync(new URL('../../data/precios_cl.json', import.meta.url), 'utf8'));
const mapa = expandirPrecios(pj);
const food = (id) => seed.find((f) => f.id === id);
const it = (food_id, gramos) => ({ food_id, nombre: food_id, gramos, estado: 'crudo' });
const DESDE = '2026-12-07';
const lista = (plan, extra = {}) => listaSemana({ plan, catalogo: seed, desde: DESDE, hasta: '2026-12-13', preciosMapa: mapa, ...extra });
const linea = (l, id) => l.secciones.flatMap((s) => s.items).find((x) => x.food_id === id);
const PLAN = {
  '2026-12-07': { desayuno: [it('huevo-entero', 220), it('platano', 120)], almuerzo: [it('pechuga-de-pollo-sin-piel', 150), it('arroz-blanco', 70), it('lechuga', 150)], cena: [it('merluza', 200), it('papa', 300)] },
  '2026-12-08': { desayuno: [it('huevo-entero', 110), it('platano', 120)], almuerzo: [it('pechuga-de-pollo-sin-piel', 150), it('arroz-blanco', 70)], snack: [it('leche-semidescremada', 250)] },
  '2026-12-09': { cena: [it('kiwi', 160), it('posta-rosada', 150)] },
};

test('cantidades de compra: huevos en docenas, fruta por unidad, kg y g, líquidos en ml y L', () => {
  const l = lista(PLAN);
  const huevos = linea(l, 'huevo-entero');
  assert.equal(huevos.compra.tipo, 'docenas');
  assert.equal(huevos.compra.texto, '1 docena'); // 330 g = 6 huevos
  assert.match(huevos.compra.extra, /necesitas 6 huevos/);
  assert.equal(cantidadCompra(food('huevo-entero'), 800).texto, '2 docenas');
  assert.equal(linea(l, 'platano').compra.texto, '2 unidades'); // 240 g / 120 g
  assert.match(linea(l, 'platano').compra.extra, /≈ 240 g/);
  assert.equal(cantidadCompra(food('platano'), 120).texto, '1 unidad');
  assert.equal(linea(l, 'pechuga-de-pollo-sin-piel').compra.texto, '300 g');
  assert.equal(cantidadCompra(food('pechuga-de-pollo-sin-piel'), 1340).texto, '1,4 kg');
  assert.equal(cantidadCompra(food('pechuga-de-pollo-sin-piel'), 1340).extra, 'necesitas 1,34 kg');
  assert.equal(cantidadCompra(food('pechuga-de-pollo-sin-piel'), 520).texto, '550 g');
  assert.equal(linea(l, 'leche-semidescremada').compra.texto, '250 ml');
  assert.equal(cantidadCompra(food('leche-semidescremada'), 2300).texto, '2,5 L');
  assert.equal(cantidadCompra(food('leche-semidescremada'), 2300).tipo, 'volumen');
  assert.equal(linea(l, 'arroz-blanco').compra.texto, '150 g'); // 140 g -> 150 g
  assert.match(linea(l, 'arroz-blanco').necesidad, /140 g en crudo/);
  // envases con contenido conocido
  const env = { id: 'c-x', nombre: 'Pasta X', categoria: 'cereal', contenido: '400 g', per100: { k: 300, p: 10, c: 60, g: 2 } };
  assert.equal(cantidadCompra(env, 900).texto, '3 envases de 400 g');
  assert.equal(cantidadCompra({ ...env, contenido: '12 un.' }, 900).tipo, 'peso');
  // latas y potes de las filas de precio con gramos por unidad
  assert.equal(cantidadCompra(food('atun-en-lata-al-agua'), 500, mapa.get('atun_agua')).texto, '4 latas');
  assert.match(cantidadCompra(food('yogur-natural'), 700, mapa.get('yogur_natural')).texto, /^6 potes$/);
});

test('secciones de supermercado: cada alimento cae en la suya', () => {
  const casos = { 'pechuga-de-pollo-sin-piel': 'carniceria', merluza: 'pescaderia', lechuga: 'verduleria', papa: 'verduleria', platano: 'frutas', 'leche-semidescremada': 'lacteos', 'huevo-entero': 'lacteos',
    marraqueta: 'panaderia', 'arroz-blanco': 'despensa', lentejas: 'despensa', 'aceite-de-oliva': 'despensa', 'proteina-whey-concentrada-generica': 'suplementos', 'atun-en-lata-al-agua': 'despensa' };
  for (const [id, s] of Object.entries(casos)) assert.equal(seccionDe(food(id)), s, id);
  assert.equal(seccionDe({ nombre: 'Verduras congeladas', categoria: 'verdura' }), 'congelados');
  assert.equal(seccionDe({ nombre: 'X', categoria: 'preparacion', seccion_compra: 'comida_preparada' }), 'despensa');
  const l = lista(PLAN);
  assert.deepEqual(l.secciones.map((s) => s.id), ['verduleria', 'frutas', 'carniceria', 'pescaderia', 'lacteos', 'despensa']);
  assert.equal(l.secciones.find((s) => s.id === 'lacteos').nombre, 'Lácteos y huevos');
});

test('precio estimado por línea, por sección y total; línea sin precio y total parcial', () => {
  const l = lista(PLAN);
  const pollo = linea(l, 'pechuga-de-pollo-sin-piel');
  assert.equal(pollo.estimado, Math.round(0.3 * mapa.get('pechuga_pollo').clp));
  assert.equal(pollo.precioClave, 'pechuga_pollo');
  assert.equal(linea(l, 'huevo-entero').estimado, 12 * mapa.get('huevo_unidad').clp);
  assert.equal(linea(l, 'platano').estimado, Math.round(0.24 * mapa.get('platano').clp));
  const kiwi = linea(l, 'kiwi');
  assert.equal(kiwi.estimado, null);
  assert.equal(l.sinPrecio, 1);
  assert.equal(l.parcial, true);
  const suma = l.secciones.flatMap((s) => s.items).reduce((a, x) => a + (x.estimado || 0), 0);
  assert.equal(l.total, suma);
  for (const s of l.secciones) assert.equal(s.total, s.items.reduce((a, x) => a + (x.estimado || 0), 0));
  assert.equal(l.secciones.find((s) => s.id === 'frutas').sinPrecio, 1);
  assert.match(textoTotal(l), /^\$[\d.]+ · parcial: 1 línea sin precio$/);
  // sin precios cargados: nada de estimado, total nulo
  const sin = listaSemana({ plan: PLAN, catalogo: seed, desde: DESDE, hasta: '2026-12-13', preciosMapa: new Map() });
  assert.equal(sin.total, null); assert.equal(textoTotal(sin), 'Sin estimado de precios');
  // todo con precio: no es parcial
  const ok = lista({ '2026-12-07': { almuerzo: [it('posta-rosada', 150)] } });
  assert.equal(ok.parcial, false); assert.equal(textoTotal(ok), fmtCLP(ok.total));
  assert.equal(fmtCLP(1234567), '$1.234.567');
});

test('la lista suma toda la semana y respeta el rango; las recetas se expanden', () => {
  const l = lista(PLAN);
  assert.equal(linea(l, 'pechuga-de-pollo-sin-piel').gramos, 300);
  const fuera = lista({ ...PLAN, '2026-12-20': { cena: [it('salmon', 500)] } });
  assert.equal(linea(fuera, 'salmon'), undefined);
  const vacia = lista({});
  assert.equal(vacia.vacia, true); assert.deepEqual(vacia.secciones, []); assert.equal(vacia.total, null);
  const receta = { id: 'c-receta', nombre: 'Mi receta', categoria: 'preparacion', per100: { k: 100, p: 5, c: 10, g: 3 }, receta: { ingredientes: [{ food_id: 'arroz-blanco', nombre: 'Arroz', gramos: 100 }, { food_id: 'tomate', nombre: 'Tomate', gramos: 100 }] } };
  const r = listaSemana({ plan: { '2026-12-07': { almuerzo: [it('c-receta', 400)] } }, catalogo: [...seed, receta], desde: DESDE, hasta: '2026-12-13', preciosMapa: mapa });
  assert.ok(linea(r, 'arroz-blanco') && linea(r, 'tomate') && !linea(r, 'c-receta'));
});

test('casillas persistentes y progreso', async () => {
  const l = lista(PLAN);
  const claves = l.secciones.flatMap((s) => s.items).map((x) => x.clave);
  assert.equal(new Set(claves).size, claves.length);
  assert.ok(claves.every((c) => c.startsWith(`${DESDE}|`)));
  assert.deepEqual(progresoCompras(l, {}), { hechas: 0, total: claves.length, pct: 0 });
  assert.equal(progresoCompras(l, { [claves[0]]: true, [claves[1]]: true }).hechas, 2);
  assert.equal(progresoCompras(l, Object.fromEntries(claves.map((c) => [c, true]))).pct, 100);
  // persisten en el almacenamiento y viajan en el respaldo
  const m = new Map();
  const storage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  const api = createLocalApi({ storage, loadSeed: async () => [] });
  await api.shopping.setCheck(claves[0], true);
  const otra = createLocalApi({ storage, loadSeed: async () => [] });
  assert.deepEqual(await otra.shopping.getChecks(), { [claves[0]]: true });
  await otra.shopping.setCheck(claves[0], false);
  assert.deepEqual(await otra.shopping.getChecks(), {});
});

// ---- suplementos y vitaminas ----
test('dosis: se entiende número y unidad; la cantidad del período es dosis × veces × días', () => {
  assert.deepEqual(parsearDosis('5 g'), { cantidad: 5, unidad: 'g' });
  assert.deepEqual(parsearDosis('2,5 g'), { cantidad: 2.5, unidad: 'g' });
  assert.deepEqual(parsearDosis('1 cápsula'), { cantidad: 1, unidad: 'cápsulas' });
  assert.deepEqual(parsearDosis('2 caps'), { cantidad: 2, unidad: 'cápsulas' });
  assert.deepEqual(parsearDosis('una pastilla'), { cantidad: 1, unidad: 'comprimidos' });
  assert.deepEqual(parsearDosis('1 scoop'), { cantidad: 1, unidad: 'scoops' });
  assert.deepEqual(parsearDosis('500 mg'), { cantidad: 500, unidad: 'mg' });
  assert.equal(parsearDosis('al desayuno'), null); assert.equal(parsearDosis(''), null); assert.equal(parsearDosis(null), null);
  assert.deepEqual(cantidadPeriodo({ dosis: '5 g' }, 7), { total: 35, unidad: 'g', porDia: 5, veces: 1, dias: 7 });
  assert.equal(cantidadPeriodo({ dosis: '1 cápsula', veces: 2 }, 7).total, 14);
  assert.equal(cantidadPeriodo({ dosis: 'mucho' }, 7), null);
  assert.equal(textoCantidad(35, 'g'), '35 g'); assert.equal(textoCantidad(1500, 'mg'), '1,5 g'); assert.equal(textoCantidad(1, 'cápsulas'), '1 cápsula'); assert.equal(textoCantidad(14, 'cápsulas'), '14 cápsulas');
  assert.deepEqual(VITAMINAS.map((v) => v.nombre), ['Multivitamínico', 'Vitamina D', 'Omega 3', 'Magnesio']);
  for (const v of VITAMINAS) assert.match(v.dosis, /^1 (cápsula|comprimido)$/);
  assert.match(AVISO_DOSIS, /médico o la etiqueta/);
});

test('la lista incluye suplementos y vitaminas activos con la cantidad de la semana; sin estimado si no hay precio', () => {
  const supl = [{ id: 'u1', nombre: 'Creatina', dosis: '5 g' }, { id: 'u2', nombre: 'Omega 3', dosis: '1 cápsula', veces: 2 }, { id: 'u3', nombre: 'Magnesio', dosis: '1 cápsula' }, { id: 'u4', nombre: 'Algo', dosis: '' }];
  const l = lista(PLAN, { suplementos: supl });
  const sec = l.secciones.find((s) => s.id === 'suplementos');
  assert.equal(sec.nombre, 'Suplementos y vitaminas');
  assert.equal(l.secciones[l.secciones.length - 1].id, 'suplementos');
  const por = Object.fromEntries(sec.items.map((x) => [x.id, x]));
  assert.equal(por.u1.compra.texto, '35 g'); assert.match(por.u1.compra.extra, /5 g al día × 7 días/);
  assert.equal(por.u1.estimado, Math.round((35 / 330) * mapa.get('creatina').clp));
  assert.equal(por.u2.compra.texto, '14 cápsulas');
  assert.equal(por.u2.estimado, Math.round((14 / 120) * mapa.get('omega3').clp));
  assert.equal(por.u3.compra.texto, '7 cápsulas'); assert.equal(por.u3.estimado, null);
  assert.equal(por.u4.compra.tipo, 'sin-cantidad'); assert.equal(por.u4.estimado, null);
  assert.ok(l.parcial && l.sinPrecio >= 3);
  assert.equal(por.u1.clave, `${DESDE}|supl:u1`);
  // solo suplementos: la lista no está vacía
  const solo = lista({}, { suplementos: supl });
  assert.equal(solo.vacia, false); assert.equal(solo.secciones.length, 1);
  assert.equal(lineasSuplementos({ suplementos: [], dias: 7, preciosMapa: mapa }).length, 0);
  assert.equal(estimarSuplemento({ total: 5, unidad: 'scoops' }, mapa.get('creatina')), null);
});

test('texto para copiar y HTML: secciones, estimado referencial, sin entradas de precio y todo escapado', () => {
  const l = lista(PLAN, { suplementos: [{ id: 'u1', nombre: '<b>Creatina</b>', dosis: '5 g' }] });
  const t = listaSemanaTexto(l, { rango: '07-12 al 13-12', aviso: 'Precios referenciales de X.' });
  assert.match(t, /^Lista de compras \(07-12 al 13-12\)/);
  assert.match(t, /\nCARNICERÍA\n- Pechuga de pollo sin piel: 300 g \(~\$\d/);
  assert.match(t, /Total estimado: \$[\d.]+ \(parcial: \d+ sin precio\)/);
  assert.match(t, /Precios referenciales de X\.$/);
  const h = listaHtml(l, { [l.secciones[0].items[0].clave]: true }, { compartir: true, catalogo: new Map(seed.map((f) => [f.id, f])), aviso: 'Precios referenciales de 08-12-2026 (Jumbo y otras tiendas); pueden variar.' });
  assert.ok(!h.includes('<b>Creatina</b>'));
  assert.ok(!/<input[^>]*data-precio|placeholder="\$ por/.test(h), 'la lista no pide precios');
  assert.ok(!/type="(text|number)"/.test(h), 'ningún campo de texto');
  assert.match(h, /estimado referencial/);
  assert.match(h, /Parcial: \d+ líneas? sin precio/);
  assert.match(h, /Precios referenciales de 08-12-2026 \(Jumbo y otras tiendas\); pueden variar\./);
  assert.match(h, /sin precio<\/span>/);
  assert.match(h, /1 de \d+ comprado/);
  assert.match(h, /data-seccion="suplementos"/);
});
