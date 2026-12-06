import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  limpiarPesos, kcalPorDia, tendenciaSerie, tendenciaPeso, mantenimientoMedido, datosMantenimiento, mantenimientoEstimado,
  promedioSemana, grasaCorporalNavy, alertas, NOTA_TRATANTE, KCAL_MIN_DIA,
} from '../../src/lib/coach.js';
import { addDays } from '../../src/lib/dates.js';

const HOY = '2026-12-05';
const dia = (n) => addDays(HOY, -n); // n días atrás
// Serie de pesos: cada `paso` días, de más antiguo a hoy, con kg(i) y ruido determinista.
function serie({ dias = 28, paso = 2, base = 90, porSemana = 0, ruido = () => 0 }) {
  const out = [];
  for (let n = dias; n >= 0; n -= paso) out.push({ fecha: dia(n), kg: Math.round((base + (porSemana * (dias - n)) / 7 + ruido(out.length)) * 100) / 100 });
  return out;
}
const comidas = (dias, kcal) => { const o = {}; for (let n = 0; n < dias; n++) o[dia(n)] = typeof kcal === 'function' ? kcal(n) : kcal; return o; };
const perfilH = { sexo: 'h', edad: 38, estatura_cm: 175, peso_ini: 90, peso_meta: 80, dias: 4, objetivo: 'bajar' };
const ids = (a) => a.map((x) => x.id);

// ---- limpieza de datos ----
test('limpiarPesos: ordena, deja el último por fecha y descarta basura', () => {
  const r = limpiarPesos([
    { fecha: '2026-12-03', kg: 80 }, { fecha: '2026-12-01', kg: 81 }, { fecha: '2026-12-03', kg: 79.5 },
    { fecha: 'x', kg: 80 }, { fecha: '2026-12-02', kg: 'no' }, { fecha: '2026-12-02', kg: -3 }, null, { fecha: '2026-12-04', kg: '80,5' },
  ]);
  assert.deepEqual(r, [{ fecha: '2026-12-01', kg: 81 }, { fecha: '2026-12-03', kg: 79.5 }, { fecha: '2026-12-04', kg: 80.5 }]);
  assert.deepEqual(limpiarPesos(undefined), []);
  assert.deepEqual(limpiarPesos('hola'), []);
});

test('kcalPorDia acepta mapa, filas y entradas del diario y suma por día', () => {
  assert.equal(kcalPorDia({ '2026-12-01': 2000 }).get('2026-12-01'), 2000);
  const m = kcalPorDia([{ fecha: '2026-12-01', macros: { k: 500 } }, { fecha: '2026-12-01', macros: { k: 700.5 } }, { fecha: '2026-12-02', kcal: 900 }, { fecha: '2026-12-03', k: 100 }, { fecha: 'mal', k: 1 }, null]);
  assert.equal(m.get('2026-12-01'), 1200.5);
  assert.equal(m.get('2026-12-02'), 900);
  assert.equal(m.get('2026-12-03'), 100);
  assert.equal(m.size, 3);
  assert.equal(kcalPorDia(null).size, 0);
  assert.equal(kcalPorDia(undefined).size, 0);
});

// ---- tendencia ----
test('tendenciaPeso: sin datos y con un solo peso', () => {
  assert.deepEqual(tendenciaPeso([]), { pesoTendencia: null, kgPorSemana: null, seKgPorSemana: null, n: 0, dias: 0 });
  assert.equal(tendenciaPeso(undefined).pesoTendencia, null);
  const uno = tendenciaPeso([{ fecha: dia(0), kg: 82.3 }], { hoy: HOY });
  assert.equal(uno.pesoTendencia, 82.3);
  assert.equal(uno.kgPorSemana, null);
});

test('tendenciaPeso: con menos de 3 pesos o menos de 7 días no calcula ritmo', () => {
  assert.equal(tendenciaPeso([{ fecha: dia(10), kg: 82 }, { fecha: dia(0), kg: 81 }], { hoy: HOY }).kgPorSemana, null);
  assert.equal(tendenciaPeso([{ fecha: dia(4), kg: 82 }, { fecha: dia(2), kg: 81.8 }, { fecha: dia(0), kg: 81.6 }], { hoy: HOY }).kgPorSemana, null);
});

