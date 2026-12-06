import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  comidaPorHora, tituloDia, diaActivo, diaGuardado, sumarMacros, escalaDisco, parseGramos, usadosDe,
  ultimoMetodo, metodoInicial, pesadoInicial, pesadoDePorcion, conAceite, chipMetodo, etiquetaOrigen, metaVasos,
} from '../../src/lib/diario.js';

test('comidaPorHora usa la hora de Santiago', () => {
  // 2026-11-22 es horario de verano en Chile (UTC-3).
  assert.equal(comidaPorHora(new Date('2026-11-22T12:00:00Z')), 'desayuno'); // 09:00
  assert.equal(comidaPorHora(new Date('2026-11-22T14:00:00Z')), 'almuerzo'); // 11:00
  assert.equal(comidaPorHora(new Date('2026-11-22T18:59:00Z')), 'almuerzo'); // 15:59
  assert.equal(comidaPorHora(new Date('2026-11-22T19:00:00Z')), 'cena'); // 16:00
  assert.equal(comidaPorHora(new Date('2026-11-22T23:59:00Z')), 'cena'); // 20:59
  assert.equal(comidaPorHora(new Date('2026-11-23T00:00:00Z')), 'snack'); // 21:00
  assert.equal(comidaPorHora(new Date('2026-11-22T03:30:00Z')), 'desayuno'); // 00:30
});

test('tituloDia: Hoy, Ayer y día de la semana', () => {
  assert.equal(tituloDia('2026-11-22', '2026-11-22'), 'Hoy');
  assert.equal(tituloDia('2026-11-21', '2026-11-22'), 'Ayer');
  assert.equal(tituloDia('2026-11-16', '2026-11-22'), 'Lunes 16-11-2026');
  assert.equal(tituloDia('2026-11-20', '2026-11-22'), 'Viernes 20-11-2026');
});

test('sumarMacros suma y tolera entradas sin macros', () => {
  const t = sumarMacros([
    { macros: { k: 100, p: 10.5, c: 2, g: 1 } },
    { macros: { k: 50, p: 0.25, c: 0, g: 3 } },
    { macros: null },
  ]);
  assert.deepEqual(t, { k: 150, p: 10.75, c: 2, g: 4 });
  assert.deepEqual(sumarMacros([]), { k: 0, p: 0, c: 0, g: 0 });
});

test('escalaDisco: proporción, mínimo visible y exceso', () => {
  assert.deepEqual(escalaDisco(95, 190), { pct: 50, frac: 0.5, sobre: false });
  assert.equal(escalaDisco(0, 190).frac, 0.12);
  assert.equal(escalaDisco(5, 190).frac, 0.12);
  assert.deepEqual(escalaDisco(199, 190), { pct: 105, frac: 1, sobre: false });
  assert.equal(escalaDisco(200, 190).sobre, true); // 105,3 %
  assert.deepEqual(escalaDisco(210, 190), { pct: 111, frac: 1, sobre: true });
  assert.deepEqual(escalaDisco(10, 0), { pct: 0, frac: 0.12, sobre: false });
});

test('parseGramos valida 0 < g <= 5000 y acepta coma decimal', () => {
  assert.equal(parseGramos('200'), 200);
  assert.equal(parseGramos(' 12,5 '), 12.5);
  assert.equal(parseGramos('5000'), 5000);
  for (const bad of ['', '0', '-3', '5001', 'abc', '1e9', '12,5,3', null, undefined]) {
    assert.equal(parseGramos(bad), null, String(bad));
  }
});

test('usadosDe cuenta por food_id', () => {
  const m = usadosDe([{ food_id: 'a' }, { food_id: 'b' }, { food_id: 'a' }, { food_id: null }]);
  assert.equal(m.get('a'), 2);
  assert.equal(m.get('b'), 1);
  assert.equal(m.size, 2);
});

