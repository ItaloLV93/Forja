import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  expandirCortes, crearIndiceCortes, buscarEnCortes, buscarCortes, olvidarCortes, alimentoDesdeCorte, asegurarCorte, buscarPropioCorte, aliasDe,
  textoNotaCorte, GRUPOS, NOMBRE_GRUPO, LEYENDA_FUENTE, CATEGORIA_DE_GRUPO, porcionesDeCorte,
} from '../../src/lib/cortes.js';
import { estadoDe, metodoConversion, etiquetaEstado, cocidoACrudo, buscarAlimentos } from '../../src/lib/estado.js';
import { entryMacros, rendDe, methodsFor } from '../../src/lib/cooking.js';
import { YIELDS } from '../../src/lib/yields.js';
import { createLocalApi } from '../../src/lib/local.js';
import { textoPeso, corteHtml, resultadoHtml, leyendaTienda, estadoHtml, foodDeCorte } from '../../src/ui/addfood.js';
import { creditosView, CREDITOS } from '../../src/ui/creditos.js';
import { seccionesCortes } from '../../src/ui/addfood.js';
import { emojiGrupo, emojiAlimento } from '../../src/ui/iconos.js';
import { seccionDe } from '../../src/lib/compras.js';
import { grupoDe, limpiarNota, construir, desdeCompacto, combinar } from '../../scripts/build_cortes.mjs';

const ruta = new URL('../../data/cortes_cl.json', import.meta.url);
const json = JSON.parse(fs.readFileSync(ruta, 'utf8'));
const cortes = expandirCortes(json);
const indice = crearIndiceCortes(cortes);
const buscar = (q, n) => buscarEnCortes(indice, q, n);
const nom = (q) => buscar(q).map((c) => `${c.nombre} (${c.estado})`);
const memStorage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const api = () => createLocalApi({ storage: memStorage(), loadSeed: async () => [{ id: 's-1', nombre: 'Manzana', categoria: 'fruta', listo: false, per100: { k: 52, p: 0.3, c: 14, g: 0.2 } }] });
const corte = (nombre, estado) => cortes.find((c) => c.nombre === nombre && c.estado === estado);

test('datos: 184 cortes, sin precios, tamaño razonable para el precache', () => {
  assert.equal(json.items.length, 184);
  assert.equal(cortes.length, 184, 'ninguna fila se descarta');
  assert.ok(fs.statSync(ruta).size < 30 * 1024, 'menos de 30 KB');
  assert.equal(new Set(cortes.map((c) => c.clave)).size, 184, 'claves únicas (nombre + estado)');
  assert.ok(!/precio|price|\$/i.test(fs.readFileSync(ruta, 'utf8')), 'sin precios en el archivo');
  for (const c of cortes) { assert.ok(['crudo', 'cocido'].includes(c.estado)); assert.ok(c.nota); assert.ok(GRUPOS.includes(c.grupo)); }
  // cada corte con ambos estados: crudo y cocido son entradas distintas
  assert.ok(corte('Posta negra', 'crudo') && corte('Posta negra', 'cocido'));
});

test('orden: vacuno, cerdo y cordero, aves, pescados, mariscos, huevos, embutidos', () => {
  const orden = cortes.map((c) => GRUPOS.indexOf(c.grupo));
  assert.deepEqual(orden, [...orden].sort((a, b) => a - b));
  assert.equal(cortes[0].grupo, 'vacuno'); assert.equal(cortes.at(-1).grupo, 'embutidos');
  assert.ok(cortes.findLast((c) => c.grupo === 'huevo') && cortes.findLast((c) => c.grupo === 'huevo').orden < cortes.find((c) => c.grupo === 'embutidos').orden, 'embutidos va después de huevos');
  const ids = nom('lomo').map((s) => s.split(' (')[0]);
  assert.ok(ids.indexOf('Lomo vetado') < ids.indexOf('Cerdo lomo') && ids.indexOf('Cerdo lomo') < ids.indexOf('Cordero lomo'));
});