test('tendenciaPeso: pendiente exacta en una serie lineal, con fechas desordenadas', () => {
  const s = serie({ dias: 21, paso: 3, base: 90, porSemana: -0.5 });
  const mezclada = [...s].reverse();
  const a = tendenciaPeso(s, { hoy: HOY });
  const b = tendenciaPeso(mezclada, { hoy: HOY });
  assert.equal(a.kgPorSemana, -0.5);
  assert.deepEqual(a, b);
  assert.ok(a.pesoTendencia > 88.5 && a.pesoTendencia < 90, String(a.pesoTendencia));
});

test('tendenciaPeso: solo usa las últimas 3 semanas para el ritmo', () => {
  const viejo = serie({ dias: 60, paso: 3, base: 100, porSemana: -1 }).filter((p) => p.fecha < dia(21));
  const reciente = serie({ dias: 20, paso: 2, base: 80, porSemana: 0 });
  const r = tendenciaPeso([...viejo, ...reciente], { hoy: HOY });
  assert.equal(r.kgPorSemana, 0);
});

test('tendenciaPeso ignora pesos posteriores a hoy', () => {
  const s = [...serie({ dias: 14, paso: 2, base: 80 }), { fecha: addDays(HOY, 3), kg: 120 }];
  assert.equal(tendenciaPeso(s, { hoy: HOY }).pesoTendencia, 80);
});

test('tendenciaSerie: la tendencia suaviza un salto de un día', () => {
  const t = tendenciaSerie([{ fecha: dia(3), kg: 80 }, { fecha: dia(2), kg: 80 }, { fecha: dia(1), kg: 82 }, { fecha: dia(0), kg: 80 }]);
  assert.equal(t.length, 4);
  assert.equal(t[0].tendencia, 80);
  assert.ok(t[2].tendencia < 80.5, 'no sigue el pico por completo');
  assert.deepEqual(tendenciaSerie([]), []);
});

// ---- mantenimiento medido ----
test('mantenimientoMedido: sin datos o con pocos datos devuelve null', () => {
  assert.equal(mantenimientoMedido({ pesos: [], diario: {}, hoy: HOY }), null);
  assert.equal(mantenimientoMedido({ pesos: undefined, diario: undefined }), null);
  const s = serie({ dias: 28, paso: 4 });
  assert.equal(mantenimientoMedido({ pesos: s.slice(0, 2), diario: comidas(30, 2200), hoy: HOY }), null, 'menos de 3 pesos');
  assert.equal(mantenimientoMedido({ pesos: s, diario: comidas(10, 2200), hoy: HOY }), null, 'menos de 14 días con registro');
  const d = datosMantenimiento({ pesos: s, diario: comidas(10, 2200), hoy: HOY });
  assert.equal(d.diasRegistro, 10);
  assert.equal(d.pesos, s.length);
});

test('mantenimientoMedido: peso estable = lo que comes', () => {
  const r = mantenimientoMedido({ pesos: serie({ dias: 28, paso: 2, base: 85 }), diario: comidas(30, 2200), hoy: HOY });
  assert.equal(r.kcal, 2200);
  assert.equal(r.dias, 29);
});

test('mantenimientoMedido: bajando 0,5 kg/semana comiendo 2000 -> mantenimiento ~2550', () => {
  const r = mantenimientoMedido({ pesos: serie({ dias: 28, paso: 2, base: 90, porSemana: -0.5 }), diario: comidas(30, 2000), hoy: HOY });
  assert.equal(r.kcal, 2550);
});

test('mantenimientoMedido: subiendo de peso el mantenimiento queda bajo lo que comes', () => {
  const r = mantenimientoMedido({ pesos: serie({ dias: 28, paso: 2, base: 70, porSemana: 0.2 }), diario: comidas(30, 2600), hoy: HOY });
  assert.ok(Math.abs(r.kcal - 2380) <= 10, String(r.kcal));
});

test('mantenimientoMedido: acepta entradas del diario y fechas desordenadas', () => {
  const entradas = Object.entries(comidas(30, 2000)).flatMap(([fecha, k]) => [{ fecha, macros: { k: k / 2 } }, { fecha, macros: { k: k / 2 } }]);
  const pesos = serie({ dias: 28, paso: 2, base: 90, porSemana: -0.5 }).reverse();
  assert.equal(mantenimientoMedido({ pesos, diario: entradas.reverse(), hoy: HOY }).kcal, 2550);
});