test('ultimoMetodo toma la entrada más reciente del alimento', () => {
  const es = [
    { food_id: 'a', metodo: 'horno', fecha: '2026-11-20', created_at: '2026-11-20T10:00:00Z' },
    { food_id: 'a', metodo: 'plancha', fecha: '2026-11-21', created_at: '2026-11-21T10:00:00Z' },
    { food_id: 'b', metodo: 'frito', fecha: '2026-11-22', created_at: '2026-11-22T10:00:00Z' },
  ];
  assert.equal(ultimoMetodo(es, 'a'), 'plancha');
  assert.equal(ultimoMetodo(es, 'z'), null);
});

test('metodoInicial: último usado válido, si no primer cocido en carnes/cereales, si no crudo', () => {
  const ave = { id: 'p', categoria: 'ave' };
  assert.equal(metodoInicial(ave, []), 'hervido');
  assert.equal(metodoInicial(ave, [{ food_id: 'p', metodo: 'plancha', created_at: '1' }]), 'plancha');
  // método guardado que ya no es válido -> se ignora
  assert.equal(metodoInicial(ave, [{ food_id: 'p', metodo: 'salteado', created_at: '1' }]), 'hervido');
  assert.equal(metodoInicial({ id: 'r', categoria: 'cereal', rend: 2.6 }, []), 'hervido');
  assert.equal(metodoInicial({ id: 'q', categoria: 'cereal', variantes: [{ metodo: 'hervido', origen: 'medido' }] }, []), 'hervido');
  // cereal sin rend ni variante cocida (harina, maicena) -> crudo
  assert.equal(metodoInicial({ id: 'h', categoria: 'cereal' }, []), 'crudo');
  assert.equal(metodoInicial({ id: 'h', categoria: 'cereal', rend: null, variantes: [] }, [{ food_id: 'h', metodo: 'hervido', created_at: '1' }]), 'hervido');
  assert.equal(metodoInicial({ id: 'l', categoria: 'legumbre' }, []), 'hervido');
  assert.equal(metodoInicial({ id: 't', categoria: 'tuberculo' }, []), 'hervido');
  assert.equal(metodoInicial({ id: 'v', categoria: 'vacuno' }, []), 'hervido');
  assert.equal(metodoInicial({ id: 'h', categoria: 'huevo' }, []), 'crudo');
  assert.equal(metodoInicial({ id: 'x', categoria: 'verdura' }, []), 'crudo');
  assert.equal(metodoInicial({ id: 'm', categoria: 'lacteo' }, []), 'crudo');
});

test('metodoInicial: alimento listo siempre crudo (tal cual), aunque se haya usado otro método', () => {
  const atun = { id: 'a', categoria: 'pescado', listo: true };
  assert.equal(metodoInicial(atun, []), 'crudo');
  assert.equal(metodoInicial(atun, [{ food_id: 'a', metodo: 'hervido', created_at: '1' }]), 'crudo');
  assert.equal(metodoInicial({ id: 'c', categoria: 'cerdo', listo: true }, []), 'crudo');
});

test('pesadoInicial y pesadoDePorcion', () => {
  assert.equal(pesadoInicial({ id: 'x' }, {}), 'preparado');
  assert.equal(pesadoInicial({ id: 'x' }, { x: 'crudo' }), 'crudo');
  assert.equal(pesadoInicial({ id: 'x' }, { x: 'raro' }), 'preparado');
  assert.equal(pesadoDePorcion({ nombre: '4 cucharadas', g: 30, estado: 'crudo' }), 'crudo');
  assert.equal(pesadoDePorcion({ nombre: '1 taza cocido', g: 160, estado: 'cocido' }), 'preparado');
  assert.equal(pesadoDePorcion({ nombre: '1 vaso', g: 200 }), null);
  assert.equal(pesadoDePorcion(null), null);
});

test('conAceite solo para métodos con grasa agregada', () => {
  for (const m of ['plancha', 'salteado', 'frito', 'apanado_frito', 'horno', 'parrilla']) assert.ok(conAceite(m), m);
  for (const m of ['crudo', 'hervido', 'vapor', 'guisado', 'microondas']) assert.ok(!conAceite(m), m);
});