test('búsqueda: posta negra, guachalomo, locos, salmon crudo', () => {
  assert.deepEqual(nom('posta negra'), ['Posta negra (crudo)', 'Posta negra (cocido)']);
  assert.deepEqual(nom('guachalomo'), ['Huachalomo (crudo)', 'Huachalomo (cocido)']);
  assert.deepEqual(nom('locos'), ['Loco (crudo)'], 'sin mezclar "lomo" aproximado');
  assert.deepEqual(nom('salmon crudo'), ['Salmón atlántico (cultivo) (crudo)', 'Salmón coho (cultivo) (crudo)']);
  assert.deepEqual(nom('SALMÓN cocido').map((s) => s.includes('(cocido)')), [true, true]);
});

test('búsqueda: tapapecho, lomo vetado, pollo, machas, pulpo, huevo y alias chilenos', () => {
  assert.equal(nom('tapapecho').length, 2);
  assert.deepEqual(nom('tapa pecho'), nom('tapapecho'));
  assert.deepEqual(nom('tapa pecho'), nom('TAPAPECHO'));
  assert.deepEqual(nom('lomo vetado'), ['Lomo vetado (crudo)', 'Lomo vetado (cocido)']);
  assert.ok(nom('pollo').length >= 20 && nom('pollo').every((s) => /^Pollo/.test(s)));
  assert.deepEqual(nom('machas').map((s) => s.split(' (')[0]), ['Machas y almejas', 'Machas y almejas']);
  assert.deepEqual(nom('almejas'), nom('machas'));
  assert.deepEqual(nom('pulpo').map((s) => s.split(' (')[0]), ['Pulpo', 'Pulpo'], 'pulpa de cerdo no se mezcla');
  assert.ok(nom('huevo').some((s) => /^Huevo entero/.test(s)) && !nom('huevo').some((s) => /Huevas/.test(s)));
  assert.ok(nom('trutro').some((s) => /trutro/i.test(s)));
  assert.ok(nom('pechuga').some((s) => /^Pollo pechuga sin piel/.test(s)));
  assert.ok(nom('filete').some((s) => /^Filete/.test(s)) && nom('filete')[0].startsWith('Filete'));
  assert.deepEqual(nom('choritos'), nom('mejillones'));
  assert.deepEqual(nom('camarones'), nom('gambas'));
  assert.deepEqual(nom('jibia'), ['Calamar (crudo)']);
  for (const q of ['congrio', 'reineta', 'lomo liso', 'posta rosada', 'osobuco', 'plateada', 'sierra', 'ostion', 'jaiba', 'centolla']) assert.ok(nom(q).length >= 1, q);
  assert.ok(nom('chancho').every((s) => /^Cerdo/.test(s)) && nom('chancho').length >= 7);
  assert.deepEqual(nom('xyzzy'), []);
});

test('alias: se normalizan y no repiten palabras', () => {
  assert.match(aliasDe('Huachalomo', 'vacuno'), /guachalomo/);
  assert.match(aliasDe('Tapapecho', 'vacuno'), /tapa pecho/);
  assert.match(aliasDe('Calamar', 'marisco'), /jibia/);
  const a = aliasDe('Camarón', 'marisco').split(' ');
  assert.equal(new Set(a).size, a.length);
});

test('alimentoDesdeCorte: crudo se cocina (sin factor propio), cocido se registra tal cual; sin precio ni marca', () => {
  const cr = alimentoDesdeCorte(corte('Posta negra', 'crudo'));
  assert.equal(cr.categoria, 'vacuno'); assert.equal(cr.listo, false); assert.equal(cr.estado, 'crudo'); assert.equal(cr.origen, 'corte');
  assert.equal(cr.marca, null); assert.equal(cr.url, null); assert.equal(cr.tienda, 'USDA SR Legacy'); assert.equal(cr.grupo, 'vacuno');
  assert.deepEqual(cr.per100, { k: 163.5, p: 21.4, c: 0, g: 8 });
  assert.match(cr.nota, /bottom round/);
  assert.ok(cr.sinonimos.includes('res') && !('precio' in cr));
  const co = alimentoDesdeCorte(corte('Posta negra', 'cocido'));
  assert.equal(co.listo, true); assert.equal(co.estado, 'cocido');
  assert.equal(alimentoDesdeCorte(corte('Cordero lomo', 'crudo')).categoria, 'vacuno', 'cordero usa los factores de las carnes rojas');
  assert.equal(alimentoDesdeCorte(corte('Loco', 'crudo')).categoria, 'marisco');
  assert.equal(alimentoDesdeCorte(corte('Loco', 'crudo')).seccion_compra, 'pescaderia');
  assert.equal(porcionesDeCorte(corte('Huevo entero', 'crudo'))[0].g, 50);
  assert.equal(porcionesDeCorte(corte('Pulpo', 'crudo'))[0].g, 100);
});

