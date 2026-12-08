import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLocalApi, validarItemPlan, MAX_DIAS_PLAN, MAX_ITEMS_COMIDA } from '../../src/lib/local.js';
import { diaHtml, propuestaHtml, listaHtml, rangoSemana } from '../../src/ui/plan.js';
import { entryMacros } from '../../src/lib/cooking.js';

const memStorage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
const SEED = [
  { nombre: 'Pollo', categoria: 'ave', per100: { k: 120, p: 22, c: 0, g: 3 }, seccion_compra: 'carniceria', rend: null, listo: false },
  { nombre: 'Arroz', categoria: 'cereal', per100: { k: 360, p: 7, c: 79, g: 1 }, seccion_compra: 'almacen', rend: 2.6, listo: false },
];
const nueva = (storage = memStorage()) => createLocalApi({ storage, loadSeed: async () => structuredClone(SEED), now: () => new Date('2026-12-05T12:00:00Z') });
const item = (extra = {}) => ({ food_id: 'pollo', nombre: 'Pollo', gramos: 150, estado: 'crudo', ...extra });
const MAL = '"><img src=x onerror=alert(1)>';

test('plan: set, get por rango y orden; reemplaza la comida', async () => {
  const api = nueva();
  assert.deepEqual(await api.plan.get('2026-12-01', '2026-12-31'), {});
  await api.plan.set('2026-12-08', 'almuerzo', [item(), item({ food_id: 'arroz', nombre: 'Arroz', gramos: 80, metodo: 'hervido' })]);
  await api.plan.set('2026-12-09', 'once', [item({ gramos: 50 })]);
  await api.plan.set('2026-12-08', 'cena', [item({ gramos: 100.04 })]);
  const p = await api.plan.get('2026-12-08', '2026-12-08');
  assert.deepEqual(Object.keys(p), ['2026-12-08']);
  assert.deepEqual(Object.keys(p['2026-12-08']).sort(), ['almuerzo', 'cena']);
  assert.equal(p['2026-12-08'].cena[0].gramos, 100);
  assert.equal(Object.keys(await api.plan.get('2026-12-08', '2026-12-09')).length, 2);
  assert.equal(Object.keys(await api.plan.get('2026-12-09')).length, 1); // sin hasta
  await api.plan.set('2026-12-08', 'almuerzo', [item({ gramos: 10 })]);
  assert.equal((await api.plan.get('2026-12-08', '2026-12-08'))['2026-12-08'].almuerzo.length, 1);
});

test('plan: persiste entre instancias y devuelve copias', async () => {
  const storage = memStorage();
  const a = nueva(storage);
  await a.plan.set('2026-12-08', 'desayuno', [item()]);
  const copia = await a.plan.get('2026-12-08', '2026-12-08');
  copia['2026-12-08'].desayuno[0].gramos = 1;
  const b = nueva(storage);
  assert.equal((await b.plan.get('2026-12-08', '2026-12-08'))['2026-12-08'].desayuno[0].gramos, 150);
});

test('plan: items vacíos borran la comida y el día vacío desaparece', async () => {
  const api = nueva();
  await api.plan.set('2026-12-08', 'almuerzo', [item()]);
  await api.plan.set('2026-12-08', 'almuerzo', []);
  assert.deepEqual(await api.plan.get(), {});
  assert.equal(Object.hasOwn((await api.backup.exportJson()).data.plan, '2026-12-08'), false);
});

test('plan: valida fecha, comida, ítems y límites', async () => {
  const api = nueva();
  await assert.rejects(api.plan.set('2026-02-31', 'almuerzo', [item()]), /fecha/);
  await assert.rejects(api.plan.set('hoy', 'almuerzo', [item()]), /fecha/);
  await assert.rejects(api.plan.set('2026-12-08', 'merienda', [item()]), /comida/);
  await assert.rejects(api.plan.set('2026-12-08', '__proto__', [item()]), /comida/);
  await assert.rejects(api.plan.set('2026-12-08', 'almuerzo', 'x'), /ítems/);
  const malos = [null, 5, [], {}, item({ food_id: '' }), item({ food_id: 7 }), item({ food_id: 'x'.repeat(81) }), item({ nombre: '' }), item({ nombre: 'x'.repeat(81) }), item({ nombre: 3 }),
    item({ gramos: 0 }), item({ gramos: -5 }), item({ gramos: 5001 }), item({ gramos: '100' }), item({ gramos: NaN }), item({ gramos: Infinity }),
    item({ estado: 'asado' }), item({ metodo: 5 }), item({ metodo: 'Plancha!' }), item({ aceite: 'litro' })];
  for (const m of malos) await assert.rejects(api.plan.set('2026-12-08', 'almuerzo', [m]), Error, JSON.stringify(m));
  await assert.rejects(api.plan.set('2026-12-08', 'almuerzo', Array.from({ length: MAX_ITEMS_COMIDA + 1 }, () => item())), /hasta/);
  assert.deepEqual(await api.plan.get(), {});
  await api.plan.set('2026-12-08', 'almuerzo', Array.from({ length: MAX_ITEMS_COMIDA }, () => item({ gramos: 5000 })));
  assert.equal((await api.plan.get())['2026-12-08'].almuerzo.length, MAX_ITEMS_COMIDA);
});