test('chipMetodo arma "plancha · pesado cocido"', () => {
  assert.equal(chipMetodo({ metodo: 'plancha', pesado_como: 'preparado' }), 'plancha · pesado cocido');
  assert.equal(chipMetodo({ metodo: 'horno', pesado_como: 'crudo' }), 'horno · pesado crudo');
  assert.equal(chipMetodo({ metodo: 'apanado_frito', pesado_como: 'preparado' }), 'apanado y frito · pesado cocido');
  assert.equal(chipMetodo({ metodo: 'crudo', pesado_como: 'crudo' }), '');
  assert.equal(chipMetodo({ metodo: null }), '');
});

test('etiquetaOrigen: medido con fuente o estimado; marca sin verificar', () => {
  const f = { fuente: 'INTA', verificado: true };
  assert.equal(etiquetaOrigen(f, { origen: 'medido', fuente: 'INTA' }), 'medido · INTA');
  assert.equal(etiquetaOrigen(f, { origen: 'estimado' }), 'estimado · rendimiento de cocción');
  assert.equal(etiquetaOrigen({ ...f, verificado: false }, { origen: 'medido', fuente: 'INTA' }), 'medido · INTA · sin verificar');
  assert.equal(etiquetaOrigen({ fuente: 'X' }, { origen: 'medido' }), 'medido · X');
  assert.equal(etiquetaOrigen({}, { origen: 'medido' }), 'medido');
});

test('metaVasos: vasos de 250 ml desde litros', () => {
  assert.equal(metaVasos(3), 12);
  assert.equal(metaVasos(2.1), 9);
  assert.equal(metaVasos(null), 8);
  assert.equal(metaVasos('x'), 8);
});

test('diaActivo: null = hoy, resuelto con el reloj en cada llamada', () => {
  const antes = new Date('2026-11-23T02:59:00Z'); // 23:59 del 22 en Santiago
  const despues = new Date('2026-11-23T03:01:00Z'); // 00:01 del 23
  assert.equal(diaActivo(null, antes), '2026-11-22');
  assert.equal(diaActivo(null, despues), '2026-11-23');
  assert.equal(diaActivo('2026-11-20', despues), '2026-11-20');
  assert.equal(diaActivo('2026-11-30', despues), '2026-11-23'); // futuro -> hoy
});

test('diaGuardado: hoy o futuro se guarda como null', () => {
  const now = new Date('2026-11-22T15:00:00Z');
  assert.equal(diaGuardado('2026-11-22', now), null);
  assert.equal(diaGuardado('2026-11-25', now), null);
  assert.equal(diaGuardado('2026-11-21', now), '2026-11-21');
  assert.equal(diaGuardado(null, now), null);
});

import { estadoEdicion, escalarMacros, fechaMovible } from '../../src/lib/diario.js';

test('estadoEdicion recupera método, pesado y aceite de la entrada', () => {
  assert.deepEqual(estadoEdicion({ metodo: 'plancha', pesado_como: 'crudo', aceite: 'cda' }), { metodo: 'plancha', pesado: 'crudo', aceite: 'cda' });
  assert.deepEqual(estadoEdicion({ metodo: 'hervido', pesado_como: 'preparado', aceite: 'cda' }), { metodo: 'hervido', pesado: 'preparado', aceite: 'nada' });
  assert.deepEqual(estadoEdicion({}), { metodo: 'crudo', pesado: 'preparado', aceite: 'nada' });
});

test('escalarMacros ajusta por gramos y tolera datos inválidos', () => {
  assert.deepEqual(escalarMacros({ k: 100, p: 10, c: 20, g: 2 }, 100, 150), { k: 150, p: 15, c: 30, g: 3 });
  assert.deepEqual(escalarMacros(null, 0, 50), { k: 0, p: 0, c: 0, g: 0 });
});

test('fechaMovible acepta fechas ISO reales no futuras', () => {
  assert.equal(fechaMovible('2026-03-01', '2026-03-02'), true);
  assert.equal(fechaMovible('2026-03-02', '2026-03-02'), true);
  assert.equal(fechaMovible('2026-03-03', '2026-03-02'), false);
  assert.equal(fechaMovible('2026-02-30', '2026-03-02'), false);
  assert.equal(fechaMovible('', '2026-03-02'), false);
});
