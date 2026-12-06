import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLocalApi, validarPeso, validarMedida, fechaValida } from '../../src/lib/local.js';

const memStorage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
const nueva = (storage = memStorage()) => createLocalApi({ storage, loadSeed: async () => [] });

test('fechaValida rechaza formatos y fechas imposibles', () => {
  assert.ok(fechaValida('2026-12-05'));
  assert.ok(fechaValida('2024-02-29'));
  for (const f of ['2026-02-30', '2025-02-29', '2026-13-01', '26-12-05', '2026-1-5', '', null, undefined, 20261205, '1800-01-01']) assert.equal(fechaValida(f), false, String(f));
});

test('pesos: guarda, lista ordenado, un registro por día y el último gana', async () => {
  const api = nueva();
  assert.deepEqual(await api.weights.list(), []);
  await api.weights.upsert({ fecha: '2026-12-03', kg: 80.5 });
  await api.weights.upsert({ fecha: '2026-12-01', kg: 81, nota: '  en ayunas ' });
  await api.weights.upsert({ fecha: '2026-12-03', kg: 79.8 });
  const l = await api.weights.list();
  assert.deepEqual(l, [{ fecha: '2026-12-01', kg: 81, nota: 'en ayunas' }, { fecha: '2026-12-03', kg: 79.8 }]);
  assert.deepEqual((await api.weights.list('2026-12-02')).map((w) => w.fecha), ['2026-12-03']);
  assert.deepEqual((await api.weights.list(undefined, '2026-12-02')).map((w) => w.fecha), ['2026-12-01']);
  assert.deepEqual((await api.weights.list('2026-12-01', '2026-12-03')).length, 2);
});

test('pesos: validación de fecha, rango de kg y nota', async () => {
  const api = nueva();
  const malos = [null, 'x', {}, { fecha: '2026-12-01' }, { fecha: '2026-12-01', kg: 29.9 }, { fecha: '2026-12-01', kg: 400.1 }, { fecha: '2026-12-01', kg: '80' },
    { fecha: '2026-12-01', kg: NaN }, { fecha: '2026-12-01', kg: Infinity }, { fecha: 'hoy', kg: 80 }, { fecha: '2026-02-31', kg: 80 },
    { fecha: '2026-12-01', kg: 80, nota: 5 }, { fecha: '2026-12-01', kg: 80, nota: 'x'.repeat(201) }];
  for (const m of malos) await assert.rejects(api.weights.upsert(m), Error, JSON.stringify(m));
  assert.deepEqual(await api.weights.list(), []);
  await api.weights.upsert({ fecha: '2026-12-01', kg: 30 });
  await api.weights.upsert({ fecha: '2026-12-02', kg: 400 });
  assert.equal((await api.weights.upsert({ fecha: '2026-12-03', kg: 80, nota: '' })).nota, undefined);
  assert.equal((await api.weights.upsert({ fecha: '2026-12-04', kg: 80, nota: 'x'.repeat(200) })).nota.length, 200);
});

test('pesos: remove borra por fecha y es idempotente', async () => {
  const api = nueva();
  await api.weights.upsert({ fecha: '2026-12-01', kg: 80 });
  await api.weights.remove('2026-12-01');
  await api.weights.remove('2026-12-01');
  assert.deepEqual(await api.weights.list(), []);
});

test('pesos persisten entre instancias y no comparten referencias', async () => {
  const storage = memStorage();
  const a = nueva(storage);
  const r = await a.weights.upsert({ fecha: '2026-12-01', kg: 80 });
  r.kg = 1;
  (await a.weights.list())[0].kg = 2;
  assert.equal((await nueva(storage).weights.list())[0].kg, 80);
});

test('medidas: guarda, valida rangos, al menos una medida y un registro por día', async () => {
  const api = nueva();
  const r = await api.measures.upsert({ fecha: '2026-12-01', cintura: 90.04, cuello: 38 });
  assert.deepEqual(r, { fecha: '2026-12-01', cintura: 90, cuello: 38 });
  await api.measures.upsert({ fecha: '2026-12-01', cintura: 89, cadera: '', pecho: null });
  assert.deepEqual(await api.measures.list(), [{ fecha: '2026-12-01', cintura: 89 }]);
  const malos = [null, {}, { fecha: '2026-12-01' }, { fecha: '2026-12-01', cintura: 9.9 }, { fecha: '2026-12-01', brazo: 300.1 }, { fecha: '2026-12-01', muslo: '50' },
    { fecha: 'x', cintura: 90 }, { fecha: '2026-12-01', cintura: NaN }];
  for (const m of malos) await assert.rejects(api.measures.upsert(m), Error, JSON.stringify(m));
  await api.measures.upsert({ fecha: '2026-11-30', cintura: 10, cadera: 300, pecho: 100, brazo: 35, muslo: 55, cuello: 38 });
  assert.deepEqual((await api.measures.list()).map((m) => m.fecha), ['2026-11-30', '2026-12-01']);
  await api.measures.remove('2026-11-30');
  assert.equal((await api.measures.list()).length, 1);
});

