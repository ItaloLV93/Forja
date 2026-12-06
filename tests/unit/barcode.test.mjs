import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizarCodigo, checksumValido, mapearOpenFoodFacts, gramosDePorcion, buscarProducto, buscarPorCodigo, urlOpenFoodFacts } from '../../src/lib/barcode.js';

const EAN13 = '7802800000005';
const json = (status, body) => async () => ({ status, ok: status >= 200 && status < 300, json: async () => body });
const prod = (extra = {}, nut = {}) => ({ status: 1, code: EAN13, product: {
  product_name: '  Galletas   de agua ', brands: 'Marca Uno, Marca Dos', serving_size: '1 porción (30 g)',
  nutriments: { 'energy-kcal_100g': 420.46, proteins_100g: 9.04, carbohydrates_100g: 71, fat_100g: '12,25', ...nut }, ...extra } });

test('normalizarCodigo: formatos y checksums válidos', () => {
  assert.deepEqual(normalizarCodigo(EAN13), { ok: true, codigo: EAN13, formato: 'EAN-13' });
  assert.equal(normalizarCodigo('12345670').formato, 'EAN-8');
  assert.equal(normalizarCodigo('780123456785').formato, 'UPC-A');
  assert.deepEqual(normalizarCodigo(' 7802 8000-00005 '), { ok: true, codigo: EAN13, formato: 'EAN-13' });
  assert.equal(normalizarCodigo('0' + EAN13).formato, 'GTIN-14');
  assert.ok(checksumValido('4006381333931'));
});

test('normalizarCodigo: inválidos con motivo en español', () => {
  for (const malo of ['', '   ', 'abc', '7802800000004', '12345', '123456789012345', '7802x00000005', null, undefined]) {
    const r = normalizarCodigo(malo);
    assert.equal(r.ok, false, String(malo));
    assert.match(r.motivo, /código|dígitos|números/i);
  }
  assert.equal(normalizarCodigo('12345671').ok, false);
});

test('mapearOpenFoodFacts: macros, redondeo, marca, nombre y porción', () => {
  const r = mapearOpenFoodFacts(prod());
  assert.equal(r.ok, true);
  assert.deepEqual(r.alimento, { nombre: 'Galletas de agua', marca: 'Marca Uno', kcal: 420.5, p: 9, c: 71, g: 12.3, porcion: { nombre: '1 porción', g: 30 }, origen: 'openfoodfacts', codigo: EAN13 });
});

test('mapearOpenFoodFacts: solo kJ se convierte a kcal', () => {
  const j = prod({}, { 'energy-kcal_100g': undefined, 'energy-kj_100g': 1000 });
  assert.equal(mapearOpenFoodFacts(j).alimento.kcal, 239);
  const k = prod({}, { 'energy-kcal_100g': undefined, 'energy-kj_100g': undefined, energy_100g: 418.4 });
  assert.equal(mapearOpenFoodFacts(k).alimento.kcal, 100);
});

test('mapearOpenFoodFacts: faltantes y no encontrado', () => {
  for (const campo of ['proteins_100g', 'carbohydrates_100g', 'fat_100g']) {
    assert.deepEqual(mapearOpenFoodFacts(prod({}, { [campo]: undefined })), { ok: false, motivo: 'sin_nutrientes' });
  }
  assert.equal(mapearOpenFoodFacts(prod({}, { 'energy-kcal_100g': undefined })).motivo, 'sin_nutrientes');
  assert.equal(mapearOpenFoodFacts(prod({}, { proteins_100g: 'x' })).motivo, 'sin_nutrientes');
  assert.equal(mapearOpenFoodFacts(prod({}, { fat_100g: 5000 })).motivo, 'sin_nutrientes');
  assert.equal(mapearOpenFoodFacts(prod({ nutriments: undefined })).motivo, 'sin_nutrientes');
  assert.equal(mapearOpenFoodFacts({ status: 0 }).motivo, 'no_encontrado');
  assert.equal(mapearOpenFoodFacts(null).motivo, 'no_encontrado');
});

test('mapearOpenFoodFacts: nombres largos, vacíos y porción en ml', () => {
  const largo = mapearOpenFoodFacts(prod({ product_name: 'x'.repeat(200) })).alimento;
  assert.equal(largo.nombre.length, 80);
  const vacio = mapearOpenFoodFacts(prod({ product_name: '  ', brands: '' })).alimento;
  assert.equal(vacio.nombre, `Producto ${EAN13}`);
  assert.equal(vacio.marca, null);
  assert.equal(mapearOpenFoodFacts(prod({ serving_size: '200 ml' })).alimento.porcion, null);
  assert.equal(mapearOpenFoodFacts(prod({ serving_size: undefined })).alimento.porcion, null);
  assert.equal(gramosDePorcion('25,5 gr'), 25.5);
  assert.equal(gramosDePorcion('1 galleta'), null);
});

test('buscarProducto: ok y URL con los campos pedidos', async () => {
  let url;
  const fetchFn = async (u, o) => { url = u; assert.ok(o.signal); return { status: 200, ok: true, json: async () => prod() }; };
  const r = await buscarProducto(EAN13, { fetchFn });
  assert.equal(r.ok, true);
  assert.equal(url, urlOpenFoodFacts(EAN13));
  assert.match(url, /^https:\/\/world\.openfoodfacts\.org\/api\/v2\/product\/7802800000005\.json\?fields=product_name,brands,nutriments,serving_size,serving_quantity$/);
});

test('buscarProducto: 404, status 0, sin nutrientes y error de servidor', async () => {
  assert.equal((await buscarProducto(EAN13, { fetchFn: json(404, { status: 0 }) })).motivo, 'no_encontrado');
  assert.equal((await buscarProducto(EAN13, { fetchFn: json(200, { status: 0 }) })).motivo, 'no_encontrado');
  assert.equal((await buscarProducto(EAN13, { fetchFn: json(200, prod({}, { fat_100g: undefined })) })).motivo, 'sin_nutrientes');
  const e = await buscarProducto(EAN13, { fetchFn: json(500, {}) });
  assert.equal(e.motivo, 'error');
  assert.match(e.mensaje, /No pudimos/);
});

test('buscarProducto: offline, timeout y código inválido', async () => {
  const off = await buscarProducto(EAN13, { fetchFn: async () => { throw new TypeError('Failed to fetch'); } });
  assert.equal(off.motivo, 'sin_conexion');
  assert.match(off.mensaje, /Sin conexión/);
  const colgado = (u, { signal }) => new Promise((_, rej) => signal.addEventListener('abort', () => rej(new DOMException('abortado', 'AbortError'))));
  const t = await buscarProducto(EAN13, { fetchFn: colgado, timeoutMs: 20 });
  assert.equal(t.motivo, 'tiempo');
  assert.match(t.mensaje, /tardó demasiado/);
  const malo = await buscarProducto('123', { fetchFn: () => assert.fail('no debe ir a la red') });
  assert.equal(malo.motivo, 'codigo');
});

test('buscarPorCodigo: solo alimentos propios con ese código', () => {
  const cat = [{ id: 'arroz', codigo: EAN13 }, { id: 'c-galleta', codigo: EAN13 }, { id: 'c-otro', codigo: '12345670' }];
  assert.equal(buscarPorCodigo(cat, EAN13).id, 'c-galleta');
  assert.equal(buscarPorCodigo(cat, '999'), null);
  assert.equal(buscarPorCodigo(null, EAN13), null);
});