test('guardar: se crea una vez como alimento propio c-…, crudo y cocido son distintos y se reutilizan', async () => {
  const a = api();
  const c1 = await asegurarCorte(a, corte('Posta negra', 'crudo'));
  assert.match(c1.id, /^c-posta-negra/);
  const c2 = await asegurarCorte(a, corte('Posta negra', 'crudo'));
  assert.equal(c2.id, c1.id);
  const c3 = await asegurarCorte(a, corte('Posta negra', 'cocido'));
  assert.notEqual(c3.id, c1.id);
  assert.equal((await a.foods.catalog()).filter((f) => f.id.startsWith('c-')).length, 2);
  assert.equal(buscarPropioCorte(await a.foods.catalog(), corte('Posta negra', 'cocido')).id, c3.id);
  assert.equal(buscarPropioCorte(await a.foods.catalog(), corte('Posta rosada', 'crudo')), null);
  // el alimento guardado se encuentra con el alias chileno y conserva nota y grupo
  const g = await asegurarCorte(a, corte('Huachalomo', 'crudo'));
  const cat = await a.foods.catalog();
  assert.equal(buscarAlimentos('guachalomo', cat)[0].id, g.id);
  assert.equal(g.origen, 'corte'); assert.equal(g.grupo, 'vacuno'); assert.match(g.nota, /chuck arm pot roast/);
  // respaldo: se exporta e importa con los campos nuevos
  const b = api();
  await b.backup.importJson(await a.backup.exportJson());
  const g2 = (await b.foods.catalog()).find((f) => f.id === g.id);
  assert.equal(g2.nota, g.nota); assert.equal(g2.grupo, 'vacuno'); assert.equal(g2.origen, 'corte');
});

test('conversión cocido a crudo: carnes, aves, pescados, mariscos y huevos crudos tienen factor', async () => {
  const a = api();
  const f = await asegurarCorte(a, corte('Posta negra', 'crudo'));
  assert.equal(estadoDe(f), 'crudo');
  assert.equal(metodoConversion(f), 'hervido');
  assert.equal(rendDe(f, 'plancha'), 0.72);
  const m = entryMacros({ food: f, metodo: 'plancha', pesadoComo: 'preparado', gramos: 150 });
  assert.equal(m.gramosCrudoEq, 208.3, '150 g cocido ≈ 208 g crudo');
  assert.equal(m.k, Math.round(163.5 * 208.3 / 100));
  assert.equal(textoPeso(f, 'plancha', { pesadoComo: 'preparado', g: 150, m }), '150 g cocido ≈ 208 g crudo');
  assert.equal(cocidoACrudo(150, 0.72), 150 / 0.72);
  // pesado crudo con el mismo método: gramos tal cual
  assert.equal(entryMacros({ food: f, metodo: 'plancha', pesadoComo: 'crudo', gramos: 150 }).gramosCrudoEq, 150);
  // el cocido es listo: no se convierte
  const co = await asegurarCorte(a, corte('Posta negra', 'cocido'));
  assert.equal(metodoConversion(co), null); assert.deepEqual(methodsFor(co.categoria, co), ['crudo']);
  for (const [n, rend] of [['Pollo pechuga sin piel', 0.75], ['Cerdo lomo', 0.72], ['Salmón coho (cultivo)', 0.80], ['Camarón', 0.70], ['Pulpo', 0.70], ['Huevo entero', 0.92]]) {
    const x = await asegurarCorte(a, corte(n, 'crudo'));
    assert.equal(rendDe(x, 'plancha'), rend, n);
    assert.ok(metodoConversion(x), `${n} se puede pesar cocido`);
  }
  for (const c of cortes.filter((x) => x.estado === 'crudo')) assert.ok(YIELDS[c.categoria] && Object.keys(YIELDS[c.categoria]).length, `${c.nombre}: sin factores para ${c.categoria}`);
  assert.ok(YIELDS.marisco.hervido.rend > 0 && YIELDS.marisco.frito.grasaAbs > 0);
});

