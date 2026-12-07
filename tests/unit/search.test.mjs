import test from 'node:test';
import assert from 'node:assert/strict';
import { norm, searchFoods } from '../../src/lib/search.js';

const foods = [
  { id: 'pure', nombre: 'Puré de papas', fuente: 'forja' },
  { id: 'cam', nombre: 'Camarón cocido', fuente: 'forja' },
  { id: 'pan', nombre: 'Pan marraqueta', sinonimos: ['marraqueta', 'pan batido'], fuente: 'forja' },
  { id: 'palta', nombre: 'Palta', sinonimos: ['aguacate'], fuente: 'forja' },
  { id: 'papa', nombre: 'Papa cocida', fuente: 'off' },
];
const ids = (r) => r.map((f) => f.id);

test('norm: minúsculas, sin tildes, espacios colapsados', () => {
  assert.equal(norm('  Puré   DE Ñoqui '), 'pure de noqui');
});
test('pure de papa encuentra Puré primero', () => {
  assert.equal(searchFoods('pure de papa', foods)[0].id, 'pure');
});
test('camaron encuentra Camarón', () => {
  assert.equal(searchFoods('camaron', foods)[0].id, 'cam');
});
test('marraketa (typo) encuentra marraqueta', () => {
  assert.ok(ids(searchFoods('marraketa', foods)).includes('pan'));
});
test('transposición adyacente cuenta 1: patla encuentra Palta', () => {
  assert.ok(ids(searchFoods('patla', foods)).includes('palta'));
});
test('aguacate encuentra Palta', () => {
  assert.equal(searchFoods('aguacate', foods)[0].id, 'palta');
});
test('consulta vacía devuelve []', () => {
  assert.deepEqual(searchFoods('', foods), []);
  assert.deepEqual(searchFoods('   ', foods), []);
});
test('usados: pa pone Palta primero', () => {
  const r = searchFoods('pa', foods, { usados: new Map([['palta', 5]]) });
  assert.equal(r[0].id, 'palta');
});
test('desempate por fuente: forja antes que off', () => {
  const r = searchFoods('pa', foods);
  assert.ok(ids(r).indexOf('palta') < ids(r).indexOf('papa'));
});
test('palabras múltiples en cualquier orden (contenidas)', () => {
  assert.ok(ids(searchFoods('cocido camaron', foods)).includes('cam'));
});
test('sin coincidencias', () => {
  assert.deepEqual(searchFoods('zzzzzz', foods), []);
});
test('máximo 50 resultados', () => {
  const many = Array.from({ length: 80 }, (_, i) => ({ id: 'x' + i, nombre: 'Arroz ' + i }));
  assert.equal(searchFoods('arroz', many).length, 50);
});
test('typo mientras se escribe: marrak encuentra marraqueta', () => {
  assert.ok(ids(searchFoods('marrak', foods)).includes('pan'));
});
test('typo mientras se escribe: camaro encuentra Camarón', () => {
  assert.equal(searchFoods('camaro', foods)[0].id, 'cam');
});
test('salida temprana por largo no rompe marraketa', () => {
  assert.ok(ids(searchFoods('marraketa', foods)).includes('pan'));
});

test('marca indexada: nombre + marca en cualquier orden, y la marca sola', () => {
  const lista = [
    { id: 'c-1', nombre: 'Queso Ranco', marca: 'Colún', fuente: 'Propio' },
    { id: 'c-2', nombre: 'Queso Ranco', marca: 'Soprole', fuente: 'Propio' },
    { id: 'g-1', nombre: 'Queso gouda', fuente: 'forja' },
    { id: 'c-3', nombre: 'Yoghurt Protein Plus', marca: null, fuente: 'Propio' },
  ];
  assert.deepEqual(ids(searchFoods('queso colun ranco', lista)), ['c-1']);
  assert.deepEqual(ids(searchFoods('COLÚN', lista)), ['c-1']);
  assert.deepEqual(ids(searchFoods('ranco soprole', lista)), ['c-2']);
  assert.deepEqual(ids(searchFoods('colun queso', lista)), ['c-1']);
  assert.deepEqual(ids(searchFoods('queso', lista)).slice(0, 3).sort(), ['c-1', 'c-2', 'g-1']);
  assert.deepEqual(ids(searchFoods('yoghurt', lista)), ['c-3']);
});
