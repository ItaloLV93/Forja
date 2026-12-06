import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hoyBody, ringSvg } from '../../src/ui/hoy.js';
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

test('ringSvg: porcentaje de la meta, arco limitado a 100 % y marca de exceso', () => {
  const metas = { k: 2000 };
  const mitad = ringSvg({ k: 1000 }, metas);
  assert.match(mitad, /class="ring-arco" data-pct="50"[^>]*stroke-dasharray="232\.5 465"/);
  const sobre = ringSvg({ k: 2500 }, metas);
  assert.match(sobre, /class="ring-arco sobre" data-pct="125"[^>]*stroke-dasharray="465 465"/);
  assert.match(ringSvg({ k: 0 }, { k: 0 }), /data-pct="0"[^>]*stroke-dasharray="0 465"/);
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

test('onboardingView: botón de cerrar sesión solo con perfil y fuera del modo personal', async () => {
  const { onboardingView } = await import('../../src/ui/onboarding.js');
  assert.ok(onboardingView({ nombre: 'x' }).includes('id="salir"'));
  assert.ok(!onboardingView({ nombre: 'x' }, { local: true }).includes('id="salir"'));
  assert.ok(!onboardingView(null).includes('id="salir"'));
});

test('resultadoHtml: estrella y chip Propio solo con opts.fav, todo escapado', () => {
  const sin = resultadoHtml({ id: 'c-x', nombre: 'X', per100: { k: 10 } });
  assert.ok(!sin.includes('class="fav"') && !sin.includes('Propio'));
  const con = resultadoHtml({ id: 'c-x', nombre: MAL, per100: { k: 10 } }, { fav: true });
  assert.ok(con.includes('aria-pressed="true"') && con.includes('Propio') && !con.includes('<img'));
  assert.ok(!resultadoHtml({ id: 'otro', nombre: 'Y' }, { fav: false }).includes('Propio'));
});