test('validarItemPlan normaliza: estado por defecto, método crudo se omite, texto recortado', () => {
  assert.deepEqual(validarItemPlan({ food_id: 'a', nombre: ' Pollo ', gramos: 100 }), { food_id: 'a', nombre: 'Pollo', gramos: 100, estado: 'crudo' });
  assert.deepEqual(validarItemPlan({ food_id: 'a', nombre: 'P', gramos: 100, estado: 'cocido', metodo: 'crudo', aceite: 'nada' }), { food_id: 'a', nombre: 'P', gramos: 100, estado: 'cocido' });
  assert.deepEqual(validarItemPlan({ food_id: 'a', nombre: 'P', gramos: 100, metodo: 'apanado_frito', aceite: 'cda', extra: 1 }), { food_id: 'a', nombre: 'P', gramos: 100, estado: 'crudo', metodo: 'apanado_frito', aceite: 'cda' });
});

test('plan: límite de días guardados', async () => {
  const api = nueva();
  const data = { app: 'forja', v: 1, data: { plan: {} } };
  for (let i = 0; i < MAX_DIAS_PLAN; i++) data.data.plan[new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10)] = { almuerzo: [item()] };
  await api.backup.importJson(data);
  await assert.rejects(api.plan.set('2100-01-01', 'cena', [item()]), /demasiados/);
  await api.plan.set('2026-01-01', 'cena', [item()]); // un día existente sí se puede editar
  await assert.rejects(api.plan.copiarDia('2026-01-01', '2100-01-01'), /demasiados/);
});

test('plan.clear borra una comida o el día completo y es idempotente', async () => {
  const api = nueva();
  await api.plan.set('2026-12-08', 'almuerzo', [item()]);
  await api.plan.set('2026-12-08', 'cena', [item()]);
  await api.plan.clear('2026-12-08', 'almuerzo');
  assert.deepEqual(Object.keys((await api.plan.get())['2026-12-08']), ['cena']);
  await api.plan.clear('2026-12-08', 'cena');
  assert.deepEqual(await api.plan.get(), {});
  await api.plan.set('2026-12-08', 'almuerzo', [item()]);
  await api.plan.set('2026-12-08', 'snack', [item()]);
  await api.plan.clear('2026-12-08');
  await api.plan.clear('2026-12-08');
  await api.plan.clear('2026-12-20', 'cena');
  assert.deepEqual(await api.plan.get(), {});
  await assert.rejects(api.plan.clear('malo'), /fecha/);
  await assert.rejects(api.plan.clear('2026-12-08', 'x'), /comida/);
});

test('plan.copiarDia copia (reemplazando), no comparte referencias y exige origen con datos', async () => {
  const api = nueva();
  await assert.rejects(api.plan.copiarDia('2026-12-08', '2026-12-09'), /origen/);
  await api.plan.set('2026-12-08', 'almuerzo', [item()]);
  await api.plan.set('2026-12-09', 'cena', [item({ gramos: 10 })]);
  await api.plan.copiarDia('2026-12-08', '2026-12-09');
  const p = await api.plan.get('2026-12-08', '2026-12-09');
  assert.deepEqual(p['2026-12-09'], p['2026-12-08']);
  assert.equal(p['2026-12-09'].cena, undefined);
  await api.plan.set('2026-12-09', 'almuerzo', [item({ gramos: 999 })]);
  assert.equal((await api.plan.get('2026-12-08', '2026-12-08'))['2026-12-08'].almuerzo[0].gramos, 150);
  assert.deepEqual(await api.plan.copiarDia('2026-12-08', '2026-12-08'), p['2026-12-08']);
  await assert.rejects(api.plan.copiarDia('x', '2026-12-09'), /fecha/);
});

