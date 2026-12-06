import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLocalApi, withIds, slug } from '../../src/lib/local.js';

const memStorage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
const seed = [{ nombre: 'Arroz blanco', per100: { k: 360, p: 7, c: 79, g: 0.6 } }, { nombre: 'Arroz blanco', per100: { k: 1, p: 0, c: 0, g: 0 } }, { nombre: 'Atún en lata' }];

test('slug quita tildes y símbolos', () => assert.equal(slug('Atún en lata (agua)'), 'atun-en-lata-agua'));

test('withIds asigna ids estables y únicos', () => {
  const ids = withIds(seed).map((f) => f.id);
  assert.deepEqual(ids, ['arroz-blanco', 'arroz-blanco-2', 'atun-en-lata']);
  assert.deepEqual(withIds(seed).map((f) => f.id), ids);
});

test('siempre hay sesión local y no pide login', async () => {
  const api = createLocalApi({ storage: memStorage(), loadSeed: async () => seed });
  const s = await api.auth.session();
  assert.equal(s.user.id, 'local');
});

test('perfil se guarda y persiste entre instancias', async () => {
  const storage = memStorage();
  const a = createLocalApi({ storage, loadSeed: async () => seed });
  assert.equal(await a.profile.get(), null);
  await a.profile.save({ nombre: 'Demo', peso_ini: 112 });
  await a.profile.save({ peso_meta: 95 });
  const b = createLocalApi({ storage, loadSeed: async () => seed });
  const p = await b.profile.get();
  assert.equal(p.nombre, 'Demo'); assert.equal(p.peso_ini, 112); assert.equal(p.peso_meta, 95);
});

test('diario: agrega, lista por fecha, rango y borra', async () => {
  const api = createLocalApi({ storage: memStorage(), loadSeed: async () => seed });
  const e1 = await api.diary.add({ fecha: '2026-12-05', comida: 'cena', nombre: 'Arroz', k: 300 });
  await api.diary.add({ fecha: '2026-12-04', comida: 'almuerzo', nombre: 'Pollo', k: 200 });
  assert.equal((await api.diary.list('2026-12-05')).length, 1);
  assert.deepEqual((await api.diary.range('2026-12-04', '2026-12-05')).map((e) => e.fecha), ['2026-12-04', '2026-12-05']);
  await api.diary.remove(e1.id);
  assert.equal((await api.diary.list('2026-12-05')).length, 0);
});

test('ids de diario no se repiten dentro del mismo milisegundo', async () => {
  const api = createLocalApi({ storage: memStorage(), loadSeed: async () => seed, now: () => new Date('2026-12-05T12:00:00Z') });
  const a = await api.diary.add({ fecha: '2026-12-05' });
  const b = await api.diary.add({ fecha: '2026-12-05' });
  assert.notEqual(a.id, b.id);
});

test('agua: 0 por defecto y se guarda por día', async () => {
  const api = createLocalApi({ storage: memStorage(), loadSeed: async () => seed });
  assert.equal(await api.water.get('2026-12-05'), 0);
  await api.water.set('2026-12-05', 5);
  assert.equal(await api.water.get('2026-12-05'), 5);
  assert.equal(await api.water.get('2026-12-06'), 0);
});

test('catálogo y byId', async () => {
  const api = createLocalApi({ storage: memStorage(), loadSeed: async () => seed });
  assert.equal((await api.foods.catalog()).length, 3);
  assert.equal((await api.foods.byId('atun-en-lata')).nombre, 'Atún en lata');
  assert.equal(await api.foods.byId('nope'), null);
});

test('sin storage (modo privado) funciona en memoria', async () => {
  const api = createLocalApi({ storage: null, loadSeed: async () => seed });
  await api.profile.save({ nombre: 'X' });
  assert.equal((await api.profile.get()).nombre, 'X');
});
