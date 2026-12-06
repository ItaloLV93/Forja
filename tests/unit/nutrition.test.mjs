import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bmr, targets } from '../../src/lib/nutrition.js';

const demo = { sexo: 'h', kg: 111.8, cm: 178, edad: 33 };

test('bmr Mifflin-St Jeor para Demo', () => {
  assert.ok(Math.abs(bmr(demo) - 2070.5) <= 0.5);
});

test('targets para Demo: bajar 20%, meta 95 kg, 3 días', () => {
  const t = targets({ ...demo, dias: 3, objetivo: 'bajar', pesoMeta: 95, ajustePct: 20 });
  assert.ok(Math.abs(t.k - 2400) <= 60, `k=${t.k}`);
  assert.equal(t.p, 190);
  assert.equal(t.g, Math.round((t.k * 0.3) / 9 / 5) * 5);
  const cEsperado = Math.max(0, Math.round((t.k - 4 * t.p - 9 * t.g) / 4 / 5) * 5);
  assert.equal(t.c, cEsperado);
  assert.equal(t.k % 10, 0);
  assert.ok(Math.abs(t.bmr - 2070.5) <= 0.5);
});

test('mantener no aplica ajuste', () => {
  const t = targets({ ...demo, dias: 3, objetivo: 'mantener', pesoMeta: 95 });
  assert.equal(t.k, Math.round((bmr(demo) * 1.45) / 10) * 10);
});

test('subir aplica +10%', () => {
  const t = targets({ ...demo, dias: 3, objetivo: 'subir', pesoMeta: 95 });
  assert.equal(t.k, Math.round((bmr(demo) * 1.45 * 1.1) / 10) * 10);
});

test('piso de 1800 kcal para hombres', () => {
  const t = targets({ sexo: 'h', kg: 60, cm: 165, edad: 40, dias: 2, objetivo: 'bajar', pesoMeta: 55, ajustePct: 50 });
  assert.equal(t.k, 1800);
});

test('piso de 1400 kcal para mujeres', () => {
  const t = targets({ sexo: 'm', kg: 50, cm: 155, edad: 30, dias: 2, objetivo: 'bajar', pesoMeta: 45, ajustePct: 40 });
  assert.equal(t.k, 1400);
});

test('c nunca es negativo', () => {
  const t = targets({ sexo: 'm', kg: 50, cm: 155, edad: 30, dias: 2, objetivo: 'bajar', pesoMeta: 150, ajustePct: 40 });
  assert.ok(t.c >= 0);
});

test('targets usa el mantenimiento medido cuando es razonable', async () => {
  const { targets } = await import('../../src/lib/nutrition.js');
  const base = { sexo: 'h', kg: 90, cm: 175, edad: 38, dias: 4, objetivo: 'bajar', pesoMeta: 80, ajustePct: 20 };
  const estimado = targets(base);
  const medido = targets({ ...base, mantenimiento: 2500 });
  assert.equal(medido.tdee, 2500);
  assert.equal(medido.k, 2000);
  assert.notEqual(medido.k, estimado.k);
  for (const malo of [null, undefined, 0, 'x', 500, 9000, NaN]) assert.equal(targets({ ...base, mantenimiento: malo }).k, estimado.k);
});