test('plan.aplicarAlDiario agrega entradas equivalentes a las de Comer y la once queda como snack', async () => {
  const api = nueva();
  await api.plan.set('2026-12-08', 'almuerzo', [item({ gramos: 200, metodo: 'plancha' }), item({ food_id: 'arroz', nombre: 'Arroz', gramos: 300, estado: 'cocido', metodo: 'hervido' })]);
  await api.plan.set('2026-12-08', 'once', [item({ gramos: 50 }), item({ food_id: 'ya-no-existe', nombre: 'Fantasma' })]);
  const r = await api.plan.aplicarAlDiario('2026-12-08');
  assert.deepEqual(r, { agregadas: 3, omitidas: 1 });
  const d = await api.diary.list('2026-12-08');
  assert.deepEqual(d.map((e) => e.comida).sort(), ['almuerzo', 'almuerzo', 'snack']);
  const pollo = d.find((e) => e.food_id === 'pollo' && e.comida === 'almuerzo');
  const esperado = entryMacros({ food: (await api.foods.byId('pollo')), metodo: 'plancha', pesadoComo: 'crudo', gramos: 200 });
  assert.deepEqual(pollo.macros, { k: esperado.k, p: esperado.p, c: esperado.c, g: esperado.g });
  assert.equal(pollo.metodo, 'plancha');
  assert.equal(pollo.pesado_como, 'crudo');
  assert.equal(pollo.aceite, 'nada');
  const arroz = d.find((e) => e.food_id === 'arroz');
  assert.equal(arroz.pesado_como, 'preparado');
  assert.ok(pollo.id && pollo.created_at && pollo.user_id);
  // el plan no se borra al pasarlo
  assert.equal((await api.plan.get('2026-12-08', '2026-12-08'))['2026-12-08'].almuerzo.length, 2);
});

test('plan.aplicarAlDiario por comida, sin datos y con parámetros inválidos', async () => {
  const api = nueva();
  assert.deepEqual(await api.plan.aplicarAlDiario('2026-12-08'), { agregadas: 0, omitidas: 0 });
  await api.plan.set('2026-12-08', 'almuerzo', [item()]);
  await api.plan.set('2026-12-08', 'cena', [item()]);
  assert.equal((await api.plan.aplicarAlDiario('2026-12-08', 'cena')).agregadas, 1);
  assert.deepEqual((await api.diary.list('2026-12-08')).map((e) => e.comida), ['cena']);
  await assert.rejects(api.plan.aplicarAlDiario('2026-12-08', 'once2'), /comida/);
  await assert.rejects(api.plan.aplicarAlDiario('x'), /fecha/);
});

test('shopping: marcas persistentes, idempotentes y validadas', async () => {
  const storage = memStorage();
  const a = nueva(storage);
  assert.deepEqual(await a.shopping.getChecks(), {});
  assert.equal(await a.shopping.setCheck('2026-12-07|pollo', true), true);
  await a.shopping.setCheck('2026-12-07|pollo', true);
  await a.shopping.setCheck('2026-12-07|arroz', true);
  await a.shopping.setCheck('2026-12-07|arroz', false);
  await a.shopping.setCheck('2026-12-07|nunca', false);
  assert.deepEqual(await nueva(storage).shopping.getChecks(), { '2026-12-07|pollo': true });
  for (const k of ['', null, 5, '__proto__', 'constructor', 'prototype', 'x'.repeat(161)]) await assert.rejects(a.shopping.setCheck(k, true), /marca/, String(k));
  assert.equal({}.polluted, undefined);
});

test('shopping: precios por kg, redondeo, borrado con 0 o null y validación', async () => {
  const storage = memStorage();
  const a = nueva(storage);
  assert.deepEqual(await a.shopping.getPrecios(), {});
  assert.equal(await a.shopping.setPrecio('pollo', 5990.4), 5990);
  await a.shopping.setPrecio('arroz', 1800);
  await a.shopping.setPrecio('arroz', 0);
  await a.shopping.setPrecio('pollo', 6100);
  assert.deepEqual(await nueva(storage).shopping.getPrecios(), { pollo: 6100 });
  await a.shopping.setPrecio('pollo', null);
  assert.deepEqual(await a.shopping.getPrecios(), {});
  for (const v of [-1, '5', NaN, Infinity, 1000001]) await assert.rejects(a.shopping.setPrecio('pollo', v), /precio/, String(v));
  await assert.rejects(a.shopping.setPrecio('__proto__', 5), /alimento/);
  await assert.rejects(a.shopping.setPrecio('', 5), /alimento/);
});

