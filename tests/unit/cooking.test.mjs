import { test } from 'node:test';
import assert from 'node:assert/strict';
import { METHODS, methodsFor, per100For, entryMacros, esListo, labelMetodo } from '../../src/lib/cooking.js';

const close = (a, b, eps = 0.05) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);

const pechuga = {
  id: 'pechuga', nombre: 'Pechuga de pollo', categoria: 'ave', fuente: 'USDA',
  per100: { k: 120, p: 22.5, c: 0, g: 2.6 }, variantes: [],
};
const arroz = {
  id: 'arroz', nombre: 'Arroz', categoria: 'cereal', rend: 2.6, fuente: 'USDA',
  per100: { k: 360, p: 7, c: 79, g: 0.6 }, variantes: [],
};
const papa = {
  id: 'papa', nombre: 'Papa', categoria: 'tuberculo', fuente: 'USDA',
  per100: { k: 77, p: 2, c: 17, g: 0.1 }, variantes: [],
};

test('METHODS en orden con etiquetas', () => {
  assert.deepEqual(METHODS.map((m) => m.id), ['crudo', 'hervido', 'vapor', 'plancha', 'horno', 'parrilla', 'frito', 'apanado_frito', 'salteado', 'guisado', 'microondas']);
  assert.equal(METHODS[1].label, 'Hervido / cocido');
  assert.equal(METHODS[7].label, 'Apanado y frito');
});

test('methodsFor', () => {
  assert.deepEqual(methodsFor('lacteo'), ['crudo']);
  assert.deepEqual(methodsFor('desconocida'), ['crudo']);
  assert.equal(methodsFor('ave')[0], 'crudo');
  assert.ok(methodsFor('ave').includes('plancha'));
  assert.deepEqual(methodsFor('cereal'), ['crudo', 'hervido']);
});

test('per100For estimado desde crudo', () => {
  const r = per100For(pechuga, 'plancha');
  close(r.p, 30.0);
  assert.equal(r.origen, 'estimado');
});

test('per100For crudo es medido', () => {
  const r = per100For(pechuga, 'crudo');
  assert.equal(r.origen, 'medido');
  assert.equal(r.fuente, 'USDA');
  assert.equal(r.p, 22.5);
});

test('variante medida gana', () => {
  const f = { ...pechuga, variantes: [{ metodo: 'plancha', per100: { k: 165, p: 31, c: 0, g: 3.6 }, origen: 'medido', fuente: 'USDA' }] };
  const r = per100For(f, 'plancha');
  assert.equal(r.p, 31);
  assert.equal(r.origen, 'medido');
});

test('método inválido lanza', () => {
  assert.throws(() => per100For(pechuga, 'vapor'));
});

test('entryMacros preparado', () => {
  close(entryMacros({ food: pechuga, metodo: 'plancha', pesadoComo: 'preparado', gramos: 200, aceite: 'nada' }).p, 60.0);
});

test('entryMacros pesado crudo', () => {
  const r = entryMacros({ food: pechuga, metodo: 'plancha', pesadoComo: 'crudo', gramos: 200, aceite: 'nada' });
  assert.equal(r.p, 45);
  assert.equal(r.gramosCrudoEq, 200);
  assert.equal(r.origen, 'medido');
});

test('aceite cda', () => {
  const base = entryMacros({ food: pechuga, metodo: 'plancha', pesadoComo: 'preparado', gramos: 150, aceite: 'nada' });
  const con = entryMacros({ food: pechuga, metodo: 'plancha', pesadoComo: 'preparado', gramos: 150, aceite: 'cda' });
  close(con.g - base.g, 13);
  close(con.k - base.k, 117, 1);
});

test('aceite no aplica a crudo', () => {
  const a = entryMacros({ food: pechuga, metodo: 'crudo', pesadoComo: 'crudo', gramos: 100, aceite: 'cda' });
  assert.equal(a.g, 2.6);
});

test('arroz hervido', () => {
  close(per100For(arroz, 'hervido').k, 138.5, 0.1);
  close(entryMacros({ food: arroz, metodo: 'hervido', pesadoComo: 'preparado', gramos: 200, aceite: 'nada' }).gramosCrudoEq, 76.9);
});

test('arroz sin rend usa 2.6', () => {
  const { rend, ...sin } = arroz;
  close(per100For(sin, 'hervido').k, 138.5, 0.1);
});

test('papa frita suma grasa absorbida', () => {
  close(per100For(papa, 'frito').g, 0.1 / 0.55 + 14, 0.001);
});

test('papa frita pesada cruda suma grasa absorbida y es estimado', () => {
  const r = entryMacros({ food: papa, metodo: 'frito', pesadoComo: 'crudo', gramos: 200, aceite: 'nada' });
  const abs = (14 * (200 * 0.55)) / 100;
  close(r.g, 0.1 * 2 + abs, 0.051);
  close(r.k, 77 * 2 + 9 * abs, 1);
  assert.equal(r.origen, 'estimado');
});

test('apanado y frito pesado crudo también suma grasa absorbida', () => {
  const r = entryMacros({ food: pechuga, metodo: 'apanado_frito', pesadoComo: 'crudo', gramos: 100, aceite: 'nada' });
  close(r.g, 2.6 + (10 * (100 * 0.8)) / 100, 0.051);
  assert.equal(r.origen, 'estimado');
});

test('pechuga plancha pesada cruda no cambia', () => {
  const r = entryMacros({ food: pechuga, metodo: 'plancha', pesadoComo: 'crudo', gramos: 200, aceite: 'nada' });
  assert.deepEqual([r.k, r.p, r.g, r.origen], [240, 45, 5.2, 'medido']);
});

const atunLata = {
  id: 'atun', nombre: 'Atún en lata al agua', categoria: 'pescado', listo: true, fuente: 'USDA',
  per100: { k: 116, p: 25.5, c: 0, g: 0.8 }, variantes: [],
};

test('alimento listo: solo "crudo" con etiqueta "Tal cual"', () => {
  assert.ok(esListo(atunLata));
  assert.ok(!esListo(pechuga));
  assert.deepEqual(methodsFor('pescado', atunLata), ['crudo']);
  assert.ok(methodsFor('pescado', { ...atunLata, listo: false }).includes('hervido'));
  assert.equal(labelMetodo('crudo', atunLata), 'Tal cual');
  assert.equal(labelMetodo('crudo', pechuga), 'Crudo');
  assert.equal(labelMetodo('plancha', pechuga), 'A la plancha');
});

test('alimento listo: per100For y entryMacros usan per100 tal cual con cualquier método', () => {
  for (const metodo of ['crudo', 'hervido', 'plancha', 'frito']) {
    const b = per100For(atunLata, metodo);
    assert.equal(b.k, 116, metodo);
    assert.equal(b.origen, 'medido');
    for (const pesadoComo of ['crudo', 'preparado']) {
      const m = entryMacros({ food: atunLata, metodo, pesadoComo, gramos: 100, aceite: 'cda' });
      assert.equal(m.k, 116, `${metodo}/${pesadoComo}`);
      assert.equal(m.origen, 'medido');
      assert.equal(m.gramosCrudoEq, 100);
    }
  }
});
