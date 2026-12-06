import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatoReloj, parseSegundos, cronoNuevo, cronoIniciar, cronoPausar, cronoVuelta, cronoMs, cronoReiniciar, detalleVueltas,
  planIntervalos, planCuenta, faseEn, duracionTotalMs, transcurridoSesionMs, pausarSesion, reanudarSesion, normalizaPausa,
} from '../../src/lib/reloj.js';

test('formatoReloj con y sin centésimas, y horas', () => {
  assert.equal(formatoReloj(0), '00:00');
  assert.equal(formatoReloj(65432), '01:05');
  assert.equal(formatoReloj(65432, { centesimas: true }), '01:05.43');
  assert.equal(formatoReloj(3725000), '1:02:05');
  assert.equal(formatoReloj(-5), '00:00');
  assert.equal(formatoReloj(NaN), '00:00');
});

test('parseSegundos acepta segundos y m:ss y rechaza el resto', () => {
  assert.equal(parseSegundos('90'), 90);
  assert.equal(parseSegundos(' 1:30 '), 90);
  for (const x of ['', '0', 'abc', '1:75', '-5', '6000', '1,5', null]) assert.equal(parseSegundos(x), null);
});

test('cronómetro usa marcas de tiempo, pausa y reanuda sin perder tiempo', () => {
  let c = cronoIniciar(cronoNuevo(), 1000);
  assert.equal(cronoMs(c, 1500), 500);
  c = cronoPausar(c, 2000);
  assert.equal(cronoMs(c, 9999), 1000);
  c = cronoIniciar(c, 10000);
  assert.equal(cronoMs(c, 10250), 1250);
  assert.equal(cronoIniciar(c, 99999), c);
  assert.deepEqual(cronoReiniciar(), cronoNuevo());
});

test('vueltas: tiempos parciales y mejor/peor desde 3 vueltas', () => {
  let c = cronoIniciar(cronoNuevo(), 0);
  assert.deepEqual(cronoVuelta(cronoNuevo(), 5).vueltas, []);
  for (const t of [3000, 5000, 9000]) c = cronoVuelta(c, t);
  const d = detalleVueltas(c.vueltas);
  assert.deepEqual(d.map((x) => x.parcial), [3000, 2000, 4000]);
  assert.deepEqual(d.map((x) => [x.mejor, x.peor]), [[false, false], [true, false], [false, true]]);
  assert.equal(detalleVueltas([1000, 2000]).some((x) => x.mejor || x.peor), false);
});

test('planIntervalos: sin descanso tras la última ronda y tope de rondas', () => {
  const f = planIntervalos({ trabajoS: 30, descansoS: 10, rondas: 3 });
  assert.deepEqual(f.map((x) => `${x.tipo}${x.ronda}`), ['trabajo1', 'descanso1', 'trabajo2', 'descanso2', 'trabajo3']);
  assert.equal(duracionTotalMs(f), 30000 * 3 + 10000 * 2);
  assert.equal(planIntervalos({ trabajoS: 20, descansoS: 0, rondas: 2 }).length, 2);
  assert.deepEqual(planIntervalos({ trabajoS: 0, descansoS: 5, rondas: 2 }), []);
  assert.equal(planIntervalos({ trabajoS: 5, descansoS: 0, rondas: 500 }).length, 99);
  assert.equal(planCuenta(45)[0].durMs, 45000);
  assert.deepEqual(planCuenta(0), []);
});

test('faseEn ubica la fase y el restante, y detecta el fin', () => {
  const f = planIntervalos({ trabajoS: 30, descansoS: 10, rondas: 2 });
  let r = faseEn(f, 0);
  assert.equal(r.indice, 0); assert.equal(r.restanteMs, 30000);
  r = faseEn(f, 30000);
  assert.equal(r.fase.tipo, 'descanso'); assert.equal(r.restanteMs, 10000);
  r = faseEn(f, 45000);
  assert.equal(r.fase.tipo, 'trabajo'); assert.equal(r.fase.ronda, 2); assert.equal(r.restanteMs, 25000);
  r = faseEn(f, 70000);
  assert.equal(r.terminado, true); assert.equal(r.fase, null);
  assert.equal(faseEn([], 0).terminado, true);
});

test('cronómetro de sesión descuenta pausas y sobrevive a recargas', () => {
  let s = { inicio: 1000, pausaAcum: 0, pausadoDesde: null };
  assert.equal(transcurridoSesionMs(s, 11000), 10000);
  s = pausarSesion(s, 11000);
  assert.equal(transcurridoSesionMs(s, 500000), 10000);
  assert.equal(pausarSesion(s, 20000), s);
  s = reanudarSesion(s, 61000); // 50 s de pausa
  assert.equal(s.pausaAcum, 50000);
  assert.equal(transcurridoSesionMs(s, 71000), 20000);
  assert.equal(reanudarSesion(s, 99999), s);
  const viejo = normalizaPausa({ inicio: 5, pausaAcum: 'x', pausadoDesde: 1 });
  assert.deepEqual([viejo.pausaAcum, viejo.pausadoDesde], [0, null]);
});
