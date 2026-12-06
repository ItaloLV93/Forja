import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withIds } from '../../src/lib/local.js';
import { entryMacros } from '../../src/lib/cooking.js';
import {
  inicioSemana, diasSemana, totalDia, totalComida, preparacionItem, macrosItem, entradasDePlan, comidaDiario, completarSemana, PORCION,
  listaCompras, listaComprasTexto, fmtCantidad, fmtCLP, claveCompra, COMIDAS_PLAN, MAX_REPETICION_PRINCIPAL,
} from '../../src/lib/plan.js';

const seed = withIds(JSON.parse(readFileSync(new URL('../../data/catalog/seed.json', import.meta.url), 'utf8')));
const porId = (id) => seed.find((f) => f.id === id);
const FAVS = ['pechuga-de-pollo-sin-piel', 'posta-rosada', 'salmon', 'merluza', 'lentejas', 'garbanzos', 'huevo-entero', 'arroz-blanco', 'papa', 'fideos-secos',
  'yogur-griego-natural', 'marraqueta', 'platano', 'manzana', 'brocoli', 'tomate', 'palta-hass', 'avena', 'queso-cottage'];
const LUNES = '2026-12-07';
const METAS = { k: 2300, p: 160 };
const congelar = (x) => { if (x && typeof x === 'object') { Object.values(x).forEach(congelar); Object.freeze(x); } return x; };

