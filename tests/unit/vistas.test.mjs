import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hoyBody, barbellSvg } from '../../src/ui/hoy.js';
import { resultadoHtml, opcionesHtml } from '../../src/ui/addfood.js';

const MAL = '"><img src=x onerror=alert(1)>';
const perfil = { metas: { k: 2400, p: 190, c: 230, g: 80 }, agua_l: 3 };

test('hoyBody escapa nombre e id de las entradas', () => {
  const html = hoyBody({ entries: [{ id: MAL, comida: 'cena', nombre: MAL, gramos: 100, metodo: 'plancha', pesado_como: 'crudo', macros: { k: 1, p: 1, c: 0, g: 0 } }], vasos: 0, profile: perfil });
  assert.ok(!html.includes('<img'), html);
  assert.ok(html.includes('&quot;&gt;&lt;img'));
});

test('hoyBody: kcal disponibles y sobre la meta', () => {
  const e = (k) => ({ id: '1', comida: 'cena', nombre: 'x', gramos: 1, macros: { k, p: 0, c: 0, g: 0 } });
  assert.match(hoyBody({ entries: [e(400)], vasos: 0, profile: perfil }), /2000<\/div><p[^>]*>kcal disponibles de 2400/);
  assert.match(hoyBody({ entries: [e(2500)], vasos: 0, profile: perfil }), /sobre" id="kcal-num">100<\/div><p[^>]*>kcal sobre la meta/);
});

test('barbellSvg: disco pasado de 105 % lleva borde grueso', () => {
  const svg = barbellSvg({ p: 210, c: 0, g: 40 }, { p: 190, c: 230, g: 80 });
  assert.match(svg, /class="disco sobre" data-macro="p" data-pct="111"[^>]*stroke-width="4"/);
  assert.match(svg, /class="disco" data-macro="c" data-pct="0"[^>]*height="13"/);
  assert.match(svg, /class="disco" data-macro="g" data-pct="50"[^>]*height="54"/);
});

test('resultadoHtml escapa nombre, marca e id', () => {
  const html = resultadoHtml({ id: MAL, nombre: MAL, marca: MAL, per100: { k: 10 } });
  assert.ok(!html.includes('<img'), html);
});

test('opcionesHtml oculta chips si solo hay crudo', () => {
  assert.equal(opcionesHtml({ categoria: 'lacteo' }, { metodo: 'crudo', pesado: 'preparado', aceite: 'nada' }), '');
  const h = opcionesHtml({ categoria: 'ave' }, { metodo: 'hervido', pesado: 'preparado', aceite: 'nada' });
  assert.ok(h.includes('id="f-metodo"') && h.includes('id="f-pesado"') && !h.includes('id="f-aceite"'));
});