test('mantenimientoMedido: días incompletos (poca comida) no cuentan como registro', () => {
  const diario = comidas(30, (n) => (n % 2 ? 2200 : KCAL_MIN_DIA - 1));
  const d = datosMantenimiento({ pesos: serie({ dias: 28, paso: 2 }), diario, hoy: HOY });
  assert.ok(d.diasRegistro <= 15);
  const r = mantenimientoMedido({ pesos: serie({ dias: 28, paso: 2 }), diario, hoy: HOY });
  assert.equal(r.kcal, 2200, 'el promedio solo usa los días registrados');
  assert.equal(r.dias, d.diasRegistro);
});

test('mantenimientoMedido: la confianza sube con más datos', () => {
  const baja = mantenimientoMedido({ pesos: serie({ dias: 16, paso: 4 }), diario: comidas(17, 2200), hoy: HOY });
  assert.equal(baja.confianza, 'baja');
  const media = mantenimientoMedido({ pesos: serie({ dias: 21, paso: 4 }), diario: comidas(22, 2200), hoy: HOY });
  assert.equal(media.confianza, 'media');
  const alta = mantenimientoMedido({ pesos: serie({ dias: 33, paso: 3 }), diario: comidas(34, 2200), hoy: HOY });
  assert.equal(alta.confianza, 'alta');
  const huecos = mantenimientoMedido({ pesos: serie({ dias: 33, paso: 3 }), diario: comidas(34, (n) => (n % 3 === 0 ? 0 : 2200)), hoy: HOY });
  assert.notEqual(huecos && huecos.confianza, 'alta');
});

test('mantenimientoMedido: un pesaje atípico no mueve el resultado como lo haría con los extremos', () => {
  const base = serie({ dias: 28, paso: 2, base: 85 });
  const conPico = base.map((p, i) => (i === base.length - 1 ? { ...p, kg: p.kg + 1.5 } : p));
  const a = mantenimientoMedido({ pesos: base, diario: comidas(30, 2200), hoy: HOY }).kcal;
  const b = mantenimientoMedido({ pesos: conPico, diario: comidas(30, 2200), hoy: HOY }).kcal;
  const extremos = 2200 - ((1.5 * 7700) / 28);
  assert.ok(Math.abs(a - b) < Math.abs(a - extremos), `${a} ${b}`);
});

test('mantenimientoMedido: resultados absurdos devuelven null', () => {
  assert.equal(mantenimientoMedido({ pesos: serie({ dias: 28, paso: 2, base: 90 }), diario: comidas(30, 800), hoy: HOY }), null);
});

test('mantenimientoEstimado usa el perfil y requiere sus datos', () => {
  const k = mantenimientoEstimado(perfilH, 90);
  assert.ok(k > 2400 && k < 3000, String(k));
  assert.equal(mantenimientoEstimado({}, 90), null);
  assert.equal(mantenimientoEstimado(null, 90), null);
});

// ---- promedio semanal ----
test('promedioSemana: 7 días, estados frente a la meta y promedio', () => {
  const d = { [dia(0)]: 2400, [dia(1)]: 1500, [dia(2)]: 3000, [dia(3)]: 2300, [dia(5)]: 100 };
  const r = promedioSemana(d, { k: 2400 }, HOY, { mantenimiento: 2600 });
  assert.equal(r.dias.length, 7);
  assert.equal(r.dias[6].fecha, HOY);
  assert.equal(r.dias[6].hoy, true);
  assert.deepEqual(r.dias.map((x) => x.estado), ['sin', 'sin', 'sin', 'meta', 'sobre', 'bajo', 'meta']);
  assert.equal(r.dias[1].registrado, false, '100 kcal es un día incompleto');
  assert.equal(r.diasRegistrados, 4);
  assert.equal(r.promedio, 2300);
  assert.equal(r.vsMeta, -100);
  assert.equal(r.vsMantenimiento, -300);
});