test('detalle y listas: chip Crudo/Cocido, leyenda de la fuente y nota del corte equivalente; sin precios', async () => {
  const c = corte('Lomo vetado', 'cocido');
  const html = corteHtml(c, 3);
  assert.match(html, /data-cid="3"/); assert.match(html, /chip-sm estado grande/); assert.match(html, />Cocido</); assert.match(html, /🥩/);
  assert.match(corteHtml(corte('Salmón coho (cultivo)', 'crudo'), 0), /🐟[\s\S]*>Crudo</);
  assert.match(corteHtml(corte('Camarón', 'crudo'), 0), /🦐/); assert.match(corteHtml(corte('Pollo muslo con piel', 'crudo'), 0), /🍗/); assert.match(corteHtml(corte('Huevo entero', 'crudo'), 0), /🥚/);
  assert.ok(!/\$|precio/i.test(html));
  const virtual = foodDeCorte(c);
  assert.match(virtual.id, /^k:/); assert.equal(esPropioVirtual(virtual), false);
  const guardado = await asegurarCorte(api(), c);
  const ley = leyendaTienda(guardado);
  assert.ok(ley.includes(LEYENDA_FUENTE)); assert.match(ley, /Corte USDA equivalente: ribeye · 44 muestras\./); assert.match(ley, /Cocido: asado, hervido o a la plancha/);
  assert.match(estadoHtml(guardado), /grande[\s\S]*Cocido/);
  assert.match(resultadoHtml(guardado, { fav: false }), /Propio[\s\S]*estado grande/);
  assert.equal(etiquetaEstado(guardado), 'Cocido');
  assert.equal(textoNotaCorte({ origen: 'etiqueta' }), '');
  assert.equal(leyendaTienda({ tienda: 'Jumbo' }).includes('Jumbo'), true, 'productos de tienda sin cambios');
});
const esPropioVirtual = (f) => f.id.startsWith('c-');

test('carga perezosa: fetch inyectado y falla sin lanzar', async () => {
  olvidarCortes();
  assert.deepEqual(await buscarCortes('loco', { fetchFn: async () => ({ ok: false }) }), []);
  olvidarCortes();
  const r = await buscarCortes('loco', { fetchFn: async () => ({ ok: true, json: async () => json }) });
  assert.equal(r[0].nombre, 'Loco');
  olvidarCortes();
});

test('respaldo antiguo (sin cortes, sin nota ni grupo) sigue importando y los campos nuevos se validan', async () => {
  const a = api();
  const viejo = { app: 'forja', v: 1, data: { foods: [{ id: 'c-pollo-v', nombre: 'Pollo mío', categoria: 'ave', listo: false, per100: { k: 120, p: 22, c: 0, g: 3 } }], diary: [] } };
  assert.equal((await a.backup.importJson(viejo)).alimentos, 1);
  const f = (await a.foods.catalog()).find((x) => x.id === 'c-pollo-v');
  assert.equal(f.origen, undefined); assert.equal(f.grupo, undefined);
  assert.equal(await buscarPropioCorte(await a.foods.catalog(), corte('Posta negra', 'crudo')), null);
  assert.equal(estadoDe(f), 'crudo');
  assert.equal(rendDe(f, 'plancha'), 0.75);
  await assert.rejects(a.foods.createCustom({ nombre: 'X', per100: { k: 1, p: 0, c: 0, g: 0 }, nota: 'x'.repeat(201) }), /nota/);
  await assert.rejects(a.foods.createCustom({ nombre: 'X', per100: { k: 1, p: 0, c: 0, g: 0 }, grupo: 'x'.repeat(13) }), /grupo/);
});

