import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  e1RM, progresion, volumenSesion, volumenSemanalPorGrupo, recordPersonal, prsNuevos, serieE1rm, calcularDiscos, formatoDuracion, incrementoPorEquipo,
  IDS_GRUPO, IDS_EQUIPO,
} from '../../src/lib/entreno.js';
import { graficoE1rmSvg, textoDiscos, leerSesionActual, CLAVE_SESION } from '../../src/ui/entreno.js';

const op = { repMin: 8, repMax: 12, incremento: 2.5 };

test('e1RM (Epley) y casos inválidos', () => {
  assert.equal(e1RM(100, 1), 100);
  assert.equal(e1RM(100, 5), 116.7);
  assert.equal(e1RM(60, 10), 80);
  for (const [k, r] of [[0, 5], [-10, 5], [100, 0], [NaN, 5], ['100', 5], [100, undefined]]) assert.equal(e1RM(k, r), 0);
});

test('progresión: sube la carga al lograr el tope con RPE <= 9', () => {
  const r = progresion([{ kg: 60, reps: 12, rpe: 8 }, { kg: 60, reps: 12, rpe: 9 }, { kg: 60, reps: 12 }], op);
  assert.equal(r.kg, 62.5); assert.equal(r.reps, 8); assert.equal(r.sube, true);
});

test('progresión: mantiene y pide una repetición más', () => {
  const r = progresion([{ kg: 60, reps: 12 }, { kg: 60, reps: 10 }, { kg: 60, reps: 9 }], op);
  assert.equal(r.kg, 60); assert.equal(r.reps, 10); assert.equal(r.sube, false);
  // tope de reps pero con RPE 10: no sube
  const r2 = progresion([{ kg: 60, reps: 12, rpe: 10 }, { kg: 60, reps: 12, rpe: 8 }], op);
  assert.equal(r2.kg, 60); assert.equal(r2.reps, 12); assert.equal(r2.sube, false);
  // nunca pide menos que el mínimo ni más que el máximo
  assert.equal(progresion([{ kg: 20, reps: 3 }], op).reps, 8);
});

test('progresión: sin historial o datos inválidos, sin sugerencia', () => {
  assert.equal(progresion([], op), null);
  assert.equal(progresion(undefined, op), null);
  assert.equal(progresion([{ kg: 'x', reps: 5 }], op), null);
  assert.equal(progresion([{ kg: 50, reps: 10 }], {}), null);
});

test('volumen de sesión y por grupo', () => {
  const ses = { fecha: '2026-01-05', series: [{ ejercicio_id: 'a', kg: 50, reps: 10 }, { ejercicio_id: 'a', kg: 50, reps: 8 }, { ejercicio_id: 'b', kg: 20, reps: 12 }, { ejercicio_id: 'z', kg: 10, reps: 10 }] };
  assert.equal(volumenSesion(ses), 500 + 400 + 240 + 100);
  assert.equal(volumenSesion({ series: [] }), 0);
  assert.equal(volumenSesion(null), 0);
  const g = volumenSemanalPorGrupo([ses, { fecha: '2026-01-06', series: [{ ejercicio_id: 'b', kg: 20, reps: 10 }] }], [{ id: 'a', grupo: 'pecho' }, { id: 'b', grupo: 'espalda' }]);
  assert.deepEqual(g, { pecho: { series: 2, volumen: 900 }, espalda: { series: 2, volumen: 440 }, otro: { series: 1, volumen: 100 } });
  assert.deepEqual(volumenSemanalPorGrupo([], []), {});
});

test('récords personales y récords nuevos', () => {
  const s1 = { fecha: '2026-01-01', series: [{ ejercicio_id: 'a', kg: 60, reps: 10 }, { ejercicio_id: 'a', kg: 70, reps: 3 }] };
  const s2 = { fecha: '2026-01-08', series: [{ ejercicio_id: 'a', kg: 62.5, reps: 10 }] };
  const r = recordPersonal([s1, s2], 'a');
  assert.equal(r.e1rm.valor, e1RM(62.5, 10)); assert.equal(r.e1rm.fecha, '2026-01-08');
  assert.deepEqual(r.pesoMax, { kg: 70, reps: 3, fecha: '2026-01-01' });
  assert.equal(recordPersonal([s1], 'zz'), null);
  assert.equal(recordPersonal([], 'a'), null);
  assert.deepEqual(serieE1rm([s2, s1], 'a').map((p) => p.fecha), ['2026-01-01', '2026-01-08']);
  const nueva = { fecha: '2026-01-15', series: [{ ejercicio_id: 'a', kg: 65, reps: 10 }, { ejercicio_id: 'b', kg: 10, reps: 10 }] };
  const prs = prsNuevos([s1, s2], nueva);
  assert.equal(prs.length, 2);
  assert.equal(prs.find((p) => p.ejercicio_id === 'a').primera, false);
  assert.equal(prs.find((p) => p.ejercicio_id === 'b').primera, true);
  assert.deepEqual(prsNuevos([s1, s2], { fecha: '2026-01-15', series: [{ ejercicio_id: 'a', kg: 40, reps: 10 }] }), []);
});