test('validarPeso y validarMedida son puras', () => {
  assert.deepEqual(validarPeso({ fecha: '2026-12-01', kg: 80.123 }), { fecha: '2026-12-01', kg: 80.12 });
  assert.throws(() => validarMedida({ fecha: '2026-12-01' }), /al menos una/);
});

test('respaldo: pesos y medidas viajan en exportar e importar', async () => {
  const a = nueva();
  await a.weights.upsert({ fecha: '2026-12-01', kg: 80, nota: 'x' });
  await a.measures.upsert({ fecha: '2026-12-01', cintura: 90 });
  const dump = await a.backup.exportJson();
  assert.deepEqual(dump.data.weights, [{ fecha: '2026-12-01', kg: 80, nota: 'x' }]);
  assert.deepEqual(dump.data.measures, [{ fecha: '2026-12-01', cintura: 90 }]);
  const b = nueva();
  const r = await b.backup.importJson(JSON.parse(JSON.stringify(dump)));
  assert.equal(r.pesos, 1);
  assert.equal(r.medidas, 1);
  assert.deepEqual((await b.backup.exportJson()).data, dump.data);
});

test('respaldo antiguo sin pesos ni medidas se importa con listas vacías', async () => {
  const api = nueva();
  await api.weights.upsert({ fecha: '2026-12-01', kg: 80 });
  const r = await api.backup.importJson({ app: 'forja', v: 1, data: { diary: [] } });
  assert.equal(r.pesos, 0);
  assert.deepEqual(await api.weights.list(), []);
  assert.deepEqual(await api.measures.list(), []);
});

test('respaldo: rechaza pesos y medidas inválidos sin tocar los datos', async () => {
  const api = nueva();
  await api.weights.upsert({ fecha: '2026-12-01', kg: 80 });
  const imp = (data) => api.backup.importJson({ app: 'forja', v: 1, data });
  const msg = /Este archivo no es un respaldo de Forja\./;
  await assert.rejects(imp({ weights: 'x' }), msg);
  await assert.rejects(imp({ weights: {} }), msg);
  await assert.rejects(imp({ weights: [{ fecha: '2026-12-01', kg: 5 }] }), msg);
  await assert.rejects(imp({ weights: [{ fecha: 'mal', kg: 80 }] }), msg);
  await assert.rejects(imp({ weights: [null] }), msg);
  await assert.rejects(imp({ measures: [{ fecha: '2026-12-01', cintura: 1000 }] }), msg);
  await assert.rejects(imp({ measures: [{ fecha: '2026-12-01' }] }), msg);
  await assert.rejects(imp({ measures: 3 }), msg);
  assert.deepEqual(await api.weights.list(), [{ fecha: '2026-12-01', kg: 80 }]);
});

test('respaldo: deduplica por fecha, ordena y descarta claves peligrosas', async () => {
  const api = nueva();
  await api.backup.importJson({ app: 'forja', v: 1, data: { weights: [{ fecha: '2026-12-03', kg: 80 }, { fecha: '2026-12-01', kg: 82 }, { fecha: '2026-12-03', kg: 79, __proto__: { x: 1 } }] } });
  assert.deepEqual(await api.weights.list(), [{ fecha: '2026-12-01', kg: 82 }, { fecha: '2026-12-03', kg: 79 }]);
});

test('respaldo: límite de filas de pesos', async () => {
  const api = nueva();
  const muchas = Array.from({ length: 20001 }, (_, i) => ({ fecha: `2026-12-01`, kg: 80 + (i % 2) }));
  await assert.rejects(api.backup.importJson({ app: 'forja', v: 1, data: { weights: muchas } }), /demasiado grande/);
});

test('el perfil acepta el ajuste de mantenimiento manual y las fechas de metas', async () => {
  const api = nueva();
  await api.profile.save({ nombre: 'Demo' });
  await api.profile.save({ mantenimientoManual: { kcal: 2500, fecha: '2026-12-05' }, metas_fecha: '2026-12-05' });
  const p = await api.profile.get();
  assert.equal(p.mantenimientoManual.kcal, 2500);
  assert.equal(p.nombre, 'Demo');
  const dump = await api.backup.exportJson();
  assert.equal(dump.data.profile.mantenimientoManual.kcal, 2500);
});
