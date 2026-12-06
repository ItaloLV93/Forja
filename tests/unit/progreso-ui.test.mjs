import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { alertasHtml, barrasHtml, promedioHtml, pesoGraficoSvg, pesoListaHtml, pesoResumenHtml, mantenimientoHtml, medidasResumenHtml, fotosHtml, parseNum, referenciaMantenimiento } from '../../src/ui/progreso.js';
import { tiraHtml, alertaHoyHtml } from '../../src/ui/hoy.js';
import { promedioSemana } from '../../src/lib/coach.js';
import { addDays } from '../../src/lib/dates.js';

const MAL = '"><img src=x onerror=alert(1)>';
const HOY = '2026-12-05';
const sinImg = (h) => assert.ok(!h.includes('<img src=x') && !h.includes('onerror=alert') || h.includes('&lt;img'), h);

test('parseNum acepta coma y rechaza basura', () => {
  assert.equal(parseNum('82,4'), 82.4);
  assert.equal(parseNum(' 80 '), 80);
  for (const x of ['', 'a', '-5', '1e3', '8 0', null, undefined, '80kg']) assert.ok(Number.isNaN(parseNum(x)), String(x));
});

test('alertasHtml escapa todo el texto y marca el nivel', () => {
  const h = alertasHtml([{ id: MAL, nivel: 'atencion', titulo: MAL, texto: MAL }, { id: 'b', nivel: 'info', titulo: 't', texto: 'x' }]);
  assert.ok(!h.includes('<img'), h);
  assert.ok(h.includes('alerta atencion') && h.includes('alerta info'));
  assert.equal(alertasHtml([]), '');
});

test('barras y promedio: sin registro y con registro', () => {
  const vacio = promedioSemana({}, { k: 2000 }, HOY);
  assert.match(promedioHtml(vacio, null), /Aún no hay días/);
  const prom = promedioSemana({ [HOY]: 2300, [addDays(HOY, -1)]: 1300 }, { k: 2000 }, HOY, { mantenimiento: 2500 });
  const h = promedioHtml(prom, { kcal: 2500, fuente: 'medido' });
  assert.match(h, /id="prom-kcal">1800</);
  assert.match(h, /Meta: 2000 kcal/);
  assert.match(h, /Mantenimiento medido: 2500 kcal/);
  assert.equal((barrasHtml(prom).match(/<li /g) || []).length, 7);
  assert.match(barrasHtml(prom), /data-estado="sobre"/);
});

test('gráfico de peso: necesita 2 puntos, dibuja puntos y línea', () => {
  assert.equal(pesoGraficoSvg([{ fecha: HOY, kg: 80 }], HOY), '');
  const pesos = [0, 7, 14, 21].map((n, i) => ({ fecha: addDays(HOY, -n), kg: 80 + i * 0.5 }));
  const svg = pesoGraficoSvg(pesos, HOY);
  assert.equal((svg.match(/<circle/g) || []).length, 4);
  assert.match(svg, /<polyline class="g-tend"/);
  assert.match(svg, /data-n="4"/);
  assert.ok(!/NaN|undefined/.test(svg), svg);
  assert.equal(pesoGraficoSvg([{ fecha: addDays(HOY, -200), kg: 80 }, { fecha: addDays(HOY, -150), kg: 79 }], HOY), '', 'fuera de las 12 semanas');
});

test('lista de pesos escapa notas', () => {
  const h = pesoListaHtml([{ fecha: HOY, kg: 80.5, nota: MAL }]);
  assert.ok(!h.includes('<img'), h);
  assert.match(h, /80,5 kg/);
  assert.equal(pesoListaHtml([]), '');
  assert.match(pesoResumenHtml([], HOY), /tendencia, no cada día/);
});

test('mantenimiento: explica qué falta o muestra confianza y botón de usar', () => {
  const falta = mantenimientoHtml({ ref: { kcal: null, fuente: null }, datos: { diasRegistro: 3, pesos: 1 }, medido: null, hoy: HOY, estimado: 2600 });
  assert.match(falta, /Llevas 3 días y 1 pesos/);
  assert.ok(!falta.includes('id="mant-usar"'));
  const medido = { kcal: 2500, confianza: 'media', dias: 20 };
  const ok = mantenimientoHtml({ ref: { kcal: 2500, fuente: 'medido', medido }, datos: {}, medido, hoy: HOY });
  assert.ok(ok.includes('id="mant-usar"') && ok.includes('Usar como mi mantenimiento') && /Confianza: <b>media/.test(ok));
  const usado = mantenimientoHtml({ ref: { kcal: 2500, fuente: 'guardado', medido }, datos: {}, medido, hoy: HOY });
  assert.ok(!usado.includes('id="mant-usar"') && usado.includes('id="mant-quitar"'));
});