test('promedioSemana: sin datos, sin meta y sin mantenimiento', () => {
  const r = promedioSemana({}, { k: 2000 }, HOY);
  assert.equal(r.promedio, null);
  assert.equal(r.vsMeta, null);
  assert.equal(r.vsMantenimiento, null);
  assert.ok(r.dias.every((x) => x.estado === 'sin'));
  const s = promedioSemana({ [dia(0)]: 1800 }, null, HOY);
  assert.equal(s.meta, null);
  assert.equal(s.vsMeta, null);
  assert.equal(s.promedio, 1800);
  assert.equal(promedioSemana(undefined, undefined, HOY).promedio, null);
});

// ---- grasa corporal Navy ----
test('grasaCorporalNavy: hombre y mujer con valores de referencia', () => {
  const h = grasaCorporalNavy({ sexo: 'h', alturaCm: 175, cinturaCm: 90, cuelloCm: 38 });
  assert.equal(h.error, null);
  assert.ok(h.pct > 18 && h.pct < 22, String(h.pct));
  const m = grasaCorporalNavy({ sexo: 'm', alturaCm: 165, cinturaCm: 75, cuelloCm: 32, caderaCm: 98 });
  assert.equal(m.error, null);
  assert.ok(m.pct > 24 && m.pct < 32, String(m.pct));
});

test('grasaCorporalNavy: validaciones', () => {
  const v = (o) => grasaCorporalNavy({ sexo: 'h', alturaCm: 175, cinturaCm: 90, cuelloCm: 38, ...o });
  assert.match(grasaCorporalNavy().error, /sexo/);
  assert.match(v({ sexo: 'x' }).error, /sexo/);
  assert.match(v({ alturaCm: 80 }).error, /estatura/);
  assert.match(v({ alturaCm: '175' }).error, /estatura/);
  assert.match(v({ cinturaCm: undefined }).error, /cintura/);
  assert.match(v({ cuelloCm: 10 }).error, /cuello/);
  assert.match(v({ cinturaCm: 38 }).error, /mayor que el cuello/);
  assert.match(v({ sexo: 'm' }).error, /cadera/);
  assert.match(v({ sexo: 'm', caderaCm: 5 }).error, /cadera/);
  assert.match(v({ cinturaCm: 40, cuelloCm: 39 }).error, /fuera de rango/);
  assert.equal(v({}).pct > 0, true);
  assert.equal(v({ cinturaCm: NaN }).pct, null);
});

// ---- alertas ----
const base = (extra = {}) => ({ perfil: perfilH, pesos: [], diario: {}, metas: { k: 2300 }, hoy: HOY, ...extra });

test('alertas: sin datos no inventa nada', () => {
  assert.deepEqual(alertas({ hoy: HOY }), []);
  assert.deepEqual(alertas(), []);
  assert.deepEqual(alertas(base()), []);
  assert.deepEqual(alertas(base({ pesos: [{ fecha: dia(0), kg: 90 }] })), []);
});

test('alertas: meta por debajo de BMR*1.1 -> atención y nota fija neutra', () => {
  const r = alertas(base({ metas: { k: 1850 } }));
  assert.deepEqual(ids(r), ['deficit-meta', 'nota-tratante']);
  assert.equal(r[0].nivel, 'atencion');
  assert.equal(r[1].nivel, 'info');
  assert.equal(r[1].texto, NOTA_TRATANTE);
  assert.equal(NOTA_TRATANTE, 'Si hace días te sientes mal o con mucha hambre, conviene conversarlo con tu médico o tratante.');
  assert.ok(!ids(alertas(base({ metas: { k: 2300 } }))).includes('deficit-meta'));
  assert.ok(!ids(alertas(base({ perfil: { objetivo: 'bajar' }, metas: { k: 900 } }))).includes('deficit-meta'), 'sin datos del perfil no se evalúa');
});

test('alertas: pérdida de más de 1 % del peso por semana', () => {
  const rapido = serie({ dias: 21, paso: 2, base: 90, porSemana: -1.2 });
  const r = alertas(base({ pesos: rapido }));
  assert.ok(ids(r).includes('perdida-rapida'));
  assert.ok(ids(r).includes('nota-tratante'));
  assert.equal(r.find((a) => a.id === 'perdida-rapida').nivel, 'atencion');
  const normal = serie({ dias: 21, paso: 2, base: 90, porSemana: -0.5 });
  assert.ok(!ids(alertas(base({ pesos: normal }))).includes('perdida-rapida'));
});

