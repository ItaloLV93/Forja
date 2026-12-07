import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kcalDesdeMacros, avisoKcal, validarFormAlimento, validarFormReceta } from '../../src/lib/crear.js';
import { methodsFor, entryMacros } from '../../src/lib/cooking.js';

const base = { nombre: 'Sushi', categoria: 'preparacion', k: '200', p: '8', c: '30', g: '5', cocina: false, rend: '', porciones: [], seccion: 'almacen' };

test('kcal desde macros usa 4/4/9', () => assert.equal(kcalDesdeMacros({ p: 10, c: 20, g: 5 }), 165));

test('aviso de kcal solo si difiere más de 15 %', () => {
  assert.equal(avisoKcal({ k: '165', p: '10', c: '20', g: '5' }), null);
  assert.equal(avisoKcal({ k: '180', p: '10', c: '20', g: '5' }), null);
  assert.match(avisoKcal({ k: '300', p: '10', c: '20', g: '5' }), /no calzan/);
  assert.equal(avisoKcal({ k: '', p: '10', c: '20', g: '5' }), null);
  assert.equal(avisoKcal({ k: '5', p: '0', c: '0', g: '0' }), null);
});

test('formulario de alimento válido, con coma decimal y listo = no se cocina', () => {
  const r = validarFormAlimento({ ...base, k: '200,5' });
  assert.deepEqual(r.errores, {});
  assert.equal(r.valores.per100.k, 200.5);
  assert.equal(r.valores.listo, true);
  assert.equal(r.valores.rend, null);
});

test('formulario de alimento: errores', () => {
  assert.ok(validarFormAlimento({ ...base, nombre: ' ' }).errores.nombre);
  assert.ok(validarFormAlimento({ ...base, categoria: 'x' }).errores.categoria);
  assert.ok(validarFormAlimento({ ...base, k: 'abc' }).errores.k);
  assert.ok(validarFormAlimento({ ...base, g: '901' }).errores.g);
  assert.ok(validarFormAlimento({ ...base, p: '-1' }).errores.p);
  assert.ok(validarFormAlimento({ ...base, cocina: true, rend: '0' }).errores.rend);
  assert.ok(validarFormAlimento({ ...base, porciones: [{ nombre: '', g: '10' }] }).errores.porciones);
  assert.ok(validarFormAlimento({ ...base, porciones: [{ nombre: 'x', g: '0' }] }).errores.porciones);
});

test('se cocina con rendimiento y porciones con estado', () => {
  const r = validarFormAlimento({ ...base, categoria: 'cereal', cocina: true, rend: '2,6', porciones: [{ nombre: '1 taza', g: '180', estado: 'cocido' }, { nombre: '1 cda', g: '10', estado: 'crudo' }] });
  assert.equal(r.valores.listo, false);
  assert.equal(r.valores.rend, 2.6);
  assert.deepEqual(r.valores.porciones.map((p) => p.estado), ['cocido', 'crudo']);
});

test('alimento propio con rendimiento ofrece cocido y lo aplica', () => {
  const f = { id: 'c-x', nombre: 'X', categoria: 'preparacion', per100: { k: 260, p: 0, c: 0, g: 0 }, rend: 2, listo: false };
  assert.deepEqual(methodsFor('preparacion', f), ['crudo', 'hervido']);
  const m = entryMacros({ food: f, metodo: 'hervido', pesadoComo: 'preparado', gramos: 200 });
  assert.equal(m.k, 260);
  assert.deepEqual(methodsFor('preparacion', { ...f, id: 'otro' }), ['crudo']);
});

