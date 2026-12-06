import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escalaMax, crearFotos, redimensionar, MAX_PX, CALIDAD } from '../../src/lib/fotos.js';

test('escalaMax reduce al lado mayor sin agrandar y conserva proporción', () => {
  assert.deepEqual(escalaMax(4000, 3000), { w: 1280, h: 960 });
  assert.deepEqual(escalaMax(3000, 4000), { w: 960, h: 1280 });
  assert.deepEqual(escalaMax(800, 600), { w: 800, h: 600 });
  assert.deepEqual(escalaMax(1280, 1280), { w: 1280, h: 1280 });
  assert.deepEqual(escalaMax(10000, 1), { w: 1280, h: 1 });
  assert.equal(escalaMax(0, 10), null);
  assert.equal(escalaMax('x', 10), null);
  assert.equal(MAX_PX, 1280);
  assert.equal(CALIDAD, 0.8);
});

test('redimensionar rechaza lo que no es imagen', async () => {
  await assert.rejects(redimensionar(null), /imagen/);
  await assert.rejects(redimensionar({ size: 10, type: 'text/plain' }), /imagen/);
  await assert.rejects(redimensionar({ size: 1e9, type: 'image/jpeg' }), /demasiado grande/);
});

test('crearFotos sin IndexedDB falla con un mensaje claro', async () => {
  const f = crearFotos({ idb: null });
  await assert.rejects(f.listar(), /no permite guardar fotos/);
  await assert.rejects(f.guardar({}, { fecha: 'x' }), /Foto no válida/);
});
