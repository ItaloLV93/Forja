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

const mk = (storage = memStorage()) => createLocalApi({ storage, loadSeed: async () => seed, now: () => new Date('2026-12-05T12:00:00Z') });
const comida = { nombre: 'Pan de campo', per100: { k: 250, p: 8, c: 50, g: 2 } };

test('alimentos propios: crea con valores por defecto e ids únicos', async () => {
  const api = mk();
  const a = await api.foods.createCustom(comida);
  const b = await api.foods.createCustom(comida);
  const c = await api.foods.createCustom(comida);
  assert.deepEqual([a.id, b.id, c.id], ['c-pan-de-campo', 'c-pan-de-campo-2', 'c-pan-de-campo-3']);
  assert.equal(a.visibilidad, 'privado'); assert.equal(a.fuente, 'Propio'); assert.equal(a.verificado, false);
  assert.equal(a.marca, null); assert.equal(a.barcode, null); assert.equal(a.rend, null); assert.equal(a.listo, false);
  assert.deepEqual(a.variantes, []); assert.deepEqual(a.porciones, []); assert.equal(a.seccion_compra, 'almacen');
});

test('alimentos propios: validaciones en español', async () => {
  const api = mk();
  await assert.rejects(api.foods.createCustom({ ...comida, nombre: '  ' }), /nombre/);
  await assert.rejects(api.foods.createCustom({ ...comida, nombre: 'x'.repeat(81) }), /80/);
  await assert.rejects(api.foods.createCustom({ nombre: 'A' }), /100 g/);
  await assert.rejects(api.foods.createCustom({ nombre: 'A', per100: { k: 901, p: 0, c: 0, g: 0 } }), /entre 0 y 900/);
  await assert.rejects(api.foods.createCustom({ nombre: 'A', per100: { k: 1, p: -1, c: 0, g: 0 } }), /entre 0 y 900/);
  await assert.rejects(api.foods.createCustom({ nombre: 'A', per100: { k: 1, p: 'x', c: 0, g: 0 } }), /número/);
  assert.equal((await api.foods.catalog()).length, 3);
});

test('alimentos propios: catalog, byId, update, remove y diario intacto', async () => {
  const api = mk();
  const f = await api.foods.createCustom(comida);
  assert.equal((await api.foods.catalog()).length, 4);
  assert.equal((await api.foods.byId(f.id)).nombre, 'Pan de campo');
  const u = await api.foods.updateCustom(f.id, { nombre: 'Pan integral', per100: { k: 240, p: 9, c: 45, g: 3 }, id: 'c-hack', fuente: 'USDA' });
  assert.equal(u.nombre, 'Pan integral'); assert.equal(u.id, f.id); assert.equal(u.fuente, 'Propio');
  await assert.rejects(api.foods.updateCustom(f.id, { nombre: '' }), /nombre/);
  await assert.rejects(api.foods.updateCustom('arroz-blanco', { nombre: 'X' }), /propios/);
  await assert.rejects(api.foods.removeCustom('arroz-blanco'), /propios/);
  await api.diary.add({ fecha: '2026-12-05', food_id: f.id, nombre: 'Pan integral', macros: { k: 240 } });
  await api.foods.toggleFavorito(f.id);
  await api.foods.removeCustom(f.id);
  assert.equal(await api.foods.byId(f.id), null);
  assert.equal((await api.diary.list('2026-12-05')).length, 1);
  assert.deepEqual(await api.foods.favoritos(), []);
});

test('favoritos: alterna y persiste', async () => {
  const storage = memStorage();
  const api = mk(storage);
  assert.deepEqual(await api.foods.favoritos(), []);
  assert.equal(await api.foods.toggleFavorito('atun-en-lata'), true);
  assert.deepEqual(await mk(storage).foods.favoritos(), ['atun-en-lata']);
  assert.equal(await api.foods.toggleFavorito('atun-en-lata'), false);
  assert.deepEqual(await api.foods.favoritos(), []);
});

test('diary.update: solo claves permitidas y error si no existe', async () => {
  const api = mk();
  const e = await api.diary.add({ fecha: '2026-12-05', comida: 'cena', nombre: 'Arroz', gramos: 100, macros: { k: 1 } });
  const u = await api.diary.update(e.id, { gramos: 150, comida: 'almuerzo', nombre: 'Hack', id: 'zz', user_id: 'otro' });
  assert.equal(u.gramos, 150); assert.equal(u.comida, 'almuerzo'); assert.equal(u.nombre, 'Arroz'); assert.equal(u.id, e.id); assert.equal(u.user_id, 'local');
  assert.equal((await api.diary.list('2026-12-05'))[0].gramos, 150);
  await assert.rejects(api.diary.update('nope', { gramos: 1 }), /No encontramos/);
});

test('respaldo: exportar e importar ida y vuelta', async () => {
  const a = mk();
  await a.profile.save({ nombre: 'Demo' });
  await a.diary.add({ fecha: '2026-12-05', nombre: 'Arroz' });
  await a.water.set('2026-12-05', 4);
  const f = await a.foods.createCustom(comida);
  await a.foods.toggleFavorito(f.id);
  const dump = await a.backup.exportJson();
  assert.equal(dump.app, 'forja'); assert.equal(dump.v, 1); assert.equal(dump.at, '2026-12-05T12:00:00.000Z');
  const b = mk();
  const resumen = await b.backup.importJson(JSON.parse(JSON.stringify(dump)));
  assert.deepEqual(resumen, { diario: 1, alimentos: 1, pesos: 0, medidas: 0 });
  assert.deepEqual((await b.backup.exportJson()).data, dump.data);
  assert.equal((await b.profile.get()).nombre, 'Demo');
  assert.equal(await b.water.get('2026-12-05'), 4);
  const d2 = await b.diary.add({ fecha: '2026-12-05' });
  assert.ok(d2.id);
});

