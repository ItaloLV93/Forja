import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  estadoDe, esSeco, etiquetaEstado, etiquetaPeso, etiquetaEntrada, estadoPesado, metodoConversion, cocidoACrudo, crudoACocido,
  textoEquivalencia, textoEquivalenciaCrudo, parsearConsulta, buscarAlimentos, AVISO_SECO,
} from '../../src/lib/estado.js';
import { expandir, crearIndice, buscarEnIndice, alimentoDesdeProducto, rendDeProducto, asegurarPropio } from '../../src/lib/productos.js';
import { entryMacros, rendDe } from '../../src/lib/cooking.js';
import { chipMetodo } from '../../src/lib/diario.js';
import { validarEtiqueta } from '../../src/lib/etiqueta.js';
import { validarFormAlimento } from '../../src/lib/crear.js';
import { createLocalApi } from '../../src/lib/local.js';
import { resultadoHtml, productoHtml, leyendaTienda, estadoHtml, opcionesHtml, textoPeso, conEstado } from '../../src/ui/addfood.js';
import { diaHtml } from '../../src/ui/plan.js';
import { REGLAS_ESTADO, estadoPorReglas, tiendaNormal, construir } from '../../scripts/build_productos.mjs';

const ruta = new URL('../../data/productos_cl.json', import.meta.url);
const json = JSON.parse(fs.readFileSync(ruta, 'utf8'));
const productos = expandir(json);
const indice = crearIndice(productos);
const nombres = (q, n = 15) => buscarEnIndice(indice, q, n).map((p) => `${p.nombre} | ${p.marca}`);
const prod = (marca, re) => productos.find((p) => p.marca === marca && re.test(p.nombre));
const memStorage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const seed = [
  { id: 's-pollo', nombre: 'Pechuga de pollo', categoria: 'ave', listo: false, per100: { k: 120, p: 22.5, c: 0, g: 2.6 } },
  { id: 's-fideos', nombre: 'Fideos secos', categoria: 'cereal', listo: false, rend: 2.3, per100: { k: 371, p: 13, c: 75, g: 1.5 } },
  { id: 's-harina', nombre: 'Harina de trigo', categoria: 'cereal', listo: true, per100: { k: 364, p: 10, c: 76, g: 1 } },
  { id: 's-manzana', nombre: 'Manzana', categoria: 'fruta', listo: false, per100: { k: 52, p: 0.3, c: 14, g: 0.2 } },
  { id: 's-pan', nombre: 'Pan de molde', categoria: 'pan', listo: true, per100: { k: 250, p: 8, c: 45, g: 3 } },
];