const pollo = { id: 'pollo', nombre: 'Pollo', categoria: 'ave', per100: { k: 120, p: 22.5, c: 0, g: 2.6 } };
test('formulario de receta', () => {
  assert.ok(validarFormReceta({ nombre: 'R', ingredientes: [] }).errores.ingredientes);
  assert.ok(validarFormReceta({ nombre: '', ingredientes: [{ food: pollo, gramos: '100' }] }).errores.nombre);
  assert.ok(validarFormReceta({ nombre: 'R', ingredientes: [{ food: pollo, gramos: '' }] }).errores.ingredientes);
  assert.ok(validarFormReceta({ nombre: 'R', ingredientes: [{ food: pollo, gramos: '100' }], pesoFinal: '-3' }).errores.pesoFinal);
  assert.ok(validarFormReceta({ nombre: 'R', ingredientes: [{ food: pollo, gramos: '100' }], porciones: '1,5' }).errores.porciones);
  assert.ok(validarFormReceta({ nombre: 'R', ingredientes: [{ food: pollo, gramos: '1000' }], pesoFinal: '10' }).errores.pesoFinal);
  const ok = validarFormReceta({ nombre: 'R', ingredientes: [{ food: pollo, gramos: '200' }], pesoFinal: '150', porciones: '2' });
  assert.equal(ok.valores.porciones[0].g, 75);
  assert.equal(ok.valores.per100.k, 160);
});

test('validarFormAlimento: codigo opcional solo con dígitos', () => {
  assert.equal(validarFormAlimento({ ...base, codigo: '7802800000005' }).valores.codigo, '7802800000005');
  assert.equal('codigo' in validarFormAlimento({ ...base, codigo: 'abc' }).valores, false);
  assert.equal('codigo' in validarFormAlimento(base).valores, false);
});

import { convertirPorPorcion, avisosAlimento } from '../../src/lib/crear.js';

test('por porción: convierte a 100 g con el tamaño de la porción y guarda la porción', () => {
  assert.deepEqual(convertirPorPorcion({ k: '90', p: '3', c: '15', g: '1,5' }, '30'), { k: 300, p: 10, c: 50, g: 5 });
  assert.equal(convertirPorPorcion({ k: '90', p: '3', c: '15', g: 'x' }, '30'), null);
  assert.equal(convertirPorPorcion({ k: '90', p: '3', c: '15', g: '1' }, '0'), null);
  const r = validarFormAlimento({ ...base, k: '90', p: '3', c: '15', g: '1,5', modo: 'porcion', porcionG: '30' });
  assert.deepEqual(r.errores, {});
  assert.deepEqual(r.valores.per100, { k: 300, p: 10, c: 50, g: 5 });
  assert.deepEqual(r.valores.porciones, [{ nombre: '1 porción', g: 30, estado: 'cocido' }]);
  assert.ok(validarFormAlimento({ ...base, modo: 'porcion', porcionG: '' }).errores.porcionG);
  assert.ok(validarFormAlimento({ ...base, modo: 'porcion', porcionG: '6000' }).errores.porcionG);
  // valores fuera de rango por 100 g tras convertir
  assert.ok(validarFormAlimento({ ...base, k: '900', p: '3', c: '15', g: '1', modo: 'porcion', porcionG: '10' }).errores.k);
});

test('marca y tamaño del envase: validación y salida', () => {
  const r = validarFormAlimento({ ...base, marca: '  Colún ', envase: '250' });
  assert.equal(r.valores.marca, 'Colún'); assert.equal(r.valores.envase_g, 250);
  assert.ok(validarFormAlimento({ ...base, marca: 'M'.repeat(41) }).errores.marca);
  assert.ok(validarFormAlimento({ ...base, envase: '0' }).errores.envase);
  assert.ok(validarFormAlimento({ ...base, envase: '20001' }).errores.envase);
  assert.equal('marca' in validarFormAlimento(base).valores, false);
});

test('avisos: kcal vs macros y macros sobre 100 g (no bloquean)', () => {
  assert.deepEqual(avisosAlimento({ k: '165', p: '10', c: '20', g: '5' }), []);
  assert.equal(avisosAlimento({ k: '900', p: '10', c: '20', g: '5' }).length, 1);
  assert.match(avisosAlimento({ k: '700', p: '50', c: '40', g: '30' }).join(' '), /suman más de 100 g/);
  const r = validarFormAlimento({ ...base, k: '700', p: '50', c: '40', g: '30' });
  assert.deepEqual(r.errores, {}); // solo aviso
});