test('respaldo: importar reemplaza el almacén y descarta claves desconocidas', async () => {
  const api = mk();
  await api.diary.add({ fecha: '2026-12-01', nombre: 'Viejo' });
  await api.backup.importJson({ app: 'forja', v: 1, data: { diary: [], extra: 1 } });
  assert.equal((await api.diary.range('2000-01-01', '2100-01-01')).length, 0);
  assert.equal(Object.hasOwn((await api.backup.exportJson()).data, 'extra'), false);
});

test('respaldo: rechaza archivos inválidos', async () => {
  const api = mk();
  await api.diary.add({ fecha: '2026-12-01', nombre: 'Queda' });
  const malos = [null, 'x', [], {}, { app: 'otra', v: 1, data: {} }, { app: 'forja', v: 2, data: {} }, { app: 'forja', v: 1 },
    { app: 'forja', v: 1, data: { diary: 'x' } }, { app: 'forja', v: 1, data: { diary: [1] } }, { app: 'forja', v: 1, data: { foods: [{ id: 'arroz', nombre: 'x', per100: {} }] } },
    { app: 'forja', v: 1, data: { favs: [1] } }, { app: 'forja', v: 1, data: { water: { a: 'x' } } }, { app: 'forja', v: 1, data: { profile: 5 } }];
  for (const m of malos) await assert.rejects(api.backup.importJson(m), /Este archivo no es un respaldo de Forja\./);
  const grande = { app: 'forja', v: 1, data: { profile: { x: 'a'.repeat(9 * 1024 * 1024) } } };
  await assert.rejects(api.backup.importJson(grande), /demasiado grande/);
  assert.equal((await api.diary.range('2026-12-01', '2026-12-01')).length, 1);
});

test('respaldo: ignora __proto__ y no contamina prototipos', async () => {
  const api = mk();
  const obj = JSON.parse('{"app":"forja","v":1,"data":{"profile":{"nombre":"A","__proto__":{"polluted":1}},"__proto__":{"polluted":2}}}');
  await api.backup.importJson(obj);
  assert.equal({}.polluted, undefined);
  const p = await api.profile.get();
  assert.equal(p.nombre, 'A');
  assert.equal(Object.hasOwn(p, '__proto__'), false);
});

test('compatibilidad: almacén viejo sin campos nuevos sigue funcionando', async () => {
  const storage = memStorage();
  storage.setItem('forja:local:v1', JSON.stringify({ profile: { nombre: 'Viejo', id: 'local' }, diary: [{ id: 'l1', fecha: '2026-12-01', created_at: '2026-12-01T10:00:00Z', nombre: 'X' }], water: { '2026-12-01': 2 }, seq: 1 }));
  const api = mk(storage);
  assert.equal((await api.foods.catalog()).length, 3);
  assert.deepEqual(await api.foods.favoritos(), []);
  const f = await api.foods.createCustom(comida);
  assert.equal(f.id, 'c-pan-de-campo');
  const dump = await api.backup.exportJson();
  assert.equal(dump.data.diary.length, 1); assert.deepEqual(dump.data.favs, []);
  assert.equal((await api.profile.get()).nombre, 'Viejo');
});

test('codigo de barras: se guarda, se edita, se valida y viaja en el respaldo', async () => {
  const api = mk();
  const f = await api.foods.createCustom({ ...comida, codigo: '7802800000005' });
  assert.equal(f.codigo, '7802800000005');
  assert.equal((await api.foods.catalog()).find((x) => x.id === f.id).codigo, '7802800000005');
  const sin = await api.foods.createCustom({ ...comida, nombre: 'Sin código' });
  assert.equal(sin.codigo, undefined);
  for (const malo of ['abc', '123456789012345', '', 7802800000005]) {
    await assert.rejects(api.foods.createCustom({ ...comida, codigo: malo }), /código de barras no es válido/);
  }
  const upd = await api.foods.updateCustom(f.id, { codigo: '12345670' });
  assert.equal(upd.codigo, '12345670');
  await assert.rejects(api.foods.updateCustom(f.id, { codigo: 'x' }), /código de barras/);
  const dump = await api.backup.exportJson();
  const otro = mk();
  await otro.backup.importJson(dump);
  assert.equal((await otro.foods.catalog()).find((x) => x.id === f.id).codigo, '12345670');
  const malo = JSON.parse(JSON.stringify(dump));
  malo.data.foods[0].codigo = 'zzz';
  await assert.rejects(mk().backup.importJson(malo), /no es un respaldo de Forja/);
});

test('alimento propio con marca, origen y envase: se validan y se guardan', async () => {
  const api = createLocalApi({ storage: memStorage(), loadSeed: async () => seed });
  const f = await api.foods.createCustom({ nombre: 'Queso Ranco', marca: 'Colún', origen: 'openfoodfacts', envase_g: 250, codigo: '7801234000011', listo: true, per100: { k: 330, p: 22, c: 1.5, g: 26 } });
  assert.equal(f.marca, 'Colún'); assert.equal(f.origen, 'openfoodfacts'); assert.equal(f.envase_g, 250);
  await assert.rejects(() => api.foods.createCustom({ nombre: 'X', marca: 'M'.repeat(41), per100: { k: 1, p: 0, c: 0, g: 0 } }), /marca/);
  await assert.rejects(() => api.foods.createCustom({ nombre: 'X', envase_g: 0, per100: { k: 1, p: 0, c: 0, g: 0 } }), /envase/);
  await assert.rejects(() => api.foods.createCustom({ nombre: 'X', marca: 5, per100: { k: 1, p: 0, c: 0, g: 0 } }), /marca/);
});
