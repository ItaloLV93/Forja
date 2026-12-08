import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createLocalApi, withIds, validarPrefs } from '../../src/lib/local.js';
import { expandirCortes } from '../../src/lib/cortes.js';
import { expandir } from '../../src/lib/productos.js';
import {
  GRUPOS_SEL, construirChips, filtrarChips, seleccionInicial, guardarSeleccion, sugerirPorComida, CORTES_POPULARES, grupoSelDe, textoCuenta,
} from '../../src/lib/seleccion.js';
import { completarSemana, diasSemana, IDS_COMIDA_PLAN, PORCION, grupoDe, resumenComidas, textoResumenPrefs, prefsVacias } from '../../src/lib/plan.js';
import { chipHtml, emojiChip } from '../../src/ui/seleccion.js';

const leer = (r) => JSON.parse(fs.readFileSync(new URL(`../../${r}`, import.meta.url), 'utf8'));
const seedRaw = leer('data/catalog/seed.json');
const seed = withIds(seedRaw);
const cortes = expandirCortes(leer('data/cortes_cl.json'));
const productos = expandir(leer('data/productos_cl.json'));
const memStorage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const nueva = (storage = memStorage()) => createLocalApi({ storage, loadSeed: async () => seedRaw });
const FECHAS = diasSemana('2026-12-07');
const METAS = { k: 2300, p: 160 };