test('script de datos: grupos, nota limpia y orden', () => {
  assert.equal(grupoDe('Loco'), 'marisco'); assert.equal(grupoDe('Huevas de pescado'), 'pescado'); assert.equal(grupoDe('Clara de huevo'), 'huevo');
  assert.equal(grupoDe('Pato (con piel)'), 'ave'); assert.equal(grupoDe('Cordero pierna'), 'cordero'); assert.equal(grupoDe('Ternera pierna'), 'vacuno');
  assert.equal(limpiarNota('USDA bottom round; mediana de 6 muestra(s) USDA SR Legacy; cocido (asado/hervido/plancha)'), 'bottom round · 6 muestras');
  assert.equal(limpiarNota('USDA tenderloin; mediana de 1 muestra(s) USDA SR Legacy'), 'tenderloin · 1 muestra');
  assert.equal(limpiarNota('USDA huevo entero cocido duro'), 'huevo entero cocido duro');
  const out = construir([
    { n: 'Pollo X', k: 1, p: 1, c: 0, g: 0, estado: 'cocido', nota: 'USDA a' }, { n: 'Posta X', k: 1, p: 1, c: 0, g: 0, estado: 'cocido', nota: 'USDA b' },
    { n: 'Posta X', k: 1, p: 1, c: 0, g: 0, estado: 'crudo', nota: 'USDA c' },
  ]);
  assert.deepEqual(out.items.map((r) => `${r[0]}/${r[6]}`), ['Posta X/crudo', 'Posta X/cocido', 'Pollo X/cocido']);
});

test('créditos: Jumbo, Open Food Facts, All Nutrition, USDA y tempo-food-db (TempoLife, CC-BY-4.0)', () => {
  const h = creditosView();
  for (const t of ['Créditos y fuentes de datos', 'Jumbo', 'Open Food Facts', 'All Nutrition', 'USDA FoodData Central', 'tempo-food-db', 'TempoLife', 'CC-BY-4.0']) assert.ok(h.includes(t), t);
  assert.equal(CREDITOS.length, 5);
  assert.ok(CATEGORIA_DE_GRUPO.marisco === 'marisco');
});

// ---- Embutidos y fiambres ----
const emb = cortes.filter((c) => c.grupo === 'embutidos');

test('embutidos: 11 filas, todas con estado, nota USDA y valores por 100 g', () => {
  assert.equal(emb.length, 11);
  assert.deepEqual(emb.map((c) => c.nombre), ['Jamón cocido', 'Jamón de pavo', 'Pechuga de pavo fileteada', 'Pollo fileteado', 'Vienesa', 'Mortadela', 'Salame', 'Paté', 'Tocino ahumado', 'Chorizo', 'Longaniza']);
  for (const c of emb) { assert.ok(['crudo', 'cocido'].includes(c.estado)); assert.match(c.nota, / · \d+ muestras?$/); assert.equal(c.categoria, 'cerdo'); }
  // crudo solo chorizo y longaniza; el resto es fiambre listo para comer
  assert.deepEqual(emb.filter((c) => c.estado === 'crudo').map((c) => c.nombre), ['Chorizo', 'Longaniza']);
  assert.equal(corte('Jamón cocido', 'cocido').per100.p, 22.6);
  assert.match(corte('Chorizo', 'crudo').nota, /chorizo, link or ground, raw/);
  assert.equal(NOMBRE_GRUPO.embutidos, 'Embutidos');
});

test('búsqueda: jamon, vienesa, chorizo y otros embutidos devuelven filas con estado', () => {
  assert.deepEqual(nom('jamon'), ['Jamón cocido (cocido)', 'Jamón de pavo (cocido)']);
  assert.deepEqual(nom('vienesa'), ['Vienesa (cocido)']);
  assert.deepEqual(nom('vienesas'), ['Vienesa (cocido)']);
  assert.deepEqual(nom('chorizo'), ['Chorizo (crudo)']);
  assert.deepEqual(nom('longaniza'), ['Longaniza (crudo)']);
  assert.deepEqual(nom('pate'), ['Paté (cocido)']);
  assert.deepEqual(nom('salami'), ['Salame (cocido)']);
  assert.deepEqual(nom('tocino').filter((s) => /^Tocino/.test(s)), ['Tocino ahumado (cocido)']);
  assert.ok(nom('pechuga de pavo fileteada').includes('Pechuga de pavo fileteada (cocido)'));
  assert.equal(nom('fiambre').length, 11);
  for (const q of ['jamon', 'vienesa', 'chorizo']) for (const c of buscar(q)) assert.ok(c.estado);
});