test('respaldo: plan y compras viajan en exportar/importar y los respaldos viejos siguen funcionando', async () => {
  const a = nueva();
  await a.plan.set('2026-12-08', 'almuerzo', [item({ metodo: 'plancha', aceite: 'cdta' })]);
  await a.shopping.setCheck('2026-12-07|pollo', true);
  await a.shopping.setPrecio('pollo', 5990);
  const dump = await a.backup.exportJson();
  assert.deepEqual(Object.keys(dump.data.plan), ['2026-12-08']);
  assert.deepEqual(dump.data.compras, { checks: { '2026-12-07|pollo': true }, precios: { pollo: 5990 } });
  const b = nueva();
  await b.backup.importJson(JSON.parse(JSON.stringify(dump)));
  assert.deepEqual((await b.backup.exportJson()).data, dump.data);
  assert.equal((await b.plan.get())['2026-12-08'].almuerzo[0].aceite, 'cdta');
  // un respaldo anterior a E5 no trae plan ni compras: quedan vacíos
  await b.backup.importJson({ app: 'forja', v: 1, data: { diary: [] } });
  assert.deepEqual(await b.plan.get(), {});
  assert.deepEqual(await b.shopping.getChecks(), {});
});

test('respaldo: rechaza plan y compras inválidos sin tocar los datos', async () => {
  const api = nueva();
  await api.plan.set('2026-12-08', 'almuerzo', [item()]);
  const imp = (data) => api.backup.importJson({ app: 'forja', v: 1, data });
  const dia = (x) => ({ '2026-12-08': x });
  const malos = [{ plan: [] }, { plan: 'x' }, { plan: { hoy: {} } }, { plan: dia([]) }, { plan: dia({ merienda: [item()] }) }, { plan: dia({ almuerzo: 'x' }) },
    { plan: dia({ almuerzo: [item({ gramos: 0 })] }) }, { plan: dia({ almuerzo: [{ food_id: 1 }] }) }, { plan: dia({ almuerzo: [item({ estado: 'x' })] }) },
    { compras: [] }, { compras: 'x' }, { compras: { checks: [] } }, { compras: { checks: { a: 'si' } } }, { compras: { precios: { a: 'x' } } }, { compras: { precios: { a: -1 } } },
    { compras: { precios: { a: 2000000 } } }, { compras: { checks: { [`${'x'.repeat(161)}`]: true } } }];
  for (const m of malos) await assert.rejects(imp(m), /no es un respaldo/, JSON.stringify(m).slice(0, 80));
  assert.equal((await api.plan.get())['2026-12-08'].almuerzo.length, 1);
  await assert.rejects(imp({ plan: Object.fromEntries(Array.from({ length: MAX_DIAS_PLAN + 1 }, (_, i) => [new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), { almuerzo: [item()] }])) }), /demasiado grande/);
});

test('respaldo: descarta comidas vacías, marcas en falso y precios en 0; ignora __proto__', async () => {
  const api = nueva();
  const obj = JSON.parse(`{"app":"forja","v":1,"data":{"plan":{"2026-12-08":{"almuerzo":[],"cena":[{"food_id":"pollo","nombre":"Pollo","gramos":100,"__proto__":{"polluted":1}}]},"2026-12-09":{"almuerzo":[]}},"compras":{"checks":{"a":true,"b":false},"precios":{"x":0,"y":100.6}}}}`);
  await api.backup.importJson(obj);
  const p = await api.plan.get();
  assert.deepEqual(Object.keys(p), ['2026-12-08']);
  assert.deepEqual(Object.keys(p['2026-12-08']), ['cena']);
  assert.equal(p['2026-12-08'].cena[0].estado, 'crudo');
  assert.equal({}.polluted, undefined);
  assert.deepEqual(await api.shopping.getChecks(), { a: true });
  assert.deepEqual(await api.shopping.getPrecios(), { y: 101 });
});

test('API falsa expone la misma superficie de plan y compras que la local', async () => {
  const loc = nueva();
  const { createApi } = await import('../fake/api.js');
  const fake = createApi();
  for (const ns of ['plan', 'shopping']) assert.deepEqual(Object.keys(fake[ns]).sort(), Object.keys(loc[ns]).sort());
  await fake.plan.set('2026-12-08', 'almuerzo', [item({ food_id: 'pechuga-pollo', nombre: 'Pechuga de pollo cruda', gramos: 150, metodo: 'plancha' })]);
  assert.equal((await fake.plan.get('2026-12-08', '2026-12-08'))['2026-12-08'].almuerzo.length, 1);
  assert.deepEqual(await fake.plan.aplicarAlDiario('2026-12-08'), { agregadas: 1, omitidas: 0 });
  assert.equal((await fake.diary.list('2026-12-08')).length, 1); // entra al diario de la API falsa
  await fake.shopping.setCheck('2026-12-07|x', true);
  assert.deepEqual(await fake.shopping.getChecks(), { '2026-12-07|x': true });
  assert.equal((await fake.backup.exportJson()).data.plan['2026-12-08'].almuerzo.length, 1);
});

