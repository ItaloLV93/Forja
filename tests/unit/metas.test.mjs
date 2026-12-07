import { test } from 'node:test';
import assert from 'node:assert/strict';
import { targets } from '../../src/lib/nutrition.js';
import { validarMetas, perfilMetasValido, metasCalculadas, metasRecarga, targetsParaFecha, resumenSemanal, esDiaRecarga } from '../../src/lib/metas.js';
import { promedioSemana, alertas } from '../../src/lib/coach.js';
import { createLocalApi } from '../../src/lib/local.js';

const base = { sexo: 'h', kg: 112, cm: 178, edad: 33 };
const perfil = (extra = {}) => ({ sexo: 'h', edad: 33, estatura_cm: 178, peso_ini: 112, peso_meta: 95, dias: 3, objetivo: 'bajar', ...extra });
// 2026-12-06 es domingo, 2026-12-07 lunes
const DOM = '2026-12-06';
const LUN = '2026-12-07';

test('targets proteína primero: reposo, mantenimiento, déficit, P y G (redondeo a 5 g)', () => {
  const t = targets({ ...base, dias: 3, pesoObjetivo: 90, factor: 1.375, deficitPct: 15 });
  assert.equal(Math.round(t.bmr), 2073);
  assert.equal(t.mantenimiento, 2850);
  assert.equal(t.k, 2420);
  assert.equal(t.p, 155); // 1,7 x 90 = 153 -> 155
  assert.equal(t.g, 80); // 0,9 x 90 = 81 -> 80
  assert.equal(t.c, Math.floor((2420 - 4 * 155 - 9 * 80) / 4));
  assert.equal(t.c, 270);
  assert.equal(t.aviso, null);
});

test('targets sin peso objetivo usa el peso actual; sin campos nuevos queda el cálculo anterior', () => {
  const t = targets({ ...base, factor: 1.375 });
  assert.equal(t.p, 190); // 1,7 x 112 = 190,4
  const viejo = targets({ ...base, dias: 3, objetivo: 'bajar', pesoMeta: 95, ajustePct: 20 });
  assert.equal(viejo.mantenimiento, undefined);
  assert.equal(viejo.p, 190);
});

test('overrides manuales de proteína, grasa y kcal', () => {
  const t = targets({ ...base, pesoObjetivo: 90, factor: 1.375, proteinaGramos: 170, grasaGramos: 60, kcalManual: 2300 });
  assert.equal(t.k, 2300);
  assert.equal(t.p, 170);
  assert.equal(t.g, 60);
  assert.equal(t.c, Math.floor((2300 - 680 - 540) / 4));
});

test('mantenimiento medido reemplaza la estimación', () => {
  const t = targets({ ...base, pesoObjetivo: 90, factor: 1.375, mantenimiento: 3000 });
  assert.equal(t.mantenimiento, 3000);
  assert.equal(t.k, 2550);
});

test('carbohidratos mínimos: avisa y baja la grasa hasta 0,6 g/kg', () => {
  const t = targets({ ...base, pesoObjetivo: 90, factor: 1.2, deficitPct: 30, proteinaGramos: 220, grasaGramos: 120 });
  assert.ok(t.aviso && t.aviso.includes('50'));
  assert.ok(t.g < 120 && t.g >= Math.round(0.6 * 90));
  assert.ok(t.c >= 50);
  const imposible = targets({ ...base, pesoObjetivo: 90, kcalManual: 1200, proteinaGramos: 300 });
  assert.equal(imposible.c, 50);
  assert.equal(imposible.g, 54);
  assert.ok(imposible.aviso.includes('Aun así'));
});

test('validarMetas: rangos, enteros, vacíos y recarga', () => {
  const ok = validarMetas({ pesoObjetivo: '90,5', deficitPct: '15', factorActividad: '1,375', proteinaGramos: '155', grasaGramos: '', kcalManual: '', recarga: { activa: true, dias: [0], sobreMantenimientoPct: '15', proteinaGramos: '', grasaGramos: '' } });
  assert.ok(ok.valores);
  assert.equal(ok.valores.pesoObjetivo, 90.5);
  assert.equal(ok.valores.grasaGramos, null);
  assert.deepEqual(ok.valores.recarga.dias, [0]);
  const malos = [
    ['deficitPct', '31'], ['deficitPct', '-1'], ['factorActividad', '1,1'], ['factorActividad', '2'], ['proteinaGramos', '59'], ['proteinaGramos', '401'],
    ['grasaGramos', '29'], ['grasaGramos', '251'], ['kcalManual', '1199'], ['kcalManual', '6001'], ['pesoObjetivo', '20'], ['proteinaGramos', 'abc'], ['kcalManual', '2000,5'],
  ];
  for (const [k, v] of malos) assert.ok(validarMetas({ [k]: v }).errores[k], `${k}=${v}`);
  for (const [k, v] of [['deficitPct', '0'], ['deficitPct', '30'], ['factorActividad', '1,2'], ['factorActividad', '1,9'], ['proteinaGramos', '60'], ['proteinaGramos', '400'], ['grasaGramos', '30'], ['grasaGramos', '250'], ['kcalManual', '1200'], ['kcalManual', '6000']]) assert.ok(validarMetas({ [k]: v }).valores, `${k}=${v}`);
  assert.ok(validarMetas({ recarga: { activa: true, dias: [] } }).errores.recargaDias);
  assert.ok(validarMetas({ recarga: { activa: true, dias: [7] } }).errores.recarga);
  assert.ok(validarMetas({ recarga: { activa: false, dias: [1], sobreMantenimientoPct: '90' } }).errores.recargaPct);
  assert.ok(validarMetas({ recarga: { activa: false, dias: [1], proteinaGramos: '10' } }).errores.recarga_proteinaGramos);
  assert.ok(perfilMetasValido(perfil()));
  assert.ok(!perfilMetasValido(perfil({ kcalManual: 10 })));
});