test('inicioSemana devuelve el lunes y diasSemana los 7 días', () => {
  assert.equal(inicioSemana('2026-12-07'), '2026-12-07'); // lunes
  assert.equal(inicioSemana('2026-12-09'), '2026-12-07');
  assert.equal(inicioSemana('2026-12-13'), '2026-12-07'); // domingo
  assert.equal(inicioSemana('2026-12-14'), '2026-12-14');
  assert.equal(inicioSemana('2026-01-01'), '2025-12-29'); // cruza de año
  assert.deepEqual(diasSemana('2026-12-28'), ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
});

test('comidaDiario: la once se registra como snack', () => {
  assert.equal(comidaDiario('once'), 'snack');
  for (const c of ['desayuno', 'almuerzo', 'cena', 'snack']) assert.equal(comidaDiario(c), c);
  assert.deepEqual(COMIDAS_PLAN.map(([id]) => id), ['desayuno', 'almuerzo', 'once', 'cena', 'snack']);
});

test('preparacionItem normaliza método y estado según el alimento', () => {
  const pollo = porId('pechuga-de-pollo-sin-piel');
  const atun = porId('atun-en-lata-al-agua');
  assert.deepEqual(preparacionItem({ estado: 'crudo' }, pollo), { metodo: 'crudo', pesadoComo: 'crudo' });
  assert.deepEqual(preparacionItem({ estado: 'crudo', metodo: 'plancha' }, pollo), { metodo: 'plancha', pesadoComo: 'crudo' });
  assert.deepEqual(preparacionItem({ estado: 'cocido', metodo: 'plancha' }, pollo), { metodo: 'plancha', pesadoComo: 'preparado' });
  assert.equal(preparacionItem({ estado: 'cocido' }, pollo).pesadoComo, 'preparado'); // sin método: usa el primero válido
  assert.deepEqual(preparacionItem({ estado: 'cocido', metodo: 'vapor' }, pollo), { metodo: 'hervido', pesadoComo: 'preparado' }); // vapor no existe para ave: el primero válido
  assert.deepEqual(preparacionItem({ estado: 'crudo', metodo: 'vapor' }, pollo), { metodo: 'crudo', pesadoComo: 'crudo' });
  assert.deepEqual(preparacionItem({ estado: 'cocido', metodo: 'plancha' }, atun), { metodo: 'crudo', pesadoComo: 'crudo' }); // listo: tal cual
  assert.deepEqual(preparacionItem({ estado: 'cocido' }, null), { metodo: 'crudo', pesadoComo: 'crudo' });
});

test('totalDia usa entryMacros por ítem y suma todas las comidas', () => {
  const pollo = porId('pechuga-de-pollo-sin-piel');
  const arroz = porId('arroz-blanco');
  const dia = {
    almuerzo: [{ food_id: pollo.id, nombre: pollo.nombre, gramos: 200, estado: 'crudo', metodo: 'plancha' }, { food_id: arroz.id, nombre: arroz.nombre, gramos: 300, estado: 'cocido', metodo: 'hervido' }],
    cena: [{ food_id: pollo.id, nombre: pollo.nombre, gramos: 100, estado: 'crudo' }],
  };
  const a = entryMacros({ food: pollo, metodo: 'plancha', pesadoComo: 'crudo', gramos: 200 });
  const b = entryMacros({ food: arroz, metodo: 'hervido', pesadoComo: 'preparado', gramos: 300 });
  const c = entryMacros({ food: pollo, metodo: 'crudo', pesadoComo: 'crudo', gramos: 100 });
  const t = totalDia(dia, seed);
  assert.equal(t.k, Math.round(a.k + b.k + c.k));
  assert.ok(Math.abs(t.p - (a.p + b.p + c.p)) < 0.15);
  assert.deepEqual(totalDia({}, seed), { k: 0, p: 0, c: 0, g: 0 });
  assert.deepEqual(totalDia(undefined, seed), { k: 0, p: 0, c: 0, g: 0 });
  assert.equal(totalComida(dia.cena, seed).k, Math.round(c.k));
  // un alimento que ya no existe no rompe el total
  assert.equal(totalDia({ cena: [{ food_id: 'borrado', nombre: 'x', gramos: 100, estado: 'crudo' }, ...dia.cena] }, seed).k, Math.round(c.k));
  assert.equal(macrosItem({ food_id: 'x', gramos: 5, estado: 'crudo' }, undefined), null);
});

test('entradasDePlan genera el mismo formato que Comer y mapea la once a snack', () => {
  const pollo = porId('pechuga-de-pollo-sin-piel');
  const dia = {
    almuerzo: [{ food_id: pollo.id, nombre: pollo.nombre, gramos: 150, estado: 'cocido', metodo: 'plancha', aceite: 'cdta' }],
    once: [{ food_id: 'platano', nombre: 'Plátano', gramos: 100, estado: 'crudo' }],
    cena: [{ food_id: 'borrado', nombre: 'Fantasma', gramos: 100, estado: 'crudo' }],
  };
  const { entradas, omitidas } = entradasDePlan({ fecha: '2026-12-08', dia, catalogo: seed });
  assert.equal(omitidas, 1);
  assert.deepEqual(entradas.map((e) => e.comida), ['almuerzo', 'snack']);
  const e = entradas[0];
  assert.deepEqual(Object.keys(e).sort(), ['aceite', 'comida', 'fecha', 'food_id', 'gramos', 'macros', 'metodo', 'nombre', 'origen', 'pesado_como'].sort());
  assert.equal(e.pesado_como, 'preparado');
  assert.equal(e.aceite, 'cdta');
  assert.deepEqual(Object.keys(e.macros), ['k', 'p', 'c', 'g']);
  const m = entryMacros({ food: pollo, metodo: 'plancha', pesadoComo: 'preparado', gramos: 150, aceite: 'cdta' });
  assert.equal(e.macros.k, m.k);
  // solo una comida
  assert.equal(entradasDePlan({ fecha: '2026-12-08', comida: 'once', dia, catalogo: seed }).entradas.length, 1);
});

// ---- completarSemana ----

const fusionar = (plan, res) => {
  const out = structuredClone(plan);
  for (const d of res.dias) out[d.fecha] = { ...(out[d.fecha] || {}), ...d.comidas };
  return out;
};
const principales = new Set(['ave', 'vacuno', 'cerdo', 'pescado', 'legumbre', 'preparacion']);

test('completarSemana acerca cada día a kcal y proteína (±5 %) y no repite un principal más de 2 veces', () => {
  const fechas = diasSemana(LUNES);
  const res = completarSemana({ fechas, metas: METAS, plan: {}, favoritos: FAVS, usados: new Map(), catalogo: seed });
  assert.equal(res.dias.length, 7);
  const cumplen = res.dias.filter((d) => d.cumple);
  assert.ok(cumplen.length >= 5, `solo ${cumplen.length} días cumplen`);
  for (const d of cumplen) {
    const t = totalDia(d.comidas, seed); // todo es propuesta: el plan estaba vacío
    assert.ok(Math.abs(t.k - METAS.k) <= METAS.k * 0.05, `${d.fecha} kcal ${t.k}`);
    assert.ok(Math.abs(t.p - METAS.p) <= METAS.p * 0.05, `${d.fecha} prot ${t.p}`);
    assert.deepEqual(d.total, t);
  }
  const veces = new Map();
  for (const d of res.dias) for (const items of Object.values(d.comidas)) for (const it of items) {
    if (principales.has(porId(it.food_id).categoria)) veces.set(it.food_id, (veces.get(it.food_id) || 0) + 1);
  }
  for (const [id, n] of veces) assert.ok(n <= MAX_REPETICION_PRINCIPAL, `${id} aparece ${n} veces`);
  assert.ok(res.avisos.length >= 1); // con 19 favoritos no alcanzan los principales para 7 días
});

test('completarSemana: porciones múltiplos de 5 g dentro de los límites de su categoría, crudas y con método válido', () => {
  const res = completarSemana({ fechas: diasSemana(LUNES), metas: METAS, plan: {}, favoritos: FAVS, usados: [], catalogo: seed });
  let n = 0;
  for (const d of res.dias) for (const items of Object.values(d.comidas)) for (const it of items) {
    const f = porId(it.food_id);
    const lim = PORCION[f.categoria];
    assert.equal(it.gramos % 5, 0, `${it.food_id} ${it.gramos}`);
    assert.ok(it.gramos >= lim.min && it.gramos <= lim.max, `${it.food_id} ${it.gramos} fuera de ${lim.min}-${lim.max}`);
    assert.equal(it.estado, 'crudo');
    assert.equal(it.nombre, f.nombre);
    assert.ok(macrosItem(it, f), 'debe poder calcularse');
    n++;
  }
  assert.ok(n > 30);
});

test('completarSemana: no repite el mismo alimento dentro de una comida ni el principal en almuerzo y cena del mismo día', () => {
  const res = completarSemana({ fechas: diasSemana(LUNES), metas: METAS, plan: {}, favoritos: FAVS, usados: [], catalogo: seed });
  for (const d of res.dias) {
    for (const items of Object.values(d.comidas)) assert.equal(new Set(items.map((i) => i.food_id)).size, items.length);
    const alm = (d.comidas.almuerzo || []).find((i) => principales.has(porId(i.food_id).categoria));
    const cen = (d.comidas.cena || []).find((i) => principales.has(porId(i.food_id).categoria));
    if (alm && cen) assert.notEqual(alm.food_id, cen.food_id);
  }
});

test('completarSemana es determinista, no modifica sus entradas y no aplica nada', () => {
  const plan = congelar({ [LUNES]: { desayuno: [{ food_id: 'avena', nombre: 'Avena', gramos: 60, estado: 'crudo', metodo: 'hervido' }] } });
  const args = congelar({ fechas: diasSemana(LUNES), metas: METAS, plan, favoritos: FAVS, usados: { papa: 5, merluza: 2 }, catalogo: seed });
  const a = completarSemana(args);
  const b = completarSemana(args);
  assert.deepEqual(a, b);
  assert.deepEqual(Object.keys(plan), [LUNES]);
  assert.equal(plan[LUNES].desayuno.length, 1);
});

test('completarSemana solo llena las comidas vacías y deja intactas las existentes', () => {
  const plan = { [LUNES]: { desayuno: [{ food_id: 'avena', nombre: 'Avena', gramos: 60, estado: 'crudo', metodo: 'hervido' }], cena: [{ food_id: 'merluza', nombre: 'Merluza', gramos: 200, estado: 'crudo' }] } };
  const res = completarSemana({ fechas: [LUNES], metas: METAS, plan, favoritos: FAVS, usados: [], catalogo: seed });
  const d = res.dias[0];
  assert.equal(d.comidas.desayuno, undefined);
  assert.equal(d.comidas.cena, undefined);
  assert.ok(d.comidas.almuerzo && d.agregados > 0);
  assert.deepEqual(d.antes, totalDia(plan[LUNES], seed));
  assert.ok(d.total.k > d.antes.k);
  assert.deepEqual(d.total, totalDia(fusionar(plan, res)[LUNES], seed));
});

test('completarSemana cuenta el plan existente para el tope de repeticiones', () => {
  const dia = (id, nombre) => ({ almuerzo: [{ food_id: id, nombre, gramos: 200, estado: 'crudo' }] });
  const plan = { '2026-12-07': dia('merluza', 'Merluza'), '2026-12-08': dia('merluza', 'Merluza') };
  const res = completarSemana({ fechas: diasSemana(LUNES).slice(2), metas: METAS, plan, favoritos: FAVS, usados: [], catalogo: seed });
  for (const d of res.dias) for (const items of Object.values(d.comidas)) assert.ok(!items.some((i) => i.food_id === 'merluza'));
});

test('completarSemana respeta días que ya cumplen o superan la meta', () => {
  const lleno = { almuerzo: [{ food_id: 'papa', nombre: 'Papa', gramos: 3000, estado: 'crudo' }, { food_id: 'merluza', nombre: 'Merluza', gramos: 900, estado: 'crudo' }] };
  const res = completarSemana({ fechas: [LUNES], metas: { k: 2300, p: 160 }, plan: { [LUNES]: lleno }, favoritos: FAVS, usados: [], catalogo: seed });
  assert.equal(res.dias[0].agregados, 0);
  assert.deepEqual(res.dias[0].comidas, {});
  assert.equal(res.dias[0].cumple, false); // pasada de la meta
});

test('completarSemana sin favoritos ni usados, sin metas o sin fechas no propone nada', () => {
  const vacia = completarSemana({ fechas: [LUNES], metas: METAS, plan: {}, favoritos: [], usados: [], catalogo: seed });
  assert.equal(vacia.dias[0].agregados, 0);
  assert.equal(vacia.avisos.length, 1);
  assert.match(vacia.avisos[0], /favoritos/);
  assert.equal(completarSemana({ fechas: [LUNES], metas: { k: 0, p: 0 }, plan: {}, favoritos: FAVS, catalogo: seed }).dias[0].agregados, 0);
  assert.equal(completarSemana({ fechas: [LUNES], plan: {}, favoritos: FAVS, catalogo: seed }).dias[0].agregados, 0);
  assert.deepEqual(completarSemana({ fechas: [], metas: METAS, plan: {}, favoritos: FAVS, catalogo: seed }).dias, []);
  assert.deepEqual(completarSemana().dias, []);
  // ids que no existen en el catálogo se ignoran
  assert.equal(completarSemana({ fechas: [LUNES], metas: METAS, plan: {}, favoritos: ['nada', 'tampoco'], catalogo: seed }).dias[0].agregados, 0);
});

test('completarSemana usa los usados recientes (Map, arreglo u objeto) cuando no hay favoritos', () => {
  const ids = ['pechuga-de-pollo-sin-piel', 'arroz-blanco', 'brocoli', 'yogur-griego-natural', 'marraqueta', 'manzana', 'merluza', 'papa'];
  const m = new Map(ids.map((id, i) => [id, 10 - i]));
  const a = completarSemana({ fechas: [LUNES], metas: METAS, plan: {}, favoritos: [], usados: m, catalogo: seed });
  const b = completarSemana({ fechas: [LUNES], metas: METAS, plan: {}, favoritos: [], usados: ids, catalogo: seed });
  const c = completarSemana({ fechas: [LUNES], metas: METAS, plan: {}, favoritos: [], usados: Object.fromEntries(m), catalogo: seed });
  for (const r of [a, b, c]) {
    assert.ok(r.dias[0].agregados > 0);
    for (const items of Object.values(r.dias[0].comidas)) for (const it of items) assert.ok(ids.includes(it.food_id));
  }
});

test('completarSemana no usa bebidas ni mezcla arroz o fideos en el desayuno', () => {
  const res = completarSemana({ fechas: diasSemana(LUNES), metas: METAS, plan: {}, favoritos: [...FAVS, 'coca-cola'], usados: [], catalogo: seed });
  for (const d of res.dias) {
    for (const c of ['desayuno', 'once']) for (const it of d.comidas[c] || []) assert.ok(!['arroz-blanco', 'fideos-secos'].includes(it.food_id), `${it.food_id} en ${c}`);
    for (const c of ['almuerzo', 'cena']) for (const it of d.comidas[c] || []) assert.notEqual(it.food_id, 'avena');
  }
});

// ---- listaCompras ----

const MINI = [
  { id: 'pollo', nombre: 'Pollo', categoria: 'ave', per100: { k: 120, p: 22, c: 0, g: 3 }, seccion_compra: 'carniceria', listo: false },
  { id: 'arroz', nombre: 'Arroz', categoria: 'cereal', per100: { k: 360, p: 7, c: 79, g: 1 }, rend: 2.6, seccion_compra: 'almacen', listo: false },
  { id: 'papa', nombre: 'Papa', categoria: 'tuberculo', per100: { k: 77, p: 2, c: 17, g: 0 }, seccion_compra: 'feria', listo: false },
  { id: 'leche', nombre: 'Leche', categoria: 'lacteo', per100: { k: 50, p: 3, c: 5, g: 2 }, seccion_compra: 'lacteos', listo: false },
  { id: 'pan', nombre: 'Marraqueta', categoria: 'pan', per100: { k: 280, p: 9, c: 55, g: 1 }, seccion_compra: 'panaderia', listo: true },
  { id: 'rara', nombre: 'Cosa rara', categoria: 'snack', per100: { k: 100, p: 1, c: 10, g: 1 }, seccion_compra: 'inexistente', listo: true },
  {
    id: 'c-guiso', nombre: 'Guiso', categoria: 'preparacion', per100: { k: 150, p: 10, c: 15, g: 4 }, seccion_compra: 'almacen', listo: true,
    receta: { ingredientes: [{ food_id: 'pollo', nombre: 'Pollo', gramos: 600 }, { food_id: 'papa', nombre: 'Papa', gramos: 800 }, { food_id: 'zanahoria-borrada', nombre: 'Zanahoria', gramos: 200 }], pesoFinal: 1600, porciones: 4 },
  },
  { id: 'c-menu', nombre: 'Menú', categoria: 'preparacion', per100: { k: 150, p: 10, c: 15, g: 4 }, seccion_compra: 'almacen', listo: true, receta: { ingredientes: [{ food_id: 'c-guiso', nombre: 'Guiso', gramos: 800 }, { food_id: 'arroz', nombre: 'Arroz', gramos: 100 }], pesoFinal: null, porciones: null } },
];
const it = (food_id, gramos, estado = 'crudo', extra = {}) => ({ food_id, nombre: food_id, gramos, estado, ...extra });

test('listaCompras suma por alimento entre días y comidas, en crudo, redondeando a 10 g', () => {
  const plan = {
    '2026-12-07': { almuerzo: [it('pollo', 183, 'crudo', { metodo: 'plancha' }), it('arroz', 300, 'cocido', { metodo: 'hervido' })], cena: [it('pollo', 100)] },
    '2026-12-08': { almuerzo: [it('arroz', 70)] },
  };
  const l = listaCompras({ plan, catalogo: MINI, desde: '2026-12-07', hasta: '2026-12-13' });
  const todos = l.secciones.flatMap((s) => s.items);
  const g = (id) => todos.find((x) => x.food_id === id).gramos;
  assert.equal(g('pollo'), 280); // 283 -> 280
  assert.equal(g('arroz'), 190); // 300/2.6 = 115.4 + 70 = 185.4 -> 190
  assert.equal(l.total, null);
  assert.equal(l.sinPrecio, 2);
  for (const x of todos) assert.equal(x.gramos % 10, 0);
});

test('listaCompras convierte cocido a crudo con el rendimiento y deja el crudo igual', () => {
  const l = listaCompras({ plan: { '2026-12-07': { almuerzo: [it('arroz', 520, 'cocido', { metodo: 'hervido' }), it('pollo', 150, 'cocido', { metodo: 'plancha' })] } }, catalogo: MINI, desde: '2026-12-07', hasta: '2026-12-13' });
  const todos = l.secciones.flatMap((s) => s.items);
  assert.equal(todos.find((x) => x.food_id === 'arroz').gramos, 200); // 520 / 2.6
  assert.equal(todos.find((x) => x.food_id === 'pollo').gramos, 200); // 150 / 0.75
});

test('listaCompras: los alimentos listos no se convierten y el mínimo es 10 g', () => {
  const l = listaCompras({ plan: { '2026-12-07': { once: [it('pan', 80, 'cocido'), it('leche', 3)] } }, catalogo: MINI, desde: '2026-12-07', hasta: '2026-12-07' });
  const todos = l.secciones.flatMap((s) => s.items);
  assert.equal(todos.find((x) => x.food_id === 'pan').gramos, 80);
  assert.equal(todos.find((x) => x.food_id === 'leche').gramos, 10);
});

test('listaCompras expande recetas a sus ingredientes en proporción al peso consumido', () => {
  // 400 g de un guiso que pesa 1600 g = 25 %
  const l = listaCompras({ plan: { '2026-12-07': { almuerzo: [it('c-guiso', 400)] }, '2026-12-08': { cena: [it('pollo', 100)] } }, catalogo: MINI, desde: '2026-12-07', hasta: '2026-12-13' });
  const todos = l.secciones.flatMap((s) => s.items);
  assert.equal(todos.find((x) => x.food_id === 'c-guiso'), undefined);
  assert.equal(todos.find((x) => x.food_id === 'pollo').gramos, 250); // 150 + 100
  assert.equal(todos.find((x) => x.food_id === 'papa').gramos, 200);
  const z = todos.find((x) => x.food_id === 'zanahoria-borrada'); // ingrediente que ya no está en el catálogo
  assert.equal(z.gramos, 50);
  assert.equal(l.secciones.find((s) => s.items.includes(z)).id, 'almacen');
});

test('listaCompras expande recetas anidadas y sin peso final usa la suma de ingredientes', () => {
  // Menú: sin pesoFinal, base = 800 + 100 = 900; se come 450 g = 50 % -> 400 g de guiso (25 % del guiso) y 50 g de arroz
  const l = listaCompras({ plan: { '2026-12-07': { almuerzo: [it('c-menu', 450)] } }, catalogo: MINI, desde: '2026-12-07', hasta: '2026-12-07' });
  const todos = l.secciones.flatMap((s) => s.items);
  assert.equal(todos.find((x) => x.food_id === 'arroz').gramos, 50);
  assert.equal(todos.find((x) => x.food_id === 'pollo').gramos, 150); // 400 g de guiso * 600/1600
  assert.equal(todos.find((x) => x.food_id === 'papa').gramos, 200);
});

test('listaCompras agrupa por sección en orden fijo, ordena por nombre y manda lo desconocido a Otros', () => {
  const plan = { '2026-12-07': { almuerzo: [it('pollo', 200), it('papa', 300), it('leche', 200), it('pan', 100), it('arroz', 100), it('rara', 50)] } };
  const l = listaCompras({ plan, catalogo: MINI, desde: '2026-12-07', hasta: '2026-12-07' });
  assert.deepEqual(l.secciones.map((s) => s.id), ['feria', 'carniceria', 'lacteos', 'panaderia', 'almacen', 'otros']);
  assert.deepEqual(l.secciones.map((s) => s.nombre), ['Feria', 'Carnicería', 'Lácteos', 'Panadería', 'Almacén', 'Otros']);
  const p2 = { '2026-12-07': { almuerzo: [it('papa', 100), it('arroz', 100)], cena: [it('c-guiso', 100)] } };
  const alm = listaCompras({ plan: p2, catalogo: MINI, desde: '2026-12-07', hasta: '2026-12-07' }).secciones.find((s) => s.id === 'almacen');
  assert.deepEqual(alm.items.map((x) => x.nombre), ['Arroz', 'Zanahoria']);
});

test('listaCompras filtra por rango de fechas', () => {
  const plan = { '2026-12-06': { almuerzo: [it('pollo', 500)] }, '2026-12-07': { almuerzo: [it('pollo', 100)] }, '2026-12-13': { almuerzo: [it('pollo', 100)] }, '2026-12-14': { almuerzo: [it('pollo', 900)] } };
  const l = listaCompras({ plan, catalogo: MINI, desde: '2026-12-07', hasta: '2026-12-13' });
  assert.equal(l.secciones[0].items[0].gramos, 200);
  assert.equal(l.secciones[0].items[0].clave, claveCompra('2026-12-07', 'pollo'));
});

test('listaCompras calcula costo por línea y total estimado en CLP', () => {
  const plan = { '2026-12-07': { almuerzo: [it('pollo', 500), it('papa', 1000), it('leche', 200)] } };
  const l = listaCompras({ plan, catalogo: MINI, desde: '2026-12-07', hasta: '2026-12-07', precios: { pollo: 5990, papa: 1200 } });
  const todos = l.secciones.flatMap((s) => s.items);
  assert.equal(todos.find((x) => x.food_id === 'pollo').costo, 2995);
  assert.equal(todos.find((x) => x.food_id === 'papa').costo, 1200);
  assert.equal(todos.find((x) => x.food_id === 'leche').costo, undefined);
  assert.equal(l.total, 4195);
  assert.equal(l.sinPrecio, 1);
  assert.equal(listaCompras({ plan, catalogo: MINI, desde: '2026-12-07', hasta: '2026-12-07', precios: { pollo: 0, x: -5 } }).total, null);
  // un precio heredado del prototipo no cuenta
  assert.equal(listaCompras({ plan, catalogo: MINI, desde: '2026-12-07', hasta: '2026-12-07', precios: {} }).total, null);
});

test('listaCompras de una semana vacía o sin datos', () => {
  for (const args of [{ plan: {}, catalogo: MINI, desde: '2026-12-07', hasta: '2026-12-13' }, { catalogo: MINI }, {}, undefined, { plan: { '2026-12-07': {} }, catalogo: MINI }]) {
    const l = listaCompras(args);
    assert.deepEqual(l.secciones, []);
    assert.equal(l.total, null);
    assert.match(listaComprasTexto(l), /No hay nada por comprar\./);
  }
});

test('listaCompras tolera ítems corruptos y alimentos borrados', () => {
  const plan = { '2026-12-07': { almuerzo: [{ food_id: 'borrado', nombre: 'Fantasma', gramos: 123, estado: 'crudo' }, { food_id: 5, gramos: 5 }, { food_id: 'pollo', gramos: -3 }, null] } };
  const l = listaCompras({ plan, catalogo: MINI, desde: '2026-12-07', hasta: '2026-12-07' });
  assert.equal(l.secciones.length, 1);
  assert.equal(l.secciones[0].items[0].nombre, 'Fantasma');
  assert.equal(l.secciones[0].items[0].gramos, 120);
});

test('listaComprasTexto, fmtCantidad y fmtCLP', () => {
  assert.equal(fmtCantidad(250), '250 g');
  assert.equal(fmtCantidad(1000), '1 kg');
  assert.equal(fmtCantidad(1250), '1,25 kg');
  assert.equal(fmtCantidad(2400), '2,4 kg');
  assert.equal(fmtCLP(0), '$0');
  assert.equal(fmtCLP(4195), '$4.195');
  assert.equal(fmtCLP(1234567), '$1.234.567');
  const plan = { '2026-12-07': { almuerzo: [it('pollo', 500), it('papa', 1250), it('leche', 200)] } };
  const l = listaCompras({ plan, catalogo: MINI, desde: '2026-12-07', hasta: '2026-12-13', precios: { papa: 1000 } });
  const txt = listaComprasTexto(l, { rango: '07-12-2026 al 13-12-2026' });
  assert.equal(txt, ['Lista de compras (07-12-2026 al 13-12-2026)', '', 'FERIA', '- Papa: 1,25 kg ($1.250)', '', 'CARNICERÍA', '- Pollo: 500 g', '', 'LÁCTEOS', '- Leche: 200 g', '', 'Total estimado: $1.250 (2 sin precio)'].join('\n'));
});