test('referenciaMantenimiento: guardado > medido > estimado', () => {
  const perfil = { sexo: 'h', edad: 38, estatura_cm: 175, peso_ini: 90, peso_meta: 80, dias: 4 };
  assert.equal(referenciaMantenimiento({ perfil: { ...perfil, mantenimientoManual: { kcal: 2400 } }, pesos: [], diario: [], hoy: HOY }).fuente, 'guardado');
  const est = referenciaMantenimiento({ perfil, pesos: [], diario: [], hoy: HOY });
  assert.equal(est.fuente, 'estimado');
  assert.ok(est.kcal > 2000);
  assert.equal(referenciaMantenimiento({ perfil: null, pesos: [], diario: [], hoy: HOY }).kcal, null);
});

test('medidas: variación, grasa Navy y escape', () => {
  const m = [{ fecha: '2026-11-01', cintura: 95, cuello: 38 }, { fecha: '2026-12-01', cintura: 92, cuello: 38 }];
  const h = medidasResumenHtml(m, { sexo: 'h', estatura_cm: 175 });
  assert.match(h, /−3 cm/);
  assert.match(h, /id="med-navy"/);
  assert.match(medidasResumenHtml([{ fecha: '2026-12-01', cintura: 80, cuello: 31 }], { sexo: 'm', estatura_cm: 165 }), /Agrega la cadera/);
  assert.equal(medidasResumenHtml([], {}), '');
});

test('fotos: aviso de respaldo, entradas y escape del id', () => {
  const h = fotosHtml([{ id: MAL, fecha: HOY }], new Map([[MAL, 'blob:x']]));
  assert.ok(!h.includes('<img src=x'), h);
  assert.match(h, /no van en el respaldo/);
  assert.match(h, /capture="environment"/);
  assert.match(fotosHtml([]), /Aún no hay fotos/);
});

test('tira de Hoy: 7 días con estado, peso de hoy y solo 1 alerta de atención', () => {
  const prom = promedioSemana({ [HOY]: 2000, [addDays(HOY, -1)]: 1000 }, { k: 2000 }, HOY);
  const h = tiraHtml(prom, { seleccionado: HOY });
  assert.equal((h.match(/class="tira-dia /g) || []).length, 7);
  assert.match(h, /e-meta sel/);
  assert.match(h, /e-bajo/);
  assert.match(h, /Registrar peso de hoy/);
  assert.match(tiraHtml(prom, { seleccionado: HOY, pesoHoy: 81.2 }), /Peso de hoy: <b>81,2 kg/);
  const a = alertaHoyHtml([{ id: 'x', nivel: 'info', titulo: 'i', texto: 'i' }, { id: 'a', nivel: 'atencion', titulo: MAL, texto: 't' }, { id: 'b', nivel: 'atencion', titulo: 'otra', texto: 't' }]);
  assert.equal((a.match(/class="card alerta/g) || []).length, 1);
  assert.ok(!a.includes('<img') && !a.includes('otra'));
  assert.equal(alertaHoyHtml([{ id: 'x', nivel: 'info', titulo: 'i', texto: 'i' }]), '');
});

test('navegación: máximo 5 entradas y Semana registrada', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  const rutas = [...html.matchAll(/<a href="#(\w+)" data-route/g)].map((m) => m[1]);
  assert.deepEqual(rutas, ['hoy', 'comer', 'semana', 'entreno', 'perfil']);
  assert.ok(rutas.length <= 5);
  const app = readFileSync(new URL('../../src/app.js', import.meta.url), 'utf8');
  assert.match(app, /semana: \(el, ctx\) => mountProgreso/);
});

test('API falsa expone la misma superficie de pesos y medidas que la local', async () => {
  const { createLocalApi } = await import('../../src/lib/local.js');
  const loc = createLocalApi({ storage: { getItem: () => null, setItem() {} }, loadSeed: async () => [] });
  const { createApi } = await import('../fake/api.js');
  const fake = createApi();
  for (const ns of ['weights', 'measures']) assert.deepEqual(Object.keys(fake[ns]).sort(), Object.keys(loc[ns]).sort());
  await fake.weights.upsert({ fecha: HOY, kg: 80 });
  assert.equal((await fake.weights.list()).length, 1);
  assert.equal((await fake.backup.exportJson()).data.weights.length, 1);
});