// ---- catálogo ampliado ----
test('catálogo ampliado: 1200 productos, formato v2 con columna estado y tamaño razonable para el SHELL', () => {
  assert.equal(json.v, 2);
  assert.ok(json.cols.includes('estado'));
  assert.equal(json.items.length, 1200);
  assert.equal(productos.length, 1200, 'ninguna fila se descarta al expandir');
  assert.equal(new Set(productos.map((p) => p.clave)).size, 1200, 'claves únicas');
  assert.ok(fs.statSync(ruta).size < 200 * 1024, 'menos de 200 KB');
  const cuenta = { crudo: 0, cocido: 0, '': 0 };
  for (const p of productos) cuenta[p.estado]++;
  assert.ok(cuenta.crudo > 90 && cuenta.cocido > 50 && cuenta[''] > 300, JSON.stringify(cuenta));
  assert.deepEqual([...new Set(productos.map((p) => p.tienda))].sort(), ['All Nutrition', 'Jumbo', 'Open Food Facts']);
  for (const p of productos) if (p.url) assert.match(p.url, /^https:\/\//);
});

test('búsqueda en el catálogo ampliado: avena quaker, proteina whey, leche colun', () => {
  const avena = nombres('avena quaker');
  assert.ok(avena.length >= 3 && avena.every((n) => /Avena/.test(n) && /Quaker/.test(n)), avena.join('\n'));
  assert.ok(prod('Quaker', /Avena Tradicional/).estado === 'crudo');
  const whey = nombres('proteina whey');
  assert.ok(whey.length >= 6 && whey.every((n) => /whey/i.test(n)), whey.join('\n'));
  assert.ok(whey.some((n) => /Optimum Nutrition/.test(n)) && whey.some((n) => /MuscleTech/.test(n)));
  const leche = nombres('leche colun');
  assert.ok(leche.length >= 4 && leche.slice(0, 4).every((n) => /Leche/.test(n) && /Colún/.test(n)), leche.join('\n'));
  assert.deepEqual(nombres('leche colún'), nombres('LECHE COLUN'));
});

test('búsqueda: palabra de estado filtra y no rompe la búsqueda por texto', () => {
  const crudos = buscarEnIndice(indice, 'pollo crudo', 30);
  assert.ok(crudos.length >= 7 && crudos.every((p) => p.estado === 'crudo'));
  assert.ok(crudos.slice(0, 7).every((p) => /pollo/i.test(`${p.nombre} ${p.marca}`)), 'los aproximados (polvos) van después de los exactos');
  const cocidos = buscarEnIndice(indice, 'pollo cocido', 30);
  assert.ok(cocidos.length >= 1 && cocidos.every((p) => p.estado === 'cocido') && cocidos.some((p) => /Pechuga de Pollo Cocida/.test(p.nombre)));
  assert.ok(buscarEnIndice(indice, 'cocido', 20).every((p) => p.estado === 'cocido'));
  assert.ok(buscarEnIndice(indice, 'seco lentejas', 20).every((p) => p.estado === 'crudo'));
  assert.ok(/lentejas/i.test(buscarEnIndice(indice, 'seco lentejas', 20)[0].nombre));
  // sin palabra de estado, igual que antes; si el filtro no deja nada se busca el texto tal cual
  assert.deepEqual(nombres('espirales carozzi'), buscarEnIndice(indice, 'espirales carozzi', 15).map((p) => `${p.nombre} | ${p.marca}`));
  assert.equal(buscarEnIndice(indice, 'coca cola crudo', 5).length, 0, 'ninguna bebida es cruda');
  assert.deepEqual(parsearConsulta('Pollo CRUDO'), { texto: 'pollo', estado: 'crudo' });
  assert.deepEqual(parsearConsulta('crudo cocido pollo'), { texto: 'crudo cocido pollo', estado: '' });
  assert.deepEqual(parsearConsulta('arroz'), { texto: 'arroz', estado: '' });
});

test('búsqueda de alimentos propios/seed con filtro de estado', () => {
  assert.deepEqual(buscarAlimentos('crudo', seed).map((f) => f.id).sort(), ['s-fideos', 's-harina', 's-pollo']);
  assert.deepEqual(buscarAlimentos('pollo crudo', seed).map((f) => f.id), ['s-pollo']);
  assert.deepEqual(buscarAlimentos('manzana', seed).map((f) => f.id), ['s-manzana']);
  assert.deepEqual(buscarAlimentos('pan cocido', seed).map((f) => f.id), [], 'sin resultados con el filtro: se busca el texto tal cual');
  assert.deepEqual(buscarAlimentos('pan', seed).map((f) => f.id), ['s-pan']);
  assert.equal(buscarAlimentos('zzzz crudo', seed).length, 0);
});

// ---- estado: deducción y etiquetas ----
test('estadoDe: explícito manda; sin campo (respaldos antiguos) se deduce', () => {
  assert.equal(estadoDe({ estado: 'cocido', listo: false, categoria: 'ave' }), 'cocido');
  assert.equal(estadoDe({ estado: '', listo: false, categoria: 'ave' }), '');
  assert.equal(estadoDe(seed[0]), 'crudo');
  assert.equal(estadoDe(seed[1]), 'crudo');
  assert.equal(estadoDe(seed[2]), 'crudo', 'harina: seca aunque se coma "tal cual"');
  assert.equal(estadoDe(seed[3]), '');
  assert.equal(estadoDe(seed[4]), '');
  assert.equal(estadoDe(null), '');
  assert.equal(estadoDe({ nombre: 'X', estado: 'raro' }), '');
});

test('etiquetas: En crudo (seco), Crudo y Cocido; aviso del producto seco', () => {
  assert.equal(etiquetaEstado(seed[1]), 'En crudo (seco)');
  assert.equal(etiquetaEstado(seed[2]), 'En crudo (seco)');
  assert.equal(etiquetaEstado(seed[0]), 'Crudo');
  assert.equal(etiquetaEstado({ estado: 'cocido', categoria: 'legumbre', nombre: 'Lentejas cocidas' }), 'Cocido');
  assert.equal(etiquetaEstado(seed[4]), '');
  assert.equal(esSeco(seed[1]), true); assert.equal(esSeco(seed[0]), false);
  assert.equal(AVISO_SECO, 'Valores del producto seco, tal como viene en el paquete.');
  assert.equal(etiquetaPeso(seed[1], 'cocido'), 'Cocido');
  assert.equal(etiquetaPeso(seed[1], 'crudo'), 'En crudo (seco)');
  assert.equal(etiquetaPeso(seed[3], 'crudo'), '', 'una fruta no muestra estado');
  assert.equal(etiquetaEntrada({ estado: 'crudo', seco: true }), 'En crudo (seco)');
  assert.equal(etiquetaEntrada({ estado: 'cocido' }), 'Cocido');
  assert.equal(etiquetaEntrada({}), '', 'entradas antiguas sin estado');
});

test('UI: resultado, producto y hoja muestran el estado; el aviso solo en secos', () => {
  const fideos = productos.find((p) => /Espiral N°49/.test(p.nombre));
  const h = productoHtml(fideos, 0);
  assert.match(h, /chip-sm estado[^>]*>En crudo \(seco\)</);
  assert.match(resultadoHtml({ ...seed[0], id: 'c-x' }, { fav: false }), />Crudo</);
  assert.doesNotMatch(resultadoHtml(seed[4], {}), /chip-sm estado/);
  const f = alimentoDesdeProducto(fideos);
  assert.match(estadoHtml(f), /En crudo \(seco\)/);
  assert.match(estadoHtml(f), /Valores del producto seco, tal como viene en el paquete\./);
  assert.doesNotMatch(estadoHtml(seed[0]), /producto seco/);
  assert.equal(estadoHtml(seed[3]), '');
  // selector "Pesado: Crudo (seco) / Cocido" en crudos; "¿Cómo lo pesaste?" en el resto
  const s = { metodo: 'hervido', pesado: 'preparado', aceite: 'nada' };
  const op = opcionesHtml({ ...f, id: 'c-f' }, s);
  assert.match(op, /<legend>Pesado<\/legend>/); assert.match(op, /Crudo \(seco\)/); assert.match(op, /<span>Cocido<\/span>/);
  assert.match(opcionesHtml({ id: 's9', nombre: 'Salmón', categoria: 'pescado', listo: false, estado: '' }, { ...s, metodo: 'plancha' }), /¿Cómo lo pesaste\?/);
});

test('leyenda de origen: tienda u Open Food Facts', () => {
  assert.match(leyendaTienda({ tienda: 'Jumbo' }), /Datos de la ficha de Jumbo; verifica tu envase\./);
  assert.match(leyendaTienda({ tienda: 'All Nutrition' }), /Datos de la ficha de All Nutrition; verifica tu envase\./);
  const off = leyendaTienda({ tienda: 'Open Food Facts' });
  assert.match(off, /Datos de Open Food Facts \(aportados por usuarios\); verifica tu envase\./);
  assert.doesNotMatch(off, /ficha de|Verificado en etiqueta de tienda/);
  assert.equal(leyendaTienda({ tienda: null }), '');
  const n = productos.filter((p) => p.tienda === 'Open Food Facts').length;
  assert.ok(n >= 60, `productos de Open Food Facts: ${n}`);
});

// ---- conversión cocido -> crudo ----
test('rendimientos de productos secos: mismos valores que el catálogo base', () => {
  assert.equal(rendDeProducto('Pasta Espiral', 'cereal', 'crudo'), 2.3);
  assert.equal(rendDeProducto('Arroz Grado 1', 'cereal', 'crudo'), 2.6);
  assert.equal(rendDeProducto('Lentejas 6 mm', 'legumbre', 'crudo'), 2.4);
  assert.equal(rendDeProducto('Cous Cous Doypack', 'cereal', 'crudo'), 3.3);
  assert.equal(rendDeProducto('Pasta de Maní', 'snack', 'crudo'), null);
  assert.equal(rendDeProducto('Avena Tradicional', 'cereal', 'crudo'), null, 'avena se pesa seca');
  assert.equal(rendDeProducto('Harina Integral', 'cereal', 'crudo'), null);
  assert.equal(rendDeProducto('Lasaña Tradicional', 'cereal', 'crudo'), null);
  assert.equal(rendDeProducto('Spaghetti', 'cereal', 'cocido'), null);
});

test('cocido -> crudo: 150 g cocidos de pasta equivalen a ~65 g secos y los macros salen del peso seco', () => {
  const f = { ...alimentoDesdeProducto(prod('Carozzi', /Espiral N/)), id: 'c-pasta' };
  assert.equal(rendDe(f, 'hervido'), 2.3);
  assert.equal(metodoConversion(f, 'hervido'), 'hervido');
  const cocido = entryMacros({ food: f, metodo: 'hervido', pesadoComo: 'preparado', gramos: 150 });
  const seco = entryMacros({ food: f, metodo: 'hervido', pesadoComo: 'crudo', gramos: 65.2 });
  assert.equal(cocido.gramosCrudoEq, 65.2);
  assert.ok(Math.abs(cocido.k - seco.k) <= 1 && Math.abs(cocido.p - seco.p) <= 0.1, `${cocido.k} vs ${seco.k}`);
  assert.equal(cocido.k, Math.round((338 * 150) / 2.3 / 100));
  assert.equal(textoPeso(f, 'hervido', { g: 150, pesadoComo: 'preparado', m: cocido }), '150 g cocido ≈ 65 g crudo');
  assert.equal(textoPeso(f, 'hervido', { g: 65, pesadoComo: 'crudo', m: seco }), '65 g crudo ≈ 150 g cocido');
  assert.equal(textoPeso(f, 'crudo', { g: 65, pesadoComo: 'crudo', m: seco }), '', 'crudo sin cocinar: no hay conversión');
  assert.equal(cocidoACrudo(150, 2.2).toFixed(1), '68.2');
  assert.equal(textoEquivalencia(150, cocidoACrudo(150, 2.2)), '150 g cocido ≈ 68 g crudo');
  assert.equal(crudoACocido(100, 2.4), 240);
  assert.equal(cocidoACrudo(0, 2), null); assert.equal(cocidoACrudo(10, 0), null);
  assert.equal(textoEquivalenciaCrudo(0, 5), '');
  // lentejas (yields.legumbre) y pollo (yields por método)
  const lent = { ...alimentoDesdeProducto(prod('Banquete', /Lentejas/)), id: 'c-len' };
  assert.equal(rendDe(lent, 'hervido'), 2.4);
  assert.equal(entryMacros({ food: lent, metodo: 'hervido', pesadoComo: 'preparado', gramos: 240 }).gramosCrudoEq, 100);
  const pollo = { ...alimentoDesdeProducto(prod('Ariztía', /Pechuga de Pollo Entera/)), id: 'c-pollo' };
  assert.equal(pollo.listo, false); assert.equal(pollo.estado, 'crudo');
  assert.equal(rendDe(pollo, 'plancha'), 0.75);
  assert.equal(entryMacros({ food: pollo, metodo: 'plancha', pesadoComo: 'preparado', gramos: 75 }).gramosCrudoEq, 100);
});

test('productos sin conversión posible: harina, avena, conservas y cocidos se registran tal cual', () => {
  const harina = alimentoDesdeProducto(prod('Selecta', /Harina Integral/));
  assert.equal(harina.estado, 'crudo'); assert.equal(harina.listo, true); assert.equal(metodoConversion({ ...harina, id: 'c-h' }), null);
  const atun = alimentoDesdeProducto(prod('Van Camp\'s', /Atún Lomitos en Agua 208/));
  assert.equal(atun.estado, 'cocido'); assert.equal(atun.listo, true);
  assert.deepEqual(atun.porciones.map((p) => p.estado), atun.porciones.map(() => 'cocido'));
  const lenCocidas = alimentoDesdeProducto(prod('Cuisine & Co', /Lentejas Cocidas/));
  assert.equal(lenCocidas.estado, 'cocido'); assert.equal(lenCocidas.categoria, 'legumbre');
  assert.equal(etiquetaEstado(lenCocidas), 'Cocido');
});

test('entradas del diario: estado según cómo se pesó; chip del método dice "(seco)"', () => {
  const f = { ...alimentoDesdeProducto(prod('Carozzi', /Espiral N/)), id: 'c-pasta' };
  assert.deepEqual(conEstado(f, 'hervido', 'preparado'), { estado: 'cocido' });
  assert.deepEqual(conEstado(f, 'hervido', 'crudo'), { estado: 'crudo', seco: true });
  assert.deepEqual(conEstado(f, 'crudo', 'crudo'), { estado: 'crudo', seco: true });
  assert.deepEqual(conEstado(seed[3], 'crudo', 'crudo'), {});
  assert.deepEqual(estadoPesado(seed[0], 'plancha', 'crudo'), { estado: 'crudo', seco: false });
  assert.equal(chipMetodo({ metodo: 'hervido', pesado_como: 'crudo', seco: true }), 'hervido · pesado en crudo (seco)');
  assert.equal(chipMetodo({ metodo: 'hervido', pesado_como: 'crudo' }), 'hervido · pesado crudo');
  assert.equal(chipMetodo({ metodo: 'hervido', pesado_como: 'preparado' }), 'hervido · pesado cocido');
});

// ---- formularios ----
test('formulario de etiqueta y de alimento propio: selector de estado', () => {
  const base = { nombre: 'Fideos Tallarín', marca: 'X', contenido: '400 g', modo: 'f100', k: '350', p: '12', c: '72', g: '1,5', liquido: false };
  const crudo = validarEtiqueta({ ...base, estado: 'crudo' }).valores;
  assert.equal(crudo.estado, 'crudo'); assert.equal(crudo.rend, 2.3); assert.equal(crudo.listo, false);
  assert.equal(validarEtiqueta({ ...base, estado: 'cocido' }).valores.estado, 'cocido');
  assert.equal(validarEtiqueta({ ...base }).valores.estado, '');
  assert.equal(validarEtiqueta({ ...base, estado: 'inválido' }).valores.estado, '');
  const form = { nombre: 'Arroz casero', categoria: 'cereal', k: '130', p: '2,7', c: '28', g: '0,3', cocina: true, estado: 'crudo', rend: '2,6' };
  const ok = validarFormAlimento(form).valores;
  assert.equal(ok.estado, 'crudo'); assert.equal(ok.listo, false); assert.equal(ok.rend, 2.6);
  const cocido = validarFormAlimento({ ...form, estado: 'cocido' }).valores;
  assert.equal(cocido.estado, 'cocido'); assert.equal(cocido.listo, true, 'un alimento cocido ya no se cocina'); assert.equal(cocido.rend, null);
  assert.equal(validarFormAlimento({ ...form, cocina: false, estado: undefined }).valores.estado, '');
  assert.ok(validarFormAlimento({ ...form, estado: 'hervido' }).errores.estado);
});

// ---- compatibilidad ----
test('compat: catálogo v1 (sin columna estado) y filas cortas se siguen leyendo', () => {
  const v1 = expandir({ v: 1, items: [['Pasta X', 'M', '400 g', 338, 11, 69, 2, 80, 0, 'Jumbo', '~pasta-x/p'], ['Leche', 'C', '1 L', 59, 3, 5, 3, 200, 1, 'Jumbo', null, 'nota']] });
  assert.equal(v1.length, 2);
  assert.equal(v1[0].estado, ''); assert.equal(v1[0].url, 'https://www.jumbo.cl/pasta-x/p');
  assert.equal(v1[1].nota, 'nota'); assert.equal(v1[1].liquido, true);
  const v2 = expandir({ v: 2, cols: ['nombre', 'marca', 'contenido', 'kcal', 'prot', 'carb', 'grasa', 'porcion', 'liquido', 'tienda', 'url', 'estado'], items: [['Arroz', 'M', '1 kg', 350, 7, 78, 1, 50, 0, 'Open Food Facts', '@product/123', 'crudo'], ['Mal', 'M', '', 'x', 1, 1, 1]] });
  assert.equal(v2.length, 1); assert.equal(v2[0].estado, 'crudo'); assert.equal(v2[0].url, 'https://world.openfoodfacts.org/product/123');
  assert.equal(expandir({ v: 3, items: [] }).length, 0);
});

test('respaldo antiguo sin estado: se importa, se deduce el estado y los alimentos guardados siguen funcionando', async () => {
  const api = createLocalApi({ storage: memStorage(), loadSeed: async () => seed });
  const viejo = {
    app: 'forja', v: 1,
    data: {
      foods: [
        { id: 'c-pollo-v', nombre: 'Pollo mío', categoria: 'ave', listo: false, per100: { k: 120, p: 22, c: 0, g: 3 } },
        { id: 'c-galleta', nombre: 'Galleta mía', categoria: 'snack', listo: true, per100: { k: 450, p: 6, c: 70, g: 15 } },
        { id: 'c-malo', nombre: 'Malo', categoria: 'snack', listo: true, estado: 'quemado', per100: { k: 1, p: 0, c: 0, g: 0 } },
      ],
      diary: [{ id: 'l1', created_at: '2026-12-01T12:00:00Z', fecha: '2026-12-01', comida: 'almuerzo', food_id: 'c-pollo-v', nombre: 'Pollo mío', gramos: 150, metodo: 'plancha', pesado_como: 'preparado', macros: { k: 200, p: 30, c: 0, g: 5 } },
        { id: 'l2', created_at: '2026-12-01T13:00:00Z', fecha: '2026-12-01', comida: 'cena', nombre: 'X', gramos: 10, estado: 'raro', seco: 'sí', macros: { k: 1, p: 0, c: 0, g: 0 } }],
    },
  };
  assert.equal((await api.backup.importJson(viejo)).alimentos, 3);
  const cat = await api.foods.catalog();
  const get = (id) => cat.find((f) => f.id === id);
  assert.equal(get('c-pollo-v').estado, undefined, 'no se inventa el campo al importar');
  assert.equal(estadoDe(get('c-pollo-v')), 'crudo');
  assert.equal(estadoDe(get('c-galleta')), '');
  assert.equal('estado' in get('c-malo'), false);
  const dia = await api.diary.list('2026-12-01');
  assert.equal(dia[0].estado, undefined); assert.equal(etiquetaEntrada(dia[0]), '');
  assert.equal('estado' in dia[1] || 'seco' in dia[1], false, 'valores inválidos se descartan');
  // se puede editar y guardar el estado
  const e = await api.foods.updateCustom('c-pollo-v', { estado: 'crudo' });
  assert.equal(e.estado, 'crudo');
  await assert.rejects(api.foods.updateCustom('c-pollo-v', { estado: 'asado' }), /estado/);
  // respaldo con estado se exporta e importa igual
  const api2 = createLocalApi({ storage: memStorage(), loadSeed: async () => seed });
  await api2.backup.importJson(await api.backup.exportJson());
  assert.equal((await api2.foods.catalog()).find((f) => f.id === 'c-pollo-v').estado, 'crudo');
});

test('producto guardado antes del cambio (sin estado) se reutiliza y no se duplica', async () => {
  const api = createLocalApi({ storage: memStorage(), loadSeed: async () => seed });
  const p = prod('Carozzi', /Espiral N/);
  const antiguo = { nombre: p.nombre, marca: p.marca, contenido: p.contenido, categoria: 'cereal', per100: { ...p.per100 }, listo: true, origen: 'catalogo', tienda: 'Jumbo', porciones: [] };
  const guardado = await api.foods.createCustom(antiguo);
  const otra = await asegurarPropio(api, p);
  assert.equal(otra.id, guardado.id);
  assert.equal((await api.foods.catalog()).filter((f) => f.id.startsWith('c-')).length, 1);
  assert.equal(estadoDe(otra), '', 'listo + sin estado: se muestra sin chip, como antes');
  const nuevo = await asegurarPropio(api, prod('Carozzi', /Spaghetti N°5$/));
  assert.equal(nuevo.estado, 'crudo'); assert.equal(nuevo.listo, false); assert.equal(nuevo.rend, 2.3);
});

// ---- reglas de estado del script de datos ----
test('reglas de estado (scripts/build_productos.mjs): casos dudosos revisados', () => {
  const casos = {
    'Pasta Espiral N°49': 'crudo', 'Spaghetti N°5': 'crudo', 'Tallarín N°78': 'crudo', 'Arroz Grado 1 Integral': 'crudo', 'Lentejas 6 mm': 'crudo',
    'Avena Tradicional': 'crudo', 'Harina de Avena': 'crudo', 'Almidón de Maíz': 'crudo', 'Huevos Grandes Blancos': 'crudo', 'Pechuga de Pollo Entera': 'crudo',
    'Carne Molida Vacuno 10% Grasa': 'crudo', 'Hamburguesa de Vacuno': 'crudo', 'Merluza Filete Congelado': 'crudo',
    'Garbanzos Cocidos (230 g drenado)': 'cocido', 'Porotos Rojos Listo para Servir 230 g drenado': 'cocido', 'Pechuga de Pollo Cocida': 'cocido',
    'Jamón Colonial': 'cocido', 'Salchichas': 'cocido', 'Atún Lomitos en Agua': 'cocido', 'Pizza Pepperoni Individual': 'cocido', 'Nuggets': 'cocido',
    'Salsa de Tomate Pizza': '', 'Pasta de Maní Vit D 350 g': '', 'Bebida Vegetal Avena': '', 'Yogurt Proteína con Avena': '', 'Cereal Check Avena Trigo': '',
    'Pan de Hamburguesa': '', 'Pan Molde Blanco': '', 'Leche Entera': '', 'Galletas Soda Clásica': '', 'Salame Italiano': '', 'Salmón Ahumado Laminado': '',
    'Arvejas Congeladas': '', 'Papas Fritas Corte Liso': '', 'Mantequilla con Sal': '', 'Chocolate de Leche': '',
  };
  for (const [n, e] of Object.entries(casos)) assert.equal(estadoPorReglas(n), e, n);
  assert.ok(REGLAS_ESTADO.length >= 4);
  assert.equal(tiendaNormal('Lider (ficha OpenFoodFacts)'), 'Open Food Facts');
  assert.equal(tiendaNormal('jumbo.cl'), 'Jumbo');
  assert.equal(tiendaNormal('allnutrition.cl'), 'All Nutrition');
  // el estado que ya trae una fila manda sobre las reglas
  const out = construir([{ n: 'Pasta rara', m: 'M', q: '1 kg', k: 300, p: 10, c: 60, g: 1, por: null, liq: false, f: 'jumbo', u: 'https://www.jumbo.cl/x/p', estado: 'cocido' }]);
  assert.equal(out.items[0][11], 'cocido'); assert.equal(out.items[0][10], '~x/p');
});

test('data: estados del catálogo coherentes con las reglas (salvo los traídos de origen)', () => {
  const por = new Map(productos.map((p) => [p.nombre, p]));
  assert.equal(por.get('Pasta Fusilli').estado, 'crudo');
  assert.equal(por.get('Pechuga de Pollo Cocida').estado, 'cocido');
  assert.equal(por.get('Leche Entera Natural').estado, '');
  assert.ok(productos.filter((p) => /^(Pasta|Fideos|Spag|Espirales|Arroz|Lentejas)/.test(p.nombre) && !/Cocid|drenado|de Maní|en conserva|listas/.test(p.nombre)).every((p) => p.estado === 'crudo'));
});

test('plan: los ítems muestran el estado de lo que se pesó (crudo seco / cocido); frutas no', () => {
  const pasta = { ...alimentoDesdeProducto(prod('Carozzi', /Espiral N/)), id: 'c-pasta' };
  const fruta = { ...seed[3], id: 'c-manzana' };
  const dia = { almuerzo: [
    { food_id: 'c-pasta', nombre: 'Pasta', gramos: 80, estado: 'crudo' },
    { food_id: 'c-pasta', nombre: 'Pasta cocida', gramos: 200, estado: 'cocido', metodo: 'hervido' },
    { food_id: 'c-manzana', nombre: 'Manzana', gramos: 150, estado: 'crudo' },
  ] };
  const h = diaHtml({ fecha: '2026-12-08', hoy: '2026-12-08', dia, catalogo: [pasta, fruta], metas: { k: 2000, p: 150, c: 200, g: 60 }, dias: ['2026-12-08'] });
  const items = h.split('<li class="plan-item"').slice(1);
  assert.match(items[0], />En crudo \(seco\)</);
  assert.match(items[1], />Cocido</);
  assert.doesNotMatch(items[2], /chip-sm estado/);
});