test('calculadora de discos', () => {
  assert.deepEqual(calcularDiscos(100), { porLado: [25, 15], resto: 0 });
  assert.deepEqual(calcularDiscos(20), { porLado: [], resto: 0 });
  assert.deepEqual(calcularDiscos(62.5), { porLado: [20, 1.25], resto: 0 });
  assert.deepEqual(calcularDiscos(142.5), { porLado: [25, 25, 10, 1.25], resto: 0 });
  assert.deepEqual(calcularDiscos(61), { porLado: [20], resto: 1 });
  assert.deepEqual(calcularDiscos(60, 15, [20, 10]), { porLado: [20], resto: 5 });
});

test('discos: validación', () => {
  assert.throws(() => calcularDiscos(15), /al menos el de la barra/);
  assert.throws(() => calcularDiscos(NaN), /números válidos/);
  assert.throws(() => calcularDiscos('80'), /números válidos/);
  assert.throws(() => calcularDiscos(80, -5), /barra/);
  assert.throws(() => calcularDiscos(80, 150), /barra/);
  assert.throws(() => calcularDiscos(5000), /1000/);
  assert.throws(() => calcularDiscos(80, 20, []), /discos/);
  assert.throws(() => calcularDiscos(80, 20, [0, -5]), /discos/);
  assert.deepEqual(calcularDiscos(30, 20, [5, 25, 'x']), { porLado: [5], resto: 0 });
});

test('formatoDuracion', () => {
  assert.equal(formatoDuracion(0), '0:00');
  assert.equal(formatoDuracion(75), '1:15');
  assert.equal(formatoDuracion(3725), '1:02:05');
  assert.equal(formatoDuracion(-3), '0:00');
  assert.equal(formatoDuracion(NaN), '0:00');
  assert.equal(formatoDuracion(59.9), '0:59');
});

test('incremento según equipo y listas de grupos', () => {
  assert.equal(incrementoPorEquipo('mancuernas'), 2);
  assert.equal(incrementoPorEquipo('barra'), 2.5);
});

test('biblioteca base: ids únicos, grupos válidos y plantillas coherentes', () => {
  const j = JSON.parse(readFileSync(new URL('../../data/ejercicios.json', import.meta.url), 'utf8'));
  assert.ok(j.ejercicios.length >= 60);
  const ids = new Set(j.ejercicios.map((e) => e.id));
  assert.equal(ids.size, j.ejercicios.length);
  for (const e of j.ejercicios) {
    assert.match(e.id, /^b-[a-z0-9-]+$/);
    assert.ok(IDS_GRUPO.includes(e.grupo), e.id); assert.ok(IDS_EQUIPO.includes(e.equipo), e.id);
  }
  for (const g of IDS_GRUPO) assert.ok(j.ejercicios.some((e) => e.grupo === g), g);
  assert.deepEqual(j.plantillas.map((p) => p.nombre), ['Espalda y bíceps', 'Piernas', 'Pecho, tríceps y hombros']);
  for (const p of j.plantillas) for (const x of p.ejercicios) {
    assert.ok(ids.has(x.ejercicio_id), x.ejercicio_id);
    assert.ok(x.repMin <= x.repMax && x.series >= 1);
  }
});

test('gráfico e1RM y texto de discos', () => {
  assert.match(graficoE1rmSvg([{ fecha: '2026-01-01', valor: 80 }]), /Con dos sesiones/);
  const svg = graficoE1rmSvg([{ fecha: '2026-01-01', valor: 80 }, { fecha: '2026-01-08', valor: 85 }, { fecha: '2026-01-15', valor: 85 }]);
  assert.match(svg, /data-n="3"/); assert.match(svg, /<polyline/);
  assert.equal(textoDiscos({ porLado: [], resto: 0 }), 'Solo la barra, sin discos.');
  assert.equal(textoDiscos({ porLado: [25, 25, 1.25], resto: 0 }), 'Por lado: 2 × 25 + 1,25 kg.');
});

test('sesión en curso: lectura robusta', () => {
  const mk = (v) => ({ getItem: () => v });
  assert.equal(leerSesionActual(mk(null)), null);
  assert.equal(leerSesionActual(mk('no es json')), null);
  assert.equal(leerSesionActual(mk('{"plan":[],"series":[],"inicio":1}')), null);
  const ok = { inicio: 1, idx: 9, plan: [{ ejercicio_id: 'a', series: 3, repMin: 8, repMax: 12, descansoSeg: 60 }], series: [{ ix: 0, ejercicio_id: 'a', kg: 10, reps: 5 }, { ix: 4, ejercicio_id: 'a', kg: 10, reps: 5 }, { basura: 1 }] };
  const s = leerSesionActual(mk(JSON.stringify(ok)));
  assert.equal(s.idx, 0); assert.equal(s.series.length, 1);
  assert.equal(CLAVE_SESION, 'forja:entreno:actual:v1');
});