test('chips: catálogo, cortes crudos, productos populares y propios; todos con grupo y búsqueda', () => {
  const chips = construirChips({ foods: seed, cortes, productos });
  const grupos = new Set(GRUPOS_SEL.map(([g]) => g));
  assert.ok(chips.length > 400);
  for (const c of chips) { assert.ok(grupos.has(c.grupo), c.nombre); assert.ok(c.busca.length > 0); assert.ok(c.key); }
  assert.equal(new Set(chips.map((c) => c.key)).size, chips.length, 'claves únicas');
  const fuentes = new Set(chips.map((c) => c.fuente));
  assert.deepEqual([...fuentes].sort(), ['catalogo', 'corte', 'producto']);
  // solo cortes crudos
  assert.ok(chips.filter((c) => c.fuente === 'corte').every((c) => c.corte.estado === 'crudo'));
  // los cortes populares existen
  for (const n of CORTES_POPULARES) assert.ok(chips.some((c) => c.fuente === 'corte' && c.popular && c.corte.nombre.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') === n), n);
  const pop = chips.filter((c) => c.fuente === 'producto' && c.popular);
  assert.ok(pop.length >= 20 && pop.length <= 30, `${pop.length} productos populares`);
  assert.ok(chips.filter((c) => c.fuente === 'producto').length > pop.length, 'el resto de los productos aparece al buscar');
});

test('filtrarChips: populares por defecto, búsqueda en todo, elegidos primero', () => {
  const chips = construirChips({ foods: seed, cortes, productos });
  const prot = filtrarChips(chips, 'proteinas');
  assert.ok(prot.length >= 30 && prot.length < 120);
  assert.ok(prot.some((c) => c.nombre === 'Posta negra'));
  assert.ok(!prot.some((c) => c.nombre === 'Centolla'), 'los cortes poco comunes quedan para la búsqueda');
  const todos = filtrarChips(chips, 'proteinas', { verTodos: true });
  assert.ok(todos.length > prot.length);
  const q = filtrarChips(chips, 'proteinas', { busqueda: 'huachalomo' });
  assert.ok(q.length >= 1 && q.every((c) => c.busca.includes('huachalomo')));
  assert.ok(filtrarChips(chips, 'proteinas', { busqueda: 'chancho' }).length >= 1, 'alias chilenos');
  assert.ok(filtrarChips(chips, 'carbs', { busqueda: 'carozzi' }).length >= 1, 'productos por marca');
  const key = todos.find((c) => c.nombre === 'Centolla').key;
  const conSel = filtrarChips(chips, 'proteinas', { seleccion: new Set([key]) });
  assert.equal(conSel[0].key, key, 'lo elegido va primero aunque no sea popular');
});

test('chip: emoji y HTML escapado', () => {
  const chips = construirChips({ foods: seed, cortes, productos });
  const posta = chips.find((c) => c.nombre === 'Posta negra');
  assert.equal(emojiChip(posta), '🥩');
  assert.equal(emojiChip(chips.find((c) => c.nombre === 'Salmón atlántico (cultivo)')), '🐟');
  const h = chipHtml({ ...posta, nombre: '<b>x</b>' }, true);
  assert.ok(!h.includes('<b>x</b>') && h.includes('aria-pressed="true"'));
  assert.ok(chips.every((c) => emojiChip(c)));
});

test('guardar: corte y producto elegidos pasan a ser alimentos propios y la selección vuelve a leerse', async () => {
  const api = nueva();
  const foods = await api.foods.catalog();
  let chips = construirChips({ foods, cortes, productos });
  const posta = chips.find((c) => c.nombre === 'Posta negra');
  const pollo = chips.find((c) => c.id === 'pechuga-de-pollo-sin-piel');
  const prod = chips.find((c) => c.fuente === 'producto' && c.popular);
  assert.equal(posta.id, null);
  const prefs = await guardarSeleccion(api, chips, { desayuno: [pollo.key], almuerzo: [posta.key, pollo.key], cena: [prod.key], once: [], snack: [] }, await api.plan.getPrefs());
  assert.deepEqual(Object.keys(prefs.porComida), ['desayuno', 'almuerzo', 'cena']);
  assert.ok(prefs.porComida.almuerzo[0].startsWith('c-posta-negra'));
  assert.equal(prefs.porComida.almuerzo[1], 'pechuga-de-pollo-sin-piel');
  await api.plan.setPrefs(prefs);
  // vuelve a leerse (con los propios ya creados): mismas claves, sin duplicar alimentos
  const foods2 = await api.foods.catalog();
  chips = construirChips({ foods: foods2, cortes, productos });
  const sel = seleccionInicial(chips, await api.plan.getPrefs());
  assert.deepEqual([...sel.almuerzo].sort(), [posta.key, pollo.key].sort());
  assert.deepEqual([...sel.cena], [prod.key]);
  assert.equal(sel.snack.size, 0);
  assert.equal(foods2.filter((f) => f.nombre === 'Posta negra').length, 1);
  const prefs2 = await guardarSeleccion(api, chips, { desayuno: [posta.key], almuerzo: [], once: [], cena: [], snack: [] }, await api.plan.getPrefs());
  assert.equal((await api.foods.catalog()).filter((f) => f.nombre === 'Posta negra').length, 1, 'no se duplica');
  assert.deepEqual(Object.keys(prefs2.porComida), ['desayuno']);
});

test('guardar conserva la selección global, la frecuencia y los excluidos', async () => {
  const api = nueva();
  await api.plan.setPrefs({ seleccion: { legumbres: ['lentejas'] }, frecuencia: { legumbres: 2 }, excluidos: ['higado-de-pollo'] });
  const chips = construirChips({ foods: await api.foods.catalog(), cortes, productos });
  const prefs = await guardarSeleccion(api, chips, { desayuno: ['huevo-entero'], almuerzo: [], once: [], cena: [], snack: [] }, await api.plan.getPrefs());
  const g = await api.plan.setPrefs(prefs);
  assert.deepEqual(g.seleccion, { legumbres: ['lentejas'] });
  assert.deepEqual(g.frecuencia, { legumbres: 2 });
  assert.deepEqual(g.excluidos, ['higado-de-pollo']);
  assert.deepEqual(g.porComida, { desayuno: ['huevo-entero'] });
  assert.equal(textoResumenPrefs(g), '1 alimento elegido para 1 comida');
  assert.deepEqual(resumenComidas(g), { alimentos: 1, comidas: 1 });
});

test('compatibilidad: respaldo antiguo sin porComida se importa y queda sin selección; el nuevo viaja en el respaldo', async () => {
  const a = nueva();
  await a.plan.setPrefs({ seleccion: { legumbres: ['lentejas'] }, frecuencia: {}, excluidos: [], porComida: { desayuno: ['huevo-entero', 'huevo-entero', 'avena'], cena: [] } });
  const dump = await a.backup.exportJson();
  assert.deepEqual(dump.data.planPrefs.porComida, { desayuno: ['huevo-entero', 'avena'] });
  const b = nueva();
  await b.backup.importJson(JSON.parse(JSON.stringify(dump)));
  assert.deepEqual((await b.plan.getPrefs()).porComida, { desayuno: ['huevo-entero', 'avena'] });
  // respaldo anterior: sin planPrefs, o con planPrefs sin porComida
  const viejo = JSON.parse(JSON.stringify(dump)); delete viejo.data.planPrefs;
  await b.backup.importJson(viejo);
  assert.deepEqual(await b.plan.getPrefs(), prefsVacias());
  const viejo2 = JSON.parse(JSON.stringify(dump)); delete viejo2.data.planPrefs.porComida;
  await b.backup.importJson(viejo2);
  const p = await b.plan.getPrefs();
  assert.equal(p.porComida, undefined);
  assert.deepEqual(p.seleccion, { legumbres: ['lentejas'] });
  // datos locales antiguos (sin la clave) siguen funcionando
  assert.deepEqual(validarPrefs({ seleccion: {}, frecuencia: {}, excluidos: [] }), prefsVacias());
  for (const mal of [{ porComida: { brunch: ['a'] } }, { porComida: [] }, { porComida: { desayuno: 'a' } }, { porComida: { desayuno: [3] } }]) assert.throws(() => validarPrefs(mal), mal && /no son válidas/);
  const d = JSON.parse(JSON.stringify(dump)); d.data.planPrefs.porComida = { brunch: ['x'] };
  await assert.rejects(() => b.backup.importJson(d), /no es un respaldo/);
});

test('sugerencia por comida: ids que existen en el catálogo', () => {
  const s = sugerirPorComida(seed);
  assert.deepEqual(Object.keys(s).sort(), [...IDS_COMIDA_PLAN].sort());
  for (const ids of Object.values(s)) assert.ok(ids.length >= 4);
  assert.equal(grupoSelDe('legumbre'), 'carbs');
  assert.equal(textoCuenta(0), 'Sin elegir');
  assert.equal(textoCuenta(2), '2 elegidos');
});

// ---- generador con alimentos por comida ----
const PC = {
  desayuno: ['huevo-entero', 'yogur-griego-natural', 'avena', 'marraqueta', 'platano', 'palta-hass'],
  almuerzo: ['pechuga-de-pollo-sin-piel', 'posta-rosada', 'merluza', 'lentejas', 'arroz-blanco', 'papa', 'tomate', 'lechuga', 'brocoli', 'aceite-de-oliva'],
  once: ['marraqueta', 'queso-fresco', 'palta-hass', 'manzana'],
  cena: ['salmon', 'pechuga-de-pollo-sin-piel', 'huevo-entero', 'arroz-blanco', 'brocoli', 'zapallo-italiano'],
  snack: ['yogur-natural', 'manzana', 'nueces'],
};
const gen = (porComida, extra = {}) => completarSemana({ fechas: FECHAS, metas: METAS, plan: {}, favoritos: ['arroz-blanco'], usados: new Map(), catalogo: seed, prefs: { seleccion: {}, frecuencia: {}, excluidos: [], porComida }, ...extra });

test('plan: cada comida usa solo los alimentos elegidos para ella, con metas, porciones redondeadas y variedad', () => {
  const ids = Object.keys(PC).flatMap((c) => PC[c]);
  for (const id of ids) assert.ok(seed.find((f) => f.id === id), `falta ${id} en el catálogo`);
  const res = gen(PC);
  let items = 0;
  for (const d of res.dias) {
    assert.ok(d.cumple, `${d.fecha}: ${d.total.k} kcal / ${d.total.p} g`);
    for (const [comida, lista] of Object.entries(d.comidas)) {
      for (const it of lista) {
        items++;
        assert.ok(PC[comida].includes(it.food_id), `${comida}: ${it.food_id} no estaba elegido`);
        const f = seed.find((x) => x.id === it.food_id);
        assert.equal(it.gramos % 5, 0);
        assert.ok(it.gramos >= 5 && it.gramos <= PORCION[f.categoria].max);
        assert.equal(it.estado, 'crudo');
        if (/aceite/.test(f.nombre)) assert.ok(it.gramos <= 15, 'el aceite es solo aderezo');
      }
    }
  }
  assert.ok(items > 70);
  // proteína primero: cada almuerzo y cena trae una proteína principal
  for (const d of res.dias) for (const c of ['almuerzo', 'cena']) {
    const cats = (d.comidas[c] || []).map((i) => seed.find((f) => f.id === i.food_id).categoria);
    assert.ok(cats.some((k) => ['ave', 'vacuno', 'pescado', 'huevo', 'legumbre'].includes(k)), `${d.fecha} ${c}: ${cats}`);
  }
  // variedad: el almuerzo no repite la misma proteína los 7 días; ninguna proteína principal pasa de 2 veces
  const prot = (c) => res.dias.map((d) => (d.comidas[c] || []).map((i) => i.food_id).find((id) => ['pechuga-de-pollo-sin-piel', 'posta-rosada', 'merluza', 'salmon', 'huevo-entero'].includes(id)));
  assert.ok(new Set(prot('almuerzo')).size >= 3);
  assert.ok(new Set(prot('cena')).size >= 2);
  const veces = {};
  for (const d of res.dias) for (const l of Object.values(d.comidas)) for (const i of l) veces[i.food_id] = (veces[i.food_id] || 0) + 1;
  // con solo 4 proteínas para 14 comidas fuertes se repiten, pero se reparten parejo y la app avisa
  for (const id of ['pechuga-de-pollo-sin-piel', 'posta-rosada', 'merluza', 'salmon']) assert.ok((veces[id] || 0) <= 4, `${id} ${veces[id]}`);
  assert.ok(res.avisos.some((a) => /se repiten más de 2 veces/.test(a)));
  assert.ok(new Set(res.dias.map((d) => JSON.stringify(d.comidas.desayuno))).size >= 4, 'los desayunos cambian de un día a otro');
});

test('plan: con elección solo en una comida, las demás siguen con favoritos y usados; y es determinista', () => {
  const res = gen({ desayuno: ['huevo-entero', 'avena', 'platano'] }, { favoritos: ['pechuga-de-pollo-sin-piel', 'arroz-blanco', 'brocoli', 'platano', 'manzana', 'yogur-natural', 'marraqueta'] });
  for (const d of res.dias) {
    for (const i of d.comidas.desayuno || []) assert.ok(['huevo-entero', 'avena', 'platano'].includes(i.food_id));
    for (const c of ['almuerzo', 'cena']) for (const i of d.comidas[c] || []) assert.ok(!['avena'].includes(i.food_id), `${c} usó ${i.food_id}`);
  }
  assert.deepEqual(gen(PC).dias.map((d) => d.comidas), gen(PC).dias.map((d) => d.comidas));
});

test('plan: elegir solo corte propio (alimento c-…) y sin selección vuelve al comportamiento de siempre', async () => {
  const api = nueva();
  const chips = construirChips({ foods: await api.foods.catalog(), cortes, productos });
  const posta = chips.find((c) => c.nombre === 'Posta negra');
  const prefs = await guardarSeleccion(api, chips, { desayuno: [], almuerzo: [posta.key, 'arroz-blanco', 'brocoli'], once: [], cena: [], snack: [] }, prefsVacias());
  const foods = await api.foods.catalog();
  const r = completarSemana({ fechas: FECHAS.slice(0, 2), metas: METAS, plan: {}, favoritos: ['pechuga-de-pollo-sin-piel', 'arroz-blanco', 'brocoli', 'manzana'], usados: new Map(), catalogo: foods, prefs });
  const alm = r.dias.flatMap((d) => d.comidas.almuerzo || []).map((i) => i.food_id);
  assert.ok(alm.some((id) => id.startsWith('c-posta-negra')));
  assert.ok(alm.every((id) => id.startsWith('c-posta-negra') || ['arroz-blanco', 'brocoli'].includes(id)));
  const sin = completarSemana({ fechas: FECHAS, metas: METAS, plan: {}, favoritos: ['pechuga-de-pollo-sin-piel', 'arroz-blanco', 'brocoli', 'platano', 'avena'], usados: new Map(), catalogo: seed });
  const vacia = completarSemana({ fechas: FECHAS, metas: METAS, plan: {}, favoritos: ['pechuga-de-pollo-sin-piel', 'arroz-blanco', 'brocoli', 'platano', 'avena'], usados: new Map(), catalogo: seed, prefs: { ...prefsVacias(), porComida: {} } });
  assert.deepEqual(vacia.dias.map((d) => d.comidas), sin.dias.map((d) => d.comidas));
  assert.equal(grupoDe(seed[0]) != null, true);
});