// ---- Vistas: todo texto escapado ----

test('diaHtml, propuestaHtml y listaHtml escapan nombres, ids y fechas', () => {
  const food = { id: MAL, nombre: MAL, categoria: 'ave', per100: { k: 100, p: 20, c: 0, g: 1 }, seccion_compra: 'almacen' };
  const dia = { almuerzo: [{ food_id: MAL, nombre: MAL, gramos: 100, estado: 'crudo', metodo: 'plancha' }] };
  const h = diaHtml({ fecha: '2026-12-08', hoy: '2026-12-08', dia, catalogo: [food], metas: { k: 2000, p: 150, c: 200, g: 60 }, dias: ['2026-12-08', '2026-12-09'] });
  assert.ok(!h.includes('<img'), h);
  assert.ok(h.includes('&quot;&gt;&lt;img'));
  assert.match(h, /data-quitar="0"/);
  assert.match(h, /data-diario-dia/);
  const prop = propuestaHtml({ avisos: [MAL], dias: [{ fecha: '2026-12-08', comidas: dia, antes: { k: 0, p: 0, c: 0, g: 0 }, total: { k: 100, p: 20, c: 0, g: 1 }, cumple: false, agregados: 1 }] }, { hoy: '2026-12-08', metas: { k: 2000, p: 150 }, catalogo: [food] });
  assert.ok(!prop.includes('<img'), prop);
  assert.match(prop, /data-aceptar="2026-12-08"/);
  assert.match(prop, /fuera de ±5 %/);
  const lista = { secciones: [{ id: 'despensa', nombre: MAL, total: 100, sinPrecio: 0, items: [{ food_id: MAL, nombre: MAL, tipo: 'alimento', gramos: 100, clave: MAL, compra: { texto: MAL, extra: MAL }, estimado: 100 }] }], total: 100, sinPrecio: 0, parcial: false, lineas: 1 };
  const l = listaHtml(lista, { [MAL]: true }, { compartir: true, aviso: MAL });
  assert.ok(!l.includes('<img'), l);
  assert.match(l, /id="compartir-lista"/);
  assert.ok(!listaHtml(lista, {}, { compartir: false }).includes('compartir-lista'));
  assert.match(listaHtml({ secciones: [], total: null, sinPrecio: 0 }, {}), /compras-vacia/);
  assert.equal(rangoSemana('2026-12-07'), '07-12-2026 al 13-12-2026');
});

test('diaHtml: días futuros no permiten pasar al diario y los vacíos no ofrecen copiar', () => {
  const vacio = diaHtml({ fecha: '2026-12-20', hoy: '2026-12-08', dia: {}, catalogo: [], metas: { k: 2000, p: 150 }, dias: ['2026-12-20', '2026-12-21'] });
  assert.ok(!vacio.includes('data-copiar'));
  assert.ok(!vacio.includes('data-diario'));
  const futuro = diaHtml({ fecha: '2026-12-20', hoy: '2026-12-08', dia: { cena: [{ food_id: 'x', nombre: 'X', gramos: 10, estado: 'crudo' }] }, catalogo: [], metas: { k: 2000, p: 150 }, dias: ['2026-12-20', '2026-12-21'] });
  assert.match(futuro, /data-diario="cena" disabled/);
  assert.match(futuro, /data-diario-dia disabled/);
});

test('navegación: Plan está registrado como ruta pero no suma una entrada al menú', async () => {
  const { readFileSync } = await import('node:fs');
  const app = readFileSync(new URL('../../src/app.js', import.meta.url), 'utf8');
  assert.match(app, /plan: \(el, ctx\) => mountPlan/);
  assert.match(app, /NAV_DE = \{ plan: 'semana'/);
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  assert.deepEqual([...html.matchAll(/<a href="#(\w+)" data-route/g)].map((m) => m[1]), ['hoy', 'comer', 'semana', 'entreno', 'perfil']);
  const sw = readFileSync(new URL('../../sw.js', import.meta.url), 'utf8');
  assert.ok(sw.includes("'./src/ui/plan.js'") && sw.includes("'./src/lib/plan.js'"));
});
