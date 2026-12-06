import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withIds, createLocalApi, validarPrefs } from '../../src/lib/local.js';
import {
  completarSemana, grupoDe, GRUPOS, GRUPO_DE_CATEGORIA, sugerirSeleccion, resumenPrefs, textoResumenPrefs, prefsVacias, totalDia, diasSemana, PORCION,
} from '../../src/lib/plan.js';
import { alimentosPorGrupo, chipsHtml } from '../../src/ui/planprefs.js';

const seedRaw = JSON.parse(readFileSync(new URL('../../data/catalog/seed.json', import.meta.url), 'utf8'));
const seed = withIds(seedRaw);
const porId = (id) => seed.find((f) => f.id === id);
const FECHAS = diasSemana('2026-12-07');
const METAS = { k: 2300, p: 160 };
const SEL = {
  carnes: ['pechuga-de-pollo-sin-piel', 'posta-rosada', 'trutro-corto-sin-piel', 'filete-de-cerdo', 'carne-molida-de-vacuno-10-grasa'],
  pescados: ['merluza', 'salmon'],
  legumbres: ['lentejas', 'garbanzos'],
  huevos: ['huevo-entero'],
  lacteos: ['yogur-griego-natural', 'leche-semidescremada'],
  granos: ['arroz-blanco', 'avena', 'marraqueta', 'papa'],
  verduras: ['tomate', 'brocoli', 'lechuga'],
  frutas: ['platano', 'manzana'],
  grasas: ['palta-hass'],
};
const idsDe = (sel) => new Set(Object.values(sel).flat());
const idsUsados = (res) => res.dias.flatMap((d) => Object.values(d.comidas).flat().map((i) => i.food_id));
const gen = (prefs, extra = {}) => completarSemana({ fechas: FECHAS, metas: METAS, plan: {}, favoritos: ['arroz-blanco', 'pollo'], usados: new Map(), catalogo: seed, prefs, ...extra });
const cuentaGrupo = (res, g) => idsUsados(res).filter((id) => grupoDe(porId(id)) === g).length;

test('mapeo: todas las categorías del catálogo caen en un grupo conocido', () => {
  const ids = new Set(GRUPOS.map(([g]) => g));
  for (const f of seed) assert.ok(ids.has(grupoDe(f)), `${f.nombre} (${f.categoria})`);
  assert.ok(Object.values(GRUPO_DE_CATEGORIA).every((g) => ids.has(g)));
  assert.equal(grupoDe(porId('merluza')), 'pescados');
  assert.equal(grupoDe(porId('papa')), 'granos');
});

test('compatibilidad: sin prefs, con prefs vacías o con solo excluidos se parte de favoritos y usados', () => {
  const base = completarSemana({ fechas: FECHAS, metas: METAS, plan: {}, favoritos: ['pechuga-de-pollo-sin-piel', 'arroz-blanco', 'brocoli', 'platano', 'avena'], usados: new Map(), catalogo: seed });
  const igual = completarSemana({ fechas: FECHAS, metas: METAS, plan: {}, favoritos: ['pechuga-de-pollo-sin-piel', 'arroz-blanco', 'brocoli', 'platano', 'avena'], usados: new Map(), catalogo: seed, prefs: prefsVacias() });
  assert.deepEqual(igual.dias.map((d) => d.comidas), base.dias.map((d) => d.comidas));
  const sinArroz = completarSemana({ fechas: FECHAS, metas: METAS, plan: {}, favoritos: ['pechuga-de-pollo-sin-piel', 'arroz-blanco', 'brocoli', 'platano', 'avena'], usados: new Map(), catalogo: seed, prefs: { excluidos: ['arroz-blanco'] } });
  assert.ok(!idsUsados(sinArroz).includes('arroz-blanco'));
});

