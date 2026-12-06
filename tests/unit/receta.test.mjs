import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularReceta, recetaValida, recetaComoAlimento } from '../../src/lib/receta.js';
import { createLocalApi } from '../../src/lib/local.js';

const arroz = { id: 'arroz', nombre: 'Arroz blanco', categoria: 'cereal', per100: { k: 360, p: 7, c: 79, g: 0.6 }, rend: 2.6 };
const pollo = { id: 'pollo', nombre: 'Pollo', categoria: 'ave', per100: { k: 120, p: 22.5, c: 0, g: 2.6 } };
const listo = { id: 'q', nombre: 'Queso', categoria: 'lacteo', listo: true, per100: { k: 300, p: 20, c: 2, g: 24 } };
const memStorage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };

test('un ingrediente sin peso final: per100 igual al alimento', () => {
  const r = calcularReceta({ ingredientes: [{ food: pollo, gramos: 200 }] });
  assert.deepEqual(r.total, { k: 240, p: 45, c: 0, g: 5.2 });
  assert.deepEqual(r.per100, { k: 120, p: 22.5, c: 0, g: 2.6 });
  assert.equal(r.gramosBase, 200);
  assert.equal(r.porcionG, null);
  assert.equal(r.origen, 'medido');
});

test('varios ingredientes suman y per100 usa la suma de gramos', () => {
  const r = calcularReceta({ ingredientes: [{ food: pollo, gramos: 100 }, { food: arroz, gramos: 100 }] });
  assert.equal(r.total.k, 480);
  assert.equal(r.gramosBase, 200);
  assert.equal(r.per100.k, 240);
  assert.equal(r.total.c, 79);
});

test('con peso final (cocido) per100 baja o sube según el peso', () => {
  const r = calcularReceta({ ingredientes: [{ food: arroz, gramos: 100 }], pesoFinal: 260 });
  assert.equal(r.total.k, 360);
  assert.equal(r.gramosBase, 260);
  assert.equal(r.per100.k, 138.5);
  assert.equal(r.per100.c, 30.4);
});

test('porciones: porcionG = pesoFinal / porciones solo si hay peso final', () => {
  const ings = [{ food: arroz, gramos: 100 }];
  assert.equal(calcularReceta({ ingredientes: ings, pesoFinal: 300, porciones: 4 }).porcionG, 75);
  assert.equal(calcularReceta({ ingredientes: ings, porciones: 4 }).porcionG, null);
  assert.equal(calcularReceta({ ingredientes: ings, pesoFinal: 300 }).porcionG, null);
});

test('validaciones con mensajes en español', () => {
  const ok = [{ food: pollo, gramos: 100 }];
  assert.throws(() => calcularReceta({ ingredientes: [] }), /al menos un ingrediente/);
  assert.throws(() => calcularReceta({}), /al menos un ingrediente/);
  assert.throws(() => calcularReceta({ ingredientes: [{ food: pollo, gramos: 0 }] }), /gramos de Pollo/);
  assert.throws(() => calcularReceta({ ingredientes: [{ food: pollo, gramos: -5 }] }), /gramos/);
  assert.throws(() => calcularReceta({ ingredientes: [{ food: pollo, gramos: 20001 }] }), /no pueden superar/);
  assert.throws(() => calcularReceta({ ingredientes: [{ food: pollo, gramos: NaN }] }), /gramos/);
  assert.throws(() => calcularReceta({ ingredientes: ok, pesoFinal: 0 }), /peso final/);
  assert.throws(() => calcularReceta({ ingredientes: ok, pesoFinal: -1 }), /peso final/);
  assert.throws(() => calcularReceta({ ingredientes: ok, pesoFinal: 100, porciones: 0 }), /porciones/);
  assert.throws(() => calcularReceta({ ingredientes: ok, pesoFinal: 100, porciones: 2.5 }), /porciones/);
  assert.doesNotThrow(() => calcularReceta({ ingredientes: ok, pesoFinal: 20000 }));
});

test('ingrediente estimado vuelve la receta estimada', () => {
  const r = calcularReceta({ ingredientes: [{ food: pollo, gramos: 100, metodo: 'frito', pesadoComo: 'crudo' }, { food: arroz, gramos: 50 }] });
  assert.equal(r.origen, 'estimado');
  assert.ok(r.total.g > 2.6 + 0.3);
});

test('un ingrediente listo se calcula tal cual', () => {
  const r = calcularReceta({ ingredientes: [{ food: listo, gramos: 50 }] });
  assert.equal(r.total.k, 150);
});

test('recetaComoAlimento arma un alimento listo con porción y receta', () => {
  const datos = { nombre: 'Olla', ingredientes: [{ food: arroz, gramos: 100 }], pesoFinal: 300, porciones: 4 };
  const f = recetaComoAlimento(datos, calcularReceta(datos));
  assert.equal(f.listo, true);
  assert.equal(f.seccion_compra, 'almacen');
  assert.deepEqual(f.porciones, [{ nombre: '1 porción', g: 75, estado: 'cocido' }]);
  assert.deepEqual(f.receta, { ingredientes: [{ food_id: 'arroz', nombre: 'Arroz blanco', gramos: 100 }], pesoFinal: 300, porciones: 4 });
  assert.ok(recetaValida(f.receta));
});

test('recetaValida rechaza formas inválidas', () => {
  assert.ok(!recetaValida(null));
  assert.ok(!recetaValida({ ingredientes: [] }));
  assert.ok(!recetaValida({ ingredientes: [{ food_id: 'a', nombre: 'A', gramos: 0 }] }));
  assert.ok(!recetaValida({ ingredientes: [{ food_id: 'a', nombre: 'A', gramos: 5 }], porciones: 1.5 }));
});

test('local: guarda, edita y valida el campo receta; el respaldo lo conserva', async () => {
  const storage = memStorage();
  const api = createLocalApi({ storage, loadSeed: async () => [] });
  const datos = { nombre: 'Olla', ingredientes: [{ food: arroz, gramos: 100 }], pesoFinal: 300, porciones: 4 };
  const f = await api.foods.createCustom(recetaComoAlimento(datos, calcularReceta(datos)));
  assert.equal(f.listo, true);
  assert.equal(f.receta.porciones, 4);
  const sin = await api.foods.createCustom({ nombre: 'Normal', per100: { k: 1, p: 0, c: 0, g: 0 } });
  assert.equal(sin.receta, null);
  await assert.rejects(api.foods.createCustom({ nombre: 'Mala', per100: { k: 1, p: 0, c: 0, g: 0 }, receta: { ingredientes: [] } }), /receta no es válida/);
  const datos2 = { ...datos, pesoFinal: 200 };
  const e = await api.foods.updateCustom(f.id, recetaComoAlimento(datos2, calcularReceta(datos2)));
  assert.equal(e.receta.pesoFinal, 200);
  assert.equal(e.per100.k, 180);
  const dump = await api.backup.exportJson();
  const b = createLocalApi({ storage: memStorage(), loadSeed: async () => [] });
  await b.backup.importJson(dump);
  assert.equal((await b.foods.byId(f.id)).receta.pesoFinal, 200);
  dump.data.foods[0].receta = { ingredientes: 'x' };
  await assert.rejects(b.backup.importJson(dump), /no es un respaldo/);
});