test('embutidos: sección propia en la búsqueda, emoji, porción y sección de compra', () => {
  const html = seccionesCortes([corte('Posta negra', 'crudo'), corte('Vienesa', 'cocido'), corte('Jamón cocido', 'cocido')]);
  assert.ok(html.indexOf('Carnes, aves y pescados') < html.indexOf('Embutidos y fiambres'));
  assert.match(html, /data-cid="0"/); assert.match(html, /data-cid="1"/); assert.match(html, /data-cid="2"/);
  assert.ok(!seccionesCortes([corte('Posta negra', 'crudo')]).includes('Embutidos'));
  assert.ok(!seccionesCortes([corte('Vienesa', 'cocido')]).includes('Carnes, aves'));
  assert.equal(emojiGrupo('embutidos'), '🌭');
  const f = alimentoDesdeCorte(corte('Vienesa', 'cocido'));
  assert.equal(f.listo, true); assert.equal(f.estado, 'cocido'); assert.equal(f.grupo, 'embutidos'); assert.equal(emojiAlimento(f), '🌭');
  assert.equal(f.porciones[0].g, 40);
  assert.equal(seccionDe(f), 'carniceria');
  const ch = alimentoDesdeCorte(corte('Chorizo', 'crudo'));
  assert.equal(ch.listo, false); assert.equal(estadoDe(ch), 'crudo');
  assert.ok(rendDe(ch, 'plancha') > 0 && rendDe(ch, 'plancha') < 1);
});

test('embutidos: guardado como alimento propio y respaldo antiguo sin el grupo nuevo', async () => {
  const a = api();
  const f = await asegurarCorte(a, corte('Mortadela', 'cocido'));
  assert.equal(f.origen, 'corte'); assert.equal(f.grupo, 'embutidos');
  assert.equal((await asegurarCorte(a, corte('Mortadela', 'cocido'))).id, f.id, 'se reutiliza');
  // un archivo de cortes anterior (sin embutidos) sigue cargando; un grupo desconocido se descarta
  const antiguo = { ...json, items: json.items.filter((r) => r[1] !== 'embutidos') };
  assert.equal(expandirCortes(antiguo).length, 173);
  assert.equal(expandirCortes({ ...json, items: [...antiguo.items, ['Cosa', 'inexistente', 1, 1, 1, 1, 'cocido', 'x']] }).length, 173);
  // respaldo viejo con un corte guardado antes: se importa y no se mezcla con el embutido nuevo
  const viejo = { app: 'forja', v: 1, data: { foods: [{ id: 'c-huevo-v', nombre: 'Huevo entero', categoria: 'huevo', grupo: 'huevo', origen: 'corte', estado: 'crudo', listo: false, per100: { k: 143, p: 12.6, c: 0.7, g: 9.5 } }], diary: [] } };
  const b = api();
  assert.equal((await b.backup.importJson(viejo)).alimentos, 1);
  assert.equal(buscarPropioCorte(await b.foods.catalog(), corte('Huevo entero', 'crudo')).id, 'c-huevo-v');
  assert.equal(buscarPropioCorte(await b.foods.catalog(), corte('Vienesa', 'cocido')), null);
});

test('script de datos: grupo explícito, embutidos al final y regeneración desde el formato compacto', () => {
  const rows = [{ n: 'Posta X', k: 1, p: 1, c: 0, g: 0, estado: 'crudo', nota: 'USDA a' }];
  const extra = [{ n: 'Vienesa X', grupo: 'embutidos', k: 1, p: 1, c: 0, g: 0, estado: 'cocido', nota: 'USDA b' }, { n: 'Huevo X', k: 1, p: 1, c: 0, g: 0, estado: 'crudo', nota: 'USDA c' }];
  const out = construir(combinar(rows, extra));
  assert.deepEqual(out.items.map((r) => `${r[0]}/${r[1]}`), ['Posta X/vacuno', 'Huevo X/huevo', 'Vienesa X/embutidos']);
  assert.deepEqual(combinar(rows, [{ ...rows[0], k: 9 }]).map((r) => r.k), [9], 'mismo nombre y estado reemplaza');
  // regenerar desde el propio JSON no cambia nada
  assert.deepEqual(construir(desdeCompacto(json)).items, json.items);
});