test('con selección, solo se usan alimentos elegidos y se cumplen las reglas de siempre', () => {
  const res = gen({ seleccion: SEL, frecuencia: {}, excluidos: [] });
  const permitidos = idsDe(SEL);
  const usados = idsUsados(res);
  assert.ok(usados.length > 40);
  for (const id of usados) assert.ok(permitidos.has(id), `fuera de la selección: ${id}`);
  assert.ok(!usados.includes('pollo'));
  for (const d of res.dias) {
    assert.ok(d.cumple, `${d.fecha}: ${d.total.k} kcal / ${d.total.p} g`);
    for (const [comida, items] of Object.entries(d.comidas)) {
      for (const it of items) {
        const f = porId(it.food_id);
        assert.equal(it.gramos % 5, 0);
        assert.ok(it.gramos >= PORCION[f.categoria].min && it.gramos <= PORCION[f.categoria].max);
        if ((comida === 'desayuno' || comida === 'once') && f.categoria === 'cereal') assert.match(f.nombre, /avena/i);
        if ((comida === 'almuerzo' || comida === 'cena') && f.categoria === 'cereal') assert.doesNotMatch(f.nombre, /avena/i);
      }
    }
  }
  const principales = new Map();
  for (const id of usados) if (['ave', 'vacuno', 'cerdo', 'pescado', 'legumbre'].includes(porId(id).categoria)) principales.set(id, (principales.get(id) || 0) + 1);
  for (const n of principales.values()) assert.ok(n <= 2);
  assert.deepEqual(res.avisos, []);
});

test('frecuencia: pescado 2 y legumbres 3 por semana se respetan', () => {
  const sel = { ...SEL, pescados: ['merluza', 'salmon'], legumbres: ['lentejas', 'garbanzos'], carnes: ['pechuga-de-pollo-sin-piel', 'posta-rosada', 'trutro-corto-sin-piel', 'filete-de-cerdo', 'carne-molida-de-vacuno-10-grasa'] };
  const res = gen({ seleccion: sel, frecuencia: { pescados: 2, legumbres: 3 }, excluidos: [] });
  assert.equal(cuentaGrupo(res, 'pescados'), 2);
  assert.equal(cuentaGrupo(res, 'legumbres'), 3);
  assert.deepEqual(res.avisos, []);
  // tope: 0 veces = no se usa
  const sin = gen({ seleccion: sel, frecuencia: { pescados: 0 }, excluidos: [] });
  assert.equal(cuentaGrupo(sin, 'pescados'), 0);
  // lo ya planeado cuenta
  const plan = { '2026-12-07': { almuerzo: [{ food_id: 'merluza', nombre: 'Merluza', gramos: 150, estado: 'crudo' }] } };
  const con = gen({ seleccion: sel, frecuencia: { pescados: 2 }, excluidos: [] }, { plan });
  assert.equal(cuentaGrupo(con, 'pescados'), 1);
});

test('frecuencia que no se alcanza avisa en español', () => {
  const sel = { ...SEL, legumbres: ['lentejas'] }; // una sola legumbre: tope de 2 repeticiones
  const res = gen({ seleccion: sel, frecuencia: { legumbres: 3 }, excluidos: [] });
  assert.equal(cuentaGrupo(res, 'legumbres'), 2);
  assert.ok(res.avisos.some((a) => a.startsWith('Legumbres: pediste 3 veces por semana y quedó en 2')), res.avisos.join(' | '));
});

test('excluidos nunca se usan, ni aunque estén seleccionados', () => {
  const res = gen({ seleccion: SEL, frecuencia: {}, excluidos: ['salmon', 'arroz-blanco', 'huevo-entero'] });
  const usados = idsUsados(res);
  for (const id of ['salmon', 'arroz-blanco', 'huevo-entero']) assert.ok(!usados.includes(id), id);
  assert.ok(usados.includes('merluza') || usados.includes('lentejas'));
});

test('grupo sin alimentos seleccionados no se usa', () => {
  const { pescados, ...sinPescado } = SEL;
  const res = gen({ seleccion: sinPescado, frecuencia: { pescados: 2 }, excluidos: [] });
  assert.equal(cuentaGrupo(res, 'pescados'), 0);
  assert.ok(res.dias.some((d) => d.agregados > 0));
  assert.ok(!res.avisos.some((a) => /Pescados y mariscos: pediste/.test(a)));
  const vacio = gen({ seleccion: { ...SEL, pescados: [] }, frecuencia: {}, excluidos: [] });
  assert.equal(cuentaGrupo(vacio, 'pescados'), 0);
});