test('alertas: una bajada de un solo día no cuenta como pérdida rápida', () => {
  const s = serie({ dias: 21, paso: 2, base: 90 });
  s[s.length - 1].kg -= 1.5;
  assert.ok(!ids(alertas(base({ pesos: s }))).includes('perdida-rapida'));
});

test('alertas: pérdida rápida necesita al menos 5 pesos', () => {
  const pocos = serie({ dias: 14, paso: 7, base: 90, porSemana: -2 });
  assert.ok(pocos.length < 5);
  assert.ok(!ids(alertas(base({ pesos: pocos }))).includes('perdida-rapida'));
});

test('alertas: estancado 3 semanas cumpliendo el déficit', () => {
  const plano = serie({ dias: 21, paso: 2, base: 85, ruido: (i) => (i % 2 ? 0.2 : -0.2) });
  const r = alertas(base({ pesos: plano, diario: comidas(21, 2200) }));
  assert.ok(ids(r).includes('estancado'), JSON.stringify(ids(r)));
  assert.equal(r.find((a) => a.id === 'estancado').nivel, 'info');
});

test('alertas: no hay estancamiento si bajas aunque el peso fluctúe +-1,5 kg por retención de líquidos', () => {
  const ruido = (i) => [1.5, -1.5, 1, -1.5, 1.5, -1, 1.5, -1.5, 1.2, -1.5, 1.5][i % 11];
  const bajando = serie({ dias: 21, paso: 2, base: 90, porSemana: -0.5, ruido });
  const r = alertas(base({ pesos: bajando, diario: comidas(21, 2200) }));
  assert.ok(!ids(r).includes('estancado'), JSON.stringify(ids(r)));
  // también con la fluctuación al revés
  const r2 = alertas(base({ pesos: serie({ dias: 21, paso: 2, base: 90, porSemana: -0.5, ruido: (i) => -ruido(i) }), diario: comidas(21, 2200) }));
  assert.ok(!ids(r2).includes('estancado'));
});

test('alertas: mucho ruido sin tendencia clara tampoco dispara estancamiento', () => {
  const r = alertas(base({ pesos: serie({ dias: 21, paso: 2, base: 85, ruido: (i) => (i % 2 ? 1.5 : -1.5) }), diario: comidas(21, 2200) }));
  assert.ok(!ids(r).includes('estancado'));
});

test('alertas: un pico de +1,5 kg el último día en una bajada sostenida no es estancamiento ni pérdida rápida', () => {
  const s = serie({ dias: 21, paso: 3, base: 90, porSemana: -0.5 });
  s[s.length - 1].kg += 1.5;
  const r = ids(alertas(base({ pesos: s, diario: comidas(21, 2200) })));
  assert.ok(!r.includes('estancado'));
  assert.ok(!r.includes('perdida-rapida'));
});

test('alertas: estancado exige objetivo bajar, registro suficiente y cumplir la meta', () => {
  const plano = serie({ dias: 21, paso: 2, base: 85, ruido: (i) => (i % 2 ? 0.2 : -0.2) });
  assert.ok(!ids(alertas(base({ pesos: plano, diario: comidas(21, 2200), perfil: { ...perfilH, objetivo: 'mantener' } }))).includes('estancado'));
  assert.ok(!ids(alertas(base({ pesos: plano, diario: comidas(5, 2200) }))).includes('estancado'), 'pocos días registrados');
  assert.ok(!ids(alertas(base({ pesos: plano, diario: comidas(21, 3200) }))).includes('estancado'), 'comiendo sobre la meta');
  assert.ok(!ids(alertas(base({ pesos: plano.slice(-2), diario: comidas(21, 2200) }))).includes('estancado'), 'pocos pesos');
});

test('alertas: días sin registrar (3 de los últimos 7, no seguidos)', () => {
  // registrados: ayer, hace 3, hace 5, hace 7 -> sin registro: 2, 4, 6 (no consecutivos)
  const d = { [dia(1)]: 2000, [dia(3)]: 2000, [dia(5)]: 2000, [dia(7)]: 2000 };
  const r = alertas(base({ diario: d }));
  assert.deepEqual(ids(r).filter((x) => /registro|retomar/.test(x)), ['dias-sin-registro']);
});

