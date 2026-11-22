// Corre el catálogo REAL (data/catalog/seed.json) por los valores por defecto de la hoja "Comer"
// (metodoInicial + pesado por defecto + primera porción) para atrapar macros absurdas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { entryMacros, methodsFor } from '../../src/lib/cooking.js';
import { metodoInicial, pesadoInicial, pesadoDePorcion } from '../../src/lib/diario.js';
import { YIELDS } from '../../src/lib/yields.js';

const seed = JSON.parse(readFileSync(new URL('../../data/catalog/seed.json', import.meta.url), 'utf8'));
const byName = (n) => {
  const f = seed.find((x) => x.nombre === n);
  assert.ok(f, `falta ${n} en el catálogo`);
  return f;
};

// Reproduce lo que hace addfood.js al abrir la hoja y tocar la primera porción (sin aceite).
function porDefecto(food, { porcion } = {}) {
  const metodo = metodoInicial(food, []);
  let pesado = pesadoInicial(food, {});
  const porciones = (food.porciones || []).filter((p) => p && Number(p.g) > 0);
  const p = porcion ? porciones.find((x) => x.nombre === porcion) : porciones[0];
  if (porcion) assert.ok(p, `${food.nombre}: falta porción ${porcion}`);
  const pz = pesadoDePorcion(p);
  if (pz) pesado = pz;
  const gramos = p ? Number(p.g) : 100;
  const pesadoComo = metodo === 'crudo' ? 'crudo' : pesado;
  const m = entryMacros({ food, metodo, pesadoComo, gramos, aceite: 'nada' });
  // Mismo estado a 100 g (evita el redondeo de kcal en porciones de 1 g).
  const m100 = entryMacros({ food, metodo, pesadoComo, gramos: 100, aceite: 'nada' });
  return { metodo, pesadoComo, gramos, p, m, m100 };
}

const COCINA = Object.keys(YIELDS).filter((c) => Object.keys(YIELDS[c]).length > 0);

test('cada alimento del catálogo da kcal razonables con los valores por defecto', () => {
  const malos = [];
  for (const f of seed) {
    const { metodo, pesadoComo, gramos, p, m100 } = porDefecto(f);
    const ganaAgua = metodo !== 'crudo' && pesadoComo === 'preparado' && (methodsFor(f.categoria, f).length > 1)
      && (f.categoria === 'cereal' || f.categoria === 'legumbre');
    let ratio;
    if (ganaAgua) {
      // Cereal/legumbre pesado cocido: solo es válido si la porción dice explícitamente "cocido";
      // la comparación se hace contra el peso seco equivalente.
      if (!p || p.estado !== 'cocido') { malos.push(`${f.nombre}: pesado cocido por defecto sin porción "cocido"`); continue; }
      ratio = ((m100.k / m100.gramosCrudoEq) * 100) / f.per100.k;
    } else {
      ratio = m100.k / f.per100.k;
    }
    if (f.per100.k > 0 && !(ratio >= 0.6 && ratio <= 1.6)) {
      malos.push(`${f.nombre}: ${metodo}/${pesadoComo} ${gramos} g -> ${m100.k} kcal/100 g (x${ratio.toFixed(2)} de per100)`);
    }
  }
  assert.deepEqual(malos, []);
});

test('porciones de categorías con cocción declaran estado crudo|cocido', () => {
  const sin = [];
  for (const f of seed) {
    if (!COCINA.includes(f.categoria)) continue;
    for (const p of f.porciones || []) if (p.estado !== 'crudo' && p.estado !== 'cocido') sin.push(`${f.nombre} / ${p.nombre}`);
  }
  assert.deepEqual(sin, []);
});

test('enlatados, cecinas, harinas, cereales de desayuno, sashimi y surimi son "listo"', () => {
  const re = /en lata|ahumad|sashimi|surimi|harina|maicena|s[eé]mola|tocino|chorizo|longaniza|jam[oó]n|vienes|en polvo|cereal de|marraqueta|^pan /i;
  const faltan = seed.filter((f) => re.test(f.nombre) && f.categoria !== 'preparacion' && f.categoria !== 'snack' && f.listo !== true).map((f) => f.nombre);
  assert.deepEqual(faltan, []);
  for (const f of seed) if (f.listo) assert.deepEqual(methodsFor(f.categoria, f), ['crudo'], f.nombre);
});

test('casos concretos: Avena 30 g seca, Atún en lata, Harina de trigo, Cereal de maíz, Chorizo, Arroz', () => {
  const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
  const avena = porDefecto(byName('Avena'), { porcion: '4 cucharadas' });
  assert.equal(avena.pesadoComo, 'crudo');
  close(avena.m.k, 117, 2, 'Avena 4 cucharadas (30 g)');
  close(porDefecto(byName('Atún en lata al agua'), { porcion: '1/2 lata' }).m.k * (100 / 60), 116, 2, 'Atún en lata 100 g');
  const atun = entryMacros({ food: byName('Atún en lata al agua'), metodo: metodoInicial(byName('Atún en lata al agua'), []), pesadoComo: 'preparado', gramos: 100 });
  close(atun.k, 116, 1, 'Atún en lata 100 g');
  const harina = byName('Harina de trigo');
  assert.equal(metodoInicial(harina, []), 'crudo');
  close(entryMacros({ food: harina, metodo: metodoInicial(harina, []), pesadoComo: 'preparado', gramos: 100 }).k, 364, 1, 'Harina de trigo 100 g');
  const cereal = byName('Cereal de maíz tostado');
  close(entryMacros({ food: cereal, metodo: metodoInicial(cereal, []), pesadoComo: 'preparado', gramos: 100 }).k, 357, 1, 'Cereal de maíz 100 g');
  const chorizo = byName('Chorizo');
  close(entryMacros({ food: chorizo, metodo: metodoInicial(chorizo, []), pesadoComo: 'preparado', gramos: 100 }).k, 455, 1, 'Chorizo 100 g');
  const arroz = porDefecto(byName('Arroz blanco'));
  assert.equal(arroz.pesadoComo, 'preparado');
  close(arroz.m.k, 208, 3, 'Arroz 1 taza cocido (160 g)');
});