test('selección insuficiente: avisa qué grupo falta y no inventa alimentos', () => {
  const sel = { carnes: ['pechuga-de-pollo-sin-piel', 'posta-rosada'], verduras: ['tomate'] }; // sin granos, lácteos ni fruta
  const res = gen({ seleccion: sel, frecuencia: {}, excluidos: [] });
  const permitidos = idsDe(sel);
  for (const id of idsUsados(res)) assert.ok(permitidos.has(id), id);
  const txt = res.avisos.join(' | ');
  assert.match(txt, /Falta elegir alimentos de Granos y cereales/);
  assert.match(txt, /no llegan a ±5 %/);
  assert.match(txt, /Faltan alimentos principales distintos/);
});

test('selección que no existe o toda excluida avisa sin proponer nada', () => {
  const res = gen({ seleccion: { carnes: ['no-existe'] }, frecuencia: {}, excluidos: [] });
  assert.equal(res.dias.reduce((a, d) => a + d.agregados, 0), 0);
  assert.match(res.avisos[0], /Ninguno de los alimentos seleccionados/);
  const ex = gen({ seleccion: { carnes: ['posta-rosada'] }, excluidos: ['posta-rosada'] });
  assert.equal(ex.dias.reduce((a, d) => a + d.agregados, 0), 0);
});

test('fruta, verdura y lácteo pueden ser acompañamiento si falta verdura', () => {
  const sel = { carnes: ['pechuga-de-pollo-sin-piel', 'posta-rosada'], pescados: ['merluza'], granos: ['arroz-blanco', 'fideos-secos', 'avena', 'marraqueta'], frutas: ['manzana'], lacteos: ['yogur-griego-natural'] };
  const res = gen({ seleccion: sel, frecuencia: {}, excluidos: [] });
  const almuerzos = res.dias.flatMap((d) => d.comidas.almuerzo || []);
  assert.ok(almuerzos.some((i) => ['fruta', 'lacteo'].includes(porId(i.food_id).categoria)));
  assert.ok(!res.avisos.some((a) => /Verduras/.test(a) && /almuerzo/.test(a)));
});

test('sugerirSeleccion elige 3-5 alimentos comunes por grupo y resumen', () => {
  const s = sugerirSeleccion(seed);
  for (const g of ['carnes', 'pescados', 'huevos', 'lacteos', 'legumbres', 'granos', 'frutas']) assert.ok(s[g] && s[g].length >= 1 && s[g].length <= 5, g);
  for (const [g, ids] of Object.entries(s)) for (const id of ids) assert.equal(grupoDe(porId(id)), g);
  assert.ok(s.carnes.includes('pechuga-de-pollo-sin-piel'));
  const r = gen({ seleccion: s, frecuencia: {}, excluidos: [] });
  assert.ok(r.dias.filter((d) => d.cumple).length >= 6);
  assert.deepEqual(resumenPrefs({ seleccion: { carnes: ['a', 'b'], frutas: ['c'] } }), { alimentos: 3, grupos: 2 });
  assert.equal(textoResumenPrefs({ seleccion: { carnes: ['a', 'b'], frutas: ['c'] } }), '3 alimentos en 2 grupos');
  assert.equal(textoResumenPrefs({ seleccion: { carnes: ['a'] } }), '1 alimento en 1 grupo');
  assert.match(textoResumenPrefs(prefsVacias()), /Sin selección/);
});