test('alertas: varios días seguidos sin registro -> mensaje amable, sin culpa', () => {
  const d = comidas(10, 2000);
  for (let n = 1; n <= 4; n++) delete d[dia(n)];
  const r = alertas(base({ diario: d }));
  const a = r.find((x) => x.id === 'retomar');
  assert.ok(a);
  assert.equal(a.nivel, 'info');
  assert.match(a.texto, /4 días/);
  assert.ok(!ids(r).includes('dias-sin-registro'), 'no duplica el aviso');
});

test('alertas: quien aún no registra nada, o recién empieza, no recibe avisos de registro', () => {
  assert.deepEqual(ids(alertas(base({ diario: {} }))), []);
  assert.deepEqual(ids(alertas(base({ diario: { [dia(1)]: 2000 } }))), []);
  assert.deepEqual(ids(alertas(base({ diario: { [dia(0)]: 2000 } }))), []);
});

test('alertas: recalcular metas cada ~3 semanas', () => {
  assert.ok(ids(alertas(base({ perfil: { ...perfilH, metas_fecha: dia(21) } }))).includes('recalcular-metas'));
  assert.ok(!ids(alertas(base({ perfil: { ...perfilH, metas_fecha: dia(20) } }))).includes('recalcular-metas'));
  // sin fecha de metas: solo si el peso cambió >= 2 kg desde el perfil
  const cambio = serie({ dias: 14, paso: 2, base: 87 });
  assert.ok(ids(alertas(base({ pesos: cambio }))).includes('recalcular-metas'));
  assert.ok(!ids(alertas(base({ pesos: serie({ dias: 14, paso: 2, base: 89.5 }) }))).includes('recalcular-metas'));
});

test('alertas: atención va antes que info y todas tienen texto', () => {
  const d = comidas(10, 2000);
  for (let n = 1; n <= 4; n++) delete d[dia(n)];
  const r = alertas(base({ metas: { k: 1800 }, diario: d, perfil: { ...perfilH, metas_fecha: dia(30) } }));
  const niveles = r.map((a) => a.nivel);
  assert.equal(niveles[0], 'atencion');
  assert.deepEqual(niveles, [...niveles].sort((a, b) => (a === b ? 0 : a === 'atencion' ? -1 : 1)));
  for (const a of r) {
    assert.ok(a.id && a.titulo && a.texto.length > 20 && ['info', 'atencion'].includes(a.nivel));
  }
});

test('alertas: tono sin culpa ni lenguaje de castigo', () => {
  const d = comidas(10, 2000);
  for (let n = 1; n <= 4; n++) delete d[dia(n)];
  const todas = [
    ...alertas(base({ metas: { k: 1800 }, diario: d, perfil: { ...perfilH, metas_fecha: dia(30) } })),
    ...alertas(base({ pesos: serie({ dias: 21, paso: 2, base: 90, porSemana: -1.5 }) })),
    ...alertas(base({ pesos: serie({ dias: 21, paso: 2, base: 85, ruido: (i) => (i % 2 ? 0.2 : -0.2) }), diario: comidas(21, 2200) })),
    ...alertas(base({ diario: { [dia(1)]: 2000, [dia(3)]: 2000, [dia(5)]: 2000, [dia(7)]: 2000 } })),
  ];
  assert.ok(todas.length >= 5);
  for (const a of todas.filter((x) => x.id !== 'nota-tratante')) {
    assert.doesNotMatch(`${a.titulo} ${a.texto}`, /fall|\bmal\b|culpa|castigo|error|fracas|deber[ií]as|tienes que|prohib/i, a.id);
  }
});

test('alertas: no diagnostica ni da consejo médico', () => {
  const todas = alertas(base({ metas: { k: 1800 }, pesos: serie({ dias: 21, paso: 2, base: 90, porSemana: -1.5 }) }));
  for (const a of todas) assert.doesNotMatch(`${a.titulo} ${a.texto}`, /diagn|enfermedad|trastorno|anorexia|medicament|dosis/i);
});

test('alertas: pesos y diario desordenados o con basura no rompen nada', () => {
  const pesos = [...serie({ dias: 21, paso: 2, base: 90, porSemana: -0.5 }).reverse(), null, { fecha: 'x', kg: 1 }];
  assert.doesNotThrow(() => alertas(base({ pesos, diario: [null, { fecha: dia(1), macros: { k: 2000 } }] })));
});