test('metasCalculadas: perfil sin campos nuevos conserva el método anterior; con campos, el nuevo', () => {
  const v = metasCalculadas(perfil());
  assert.equal(v.mantenimiento, undefined);
  const n = metasCalculadas(perfil({ pesoObjetivo: 90, factorActividad: 1.375, deficitPct: 15 }));
  assert.equal(n.k, 2420);
  assert.equal(n.p, 155);
});

test('targetsParaFecha: día normal usa metas guardadas, día de recarga calcula la recarga', () => {
  const p = perfil({ pesoObjetivo: 90, factorActividad: 1.375, deficitPct: 15, metas: { k: 2420, p: 155, c: 270, g: 80 }, recarga: { activa: true, dias: [0], sobreMantenimientoPct: 15, proteinaGramos: null, grasaGramos: null } });
  assert.equal(esDiaRecarga(p, DOM), true);
  assert.equal(esDiaRecarga(p, LUN), false);
  const normal = targetsParaFecha(p, LUN);
  assert.deepEqual([normal.k, normal.p, normal.c, normal.g, normal.recarga], [2420, 155, 270, 80, false]);
  const r = targetsParaFecha(p, DOM);
  assert.equal(r.recarga, true);
  assert.equal(r.k, 3280); // 2850 x 1,15 = 3277,5 -> 3280
  assert.equal(r.p, 125); // 0,8 x 155 = 124 -> 125
  assert.equal(r.g, 65); // 0,8 x 80 = 64 -> 65
  assert.equal(r.c, Math.floor((3280 - 500 - 585) / 4));
  const r2 = metasRecarga({ ...p, recarga: { ...p.recarga, proteinaGramos: 140, grasaGramos: 70 } });
  assert.deepEqual([r2.p, r2.g], [140, 70]);
  assert.equal(metasRecarga({ ...p, recarga: { activa: false, dias: [0] } }), null);
  assert.deepEqual(targetsParaFecha(perfil({ metas: { k: 2000, p: 150, c: 200, g: 60 } }), DOM), { k: 2000, p: 150, c: 200, g: 60, recarga: false });
  assert.equal(targetsParaFecha(null, DOM).k, 0);
});

test('resumenSemanal: promedio de metas diarias, déficit y kg por semana', () => {
  const p = perfil({ pesoObjetivo: 90, factorActividad: 1.375, deficitPct: 15, recarga: { activa: true, dias: [0], sobreMantenimientoPct: 15 } });
  const n = metasCalculadas(p);
  const r = metasRecarga(p, n);
  const s = resumenSemanal(p, n, r);
  assert.equal(s.promedio, Math.round((2420 * 6 + r.k) / 7));
  assert.equal(s.deficitDiario, 2850 - s.promedio);
  assert.equal(s.kgPorSemana, Math.round(((s.deficitDiario * 7) / 7700) * 100) / 100);
  assert.equal(resumenSemanal(p, n, null).promedio, 2420);
});

test('promedioSemana y alertas aceptan metas por fecha', () => {
  const metas = (f) => ({ k: f === DOM ? 3000 : 2000 });
  const kc = { [DOM]: 3000 };
  const diario = [{ id: 'a', fecha: DOM, macros: { k: 3000 } }, { id: 'b', fecha: LUN, macros: { k: 2000 } }];
  const prom = promedioSemana(diario, metas, '2026-12-08');
  assert.equal(prom.meta, Math.round((3000 + 2000 * 6) / 7));
  const d = prom.dias.find((x) => x.fecha === DOM);
  assert.equal(d.meta, 3000);
  assert.equal(d.estado, 'meta');
  assert.ok(kc);
  assert.equal(promedioSemana(diario, { k: 2000 }, '2026-12-08').meta, 2000);
  const a = alertas({ perfil: perfil(), pesos: [], diario: [], metas, hoy: DOM });
  assert.ok(Array.isArray(a));
});

test('perfil: se valida al guardar y viaja en el respaldo', async () => {
  const kv = new Map();
  const mk = () => createLocalApi({ storage: { getItem: (k) => (kv.has(k) ? kv.get(k) : null), setItem: (k, v) => kv.set(k, String(v)) }, loadSeed: async () => [] });
  const api = mk();
  await api.profile.save(perfil());
  await assert.rejects(api.profile.save({ kcalManual: 100 }), /metas/);
  const rec = { activa: true, dias: [0, 6], sobreMantenimientoPct: 15, proteinaGramos: null, grasaGramos: null };
  await api.profile.save({ pesoObjetivo: 90, deficitPct: 15, factorActividad: 1.375, proteinaGramos: 155, grasaGramos: 80, kcalManual: null, recarga: rec });
  const resp = await api.backup.exportJson();
  assert.equal(resp.data.profile.pesoObjetivo, 90);
  assert.deepEqual(resp.data.profile.recarga.dias, [0, 6]);
  const otro = createLocalApi({ storage: { getItem: () => null, setItem() {} }, loadSeed: async () => [] });
  await otro.backup.importJson(resp);
  const malo = JSON.parse(JSON.stringify(resp));
  malo.data.profile.proteinaGramos = 5;
  await assert.rejects(otro.backup.importJson(malo), /respaldo/);
  // respaldo antiguo sin campos nuevos sigue entrando
  const viejo = JSON.parse(JSON.stringify(resp));
  for (const k of ['pesoObjetivo', 'deficitPct', 'factorActividad', 'proteinaGramos', 'grasaGramos', 'kcalManual', 'recarga']) delete viejo.data.profile[k];
  await otro.backup.importJson(viejo);
});