test('planprefs UI: alimentos por grupo con propios y favoritos primero, y escape de texto', () => {
  const cat = [...seed, { id: 'c-1', nombre: '<b>Mío</b>', categoria: 'ave', per100: { k: 100, p: 20, c: 0, g: 1 }, visibilidad: 'privado' }];
  const g = alimentosPorGrupo(cat, ['posta-rosada']);
  assert.equal(g.carnes[0].id, 'c-1');
  assert.equal(g.carnes[1].id, 'posta-rosada');
  assert.ok(!g.otros.some((f) => f.categoria === 'bebida'));
  const html = chipsHtml(g.carnes, new Set(['c-1']), { favs: ['posta-rosada'] });
  assert.ok(!html.includes('<b>Mío'));
  assert.match(html, /aria-pressed="true"/);
  assert.match(chipsHtml(g.carnes, new Set(), { busqueda: 'zzzz' }), /No hay alimentos/);
  assert.match(chipsHtml(g.carnes, new Set(), { busqueda: 'POSTA' }), /posta-rosada/);
});

// ---- local.js ----
const memStorage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
const nueva = (storage = memStorage()) => createLocalApi({ storage, loadSeed: async () => structuredClone(seedRaw.slice(0, 5)) });

test('getPrefs/setPrefs: valores por defecto, normalización y persistencia', async () => {
  const storage = memStorage();
  const api = nueva(storage);
  assert.deepEqual(await api.plan.getPrefs(), prefsVacias());
  const r = await api.plan.setPrefs({ seleccion: { carnes: ['a', 'a', 'b'], pescados: [], frutas: ['x'] }, frecuencia: { pescados: 2 }, excluidos: ['x', 'z'] });
  assert.deepEqual(r, { seleccion: { carnes: ['a', 'b'] }, frecuencia: { pescados: 2 }, excluidos: ['x', 'z'] }); // x excluido sale de la selección
  const otra = nueva(storage);
  assert.deepEqual(await otra.plan.getPrefs(), r);
  const copia = await otra.plan.getPrefs(); copia.seleccion.carnes.push('q');
  assert.deepEqual((await otra.plan.getPrefs()).seleccion.carnes, ['a', 'b']);
});

test('setPrefs rechaza grupos, frecuencias e ids no válidos y respeta límites', async () => {
  const api = nueva();
  for (const mal of [null, [], { seleccion: { inventado: ['a'] } }, { seleccion: { carnes: 'a' } }, { seleccion: { carnes: [1] } }, { frecuencia: { carnes: 15 } },
    { frecuencia: { carnes: 1.5 } }, { frecuencia: { carnes: -1 } }, { excluidos: [''] }, { excluidos: ['__proto__'] }, { excluidos: Array.from({ length: 501 }, (_, i) => `a${i}`) },
    { seleccion: { carnes: Array.from({ length: 301 }, (_, i) => `a${i}`) } }]) {
    await assert.rejects(() => api.plan.setPrefs(mal), undefined, JSON.stringify(mal).slice(0, 60));
  }
  assert.deepEqual(await api.plan.getPrefs(), prefsVacias());
  assert.deepEqual(validarPrefs({}), prefsVacias());
});

test('respaldo: planPrefs se exporta e importa; respaldos viejos sin él quedan vacíos; inválidos se rechazan', async () => {
  const a = nueva();
  await a.plan.setPrefs({ seleccion: { legumbres: ['lentejas'] }, frecuencia: { legumbres: 3 }, excluidos: ['higado-de-pollo'] });
  const dump = await a.backup.exportJson();
  assert.deepEqual(dump.data.planPrefs.frecuencia, { legumbres: 3 });
  const b = nueva();
  await b.backup.importJson(JSON.parse(JSON.stringify(dump)));
  assert.deepEqual(await b.plan.getPrefs(), await a.plan.getPrefs());
  const viejo = JSON.parse(JSON.stringify(dump)); delete viejo.data.planPrefs;
  await b.backup.importJson(viejo);
  assert.deepEqual(await b.plan.getPrefs(), prefsVacias());
  for (const mal of [{ seleccion: { inventado: ['a'] } }, { frecuencia: { carnes: 99 } }, 'x', { excluidos: [3] }]) {
    const d = JSON.parse(JSON.stringify(dump)); d.data.planPrefs = mal;
    await assert.rejects(() => b.backup.importJson(d), /no es un respaldo/);
  }
});
