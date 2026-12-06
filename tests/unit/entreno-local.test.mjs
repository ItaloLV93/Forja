import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLocalApi, MAX_EJ_RUTINA, MAX_SERIES_SESION } from '../../src/lib/local.js';

const memStorage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
let t = 1760000000000;
const nueva = (storage = memStorage()) => createLocalApi({ storage, loadSeed: async () => [], now: () => new Date(t++) });
const rut = (extra = {}) => ({ nombre: 'Mi rutina', ejercicios: [{ ejercicio_id: 'b-press-banca-plano', series: 3, repMin: 8, repMax: 12, descansoSeg: 90 }], ...extra });
const serie = (extra = {}) => ({ ejercicio_id: 'b-press-banca-plano', kg: 60, reps: 10, hecha_ts: 1000, ...extra });

test('ejercicios propios: crear, ids únicos, editar y validar', async () => {
  const api = nueva();
  assert.deepEqual(await api.training.ejercicios(), []);
  const a = await api.training.guardarEjercicio({ nombre: '  Remo Pendlay ', grupo: 'espalda', equipo: 'barra' });
  const b = await api.training.guardarEjercicio({ nombre: 'Remo Pendlay', grupo: 'espalda', equipo: 'barra' });
  assert.equal(a.id, 'x-remo-pendlay'); assert.equal(b.id, 'x-remo-pendlay-2'); assert.equal(a.nombre, 'Remo Pendlay');
  const c = await api.training.guardarEjercicio({ id: a.id, nombre: 'Remo 2', grupo: 'espalda', equipo: 'polea' });
  assert.equal(c.id, a.id);
  assert.equal((await api.training.ejercicios()).length, 2);
  for (const mal of [null, { nombre: '', grupo: 'pecho', equipo: 'barra' }, { nombre: 'x'.repeat(61), grupo: 'pecho', equipo: 'barra' }, { nombre: 'A', grupo: 'cuello', equipo: 'barra' }, { nombre: 'A', grupo: 'pecho', equipo: 'laser' }]) {
    await assert.rejects(api.training.guardarEjercicio(mal));
  }
});

test('borrar ejercicio propio lo quita de las rutinas y no borra los de la biblioteca', async () => {
  const api = nueva();
  const x = await api.training.guardarEjercicio({ nombre: 'Mío', grupo: 'core', equipo: 'otro' });
  const r = await api.training.guardarRutina(rut({ ejercicios: [...rut().ejercicios, { ejercicio_id: x.id, series: 2, repMin: 10, repMax: 15, descansoSeg: 60 }] }));
  await api.training.borrarEjercicio(x.id);
  assert.deepEqual(await api.training.ejercicios(), []);
  assert.equal((await api.training.rutinas()).find((q) => q.id === r.id).ejercicios.length, 1);
  await assert.rejects(api.training.borrarEjercicio('b-press-banca-plano'), /propios/);
});

test('rutinas: crear, editar, borrar y validar', async () => {
  const api = nueva();
  const r = await api.training.guardarRutina(rut());
  assert.match(r.id, /^r-/);
  const e = await api.training.guardarRutina({ ...r, nombre: 'Otra' });
  assert.equal(e.id, r.id);
  assert.equal((await api.training.rutinas()).length, 1);
  const base = rut().ejercicios[0];
  const malos = [
    rut({ nombre: ' ' }), rut({ nombre: 'x'.repeat(61) }), rut({ ejercicios: 'no' }),
    rut({ ejercicios: Array(MAX_EJ_RUTINA + 1).fill(base) }),
    rut({ ejercicios: [{ ...base, series: 0 }] }), rut({ ejercicios: [{ ...base, series: 2.5 }] }), rut({ ejercicios: [{ ...base, repMin: 12, repMax: 8 }] }),
    rut({ ejercicios: [{ ...base, descansoSeg: 901 }] }), rut({ ejercicios: [{ ...base, ejercicio_id: '' }] }), rut({ ejercicios: [{ ...base, ejercicio_id: '<b>' }] }), null,
  ];
  for (const m of malos) await assert.rejects(api.training.guardarRutina(m));
  await api.training.borrarRutina(r.id);
  assert.deepEqual(await api.training.rutinas(), []);
});

test('sesiones: guardar, rango, editar, borrar y validar', async () => {
  const api = nueva();
  const s1 = await api.training.guardarSesion({ fecha: '2026-03-02', series: [serie()], duracionSeg: 3000, notas: ' bien ' });
  const s2 = await api.training.guardarSesion({ fecha: '2026-03-09', rutina_id: 'r-abc', series: [serie({ rpe: 8.5 })] });
  assert.match(s1.id, /^s-/); assert.equal(s1.notas, 'bien');
  assert.deepEqual((await api.training.sesiones()).map((s) => s.fecha), ['2026-03-02', '2026-03-09']);
  assert.deepEqual((await api.training.sesiones('2026-03-05', '2026-03-31')).map((s) => s.id), [s2.id]);
  const e = await api.training.guardarSesion({ ...s1, notas: '' });
  assert.equal(e.id, s1.id); assert.equal(e.notas, undefined);
  const malas = [
    { fecha: '2026-02-30', series: [] }, { fecha: '2026-03-02', series: 'x' }, { fecha: '2026-03-02', series: Array(MAX_SERIES_SESION + 1).fill(serie()) },
    { fecha: '2026-03-02', series: [serie({ kg: -1 })] }, { fecha: '2026-03-02', series: [serie({ kg: 1001 })] }, { fecha: '2026-03-02', series: [serie({ reps: 0 })] },
    { fecha: '2026-03-02', series: [serie({ reps: 2.5 })] }, { fecha: '2026-03-02', series: [serie({ rpe: 11 })] }, { fecha: '2026-03-02', series: [serie({ hecha_ts: 'ayer' })] },
    { fecha: '2026-03-02', series: [], notas: 'n'.repeat(501) }, { fecha: '2026-03-02', series: [], duracionSeg: -5 }, { fecha: '2026-03-02', series: [], rutina_id: '<x>' },
  ];
  for (const m of malas) await assert.rejects(api.training.guardarSesion(m));
  await api.training.borrarSesion(s1.id);
  assert.equal((await api.training.sesiones()).length, 1);
});

test('ultimaSerie: la de mayor fecha y hora; null sin datos', async () => {
  const api = nueva();
  assert.equal(await api.training.ultimaSerie('b-press-banca-plano'), null);
  await api.training.guardarSesion({ fecha: '2026-03-09', series: [serie({ kg: 70, hecha_ts: 5 }), serie({ kg: 72, hecha_ts: 9 })] });
  await api.training.guardarSesion({ fecha: '2026-03-02', series: [serie({ kg: 99, hecha_ts: 99 })] });
  const u = await api.training.ultimaSerie('b-press-banca-plano');
  assert.equal(u.kg, 72); assert.equal(u.fecha, '2026-03-09');
  assert.equal(await api.training.ultimaSerie('otro'), null);
});

test('respaldo: ida y vuelta con entrenamiento y datos viejos sin entrenamiento', async () => {
  const api = nueva();
  const x = await api.training.guardarEjercicio({ nombre: 'Mío', grupo: 'core', equipo: 'otro' });
  await api.training.guardarRutina(rut());
  await api.training.guardarSesion({ fecha: '2026-03-02', series: [serie({ ejercicio_id: x.id })] });
  const exp = await api.backup.exportJson();
  assert.equal(exp.data.sesiones.length, 1);
  const otra = nueva();
  await otra.backup.importJson(exp);
  assert.deepEqual((await otra.backup.exportJson()).data.sesiones, exp.data.sesiones);
  assert.deepEqual(await otra.training.rutinas(), await api.training.rutinas());
  // respaldo anterior a E6: sin claves de entrenamiento
  const viejo = structuredClone(exp);
  for (const k of ['ejercicios', 'rutinas', 'sesiones']) delete viejo.data[k];
  await otra.backup.importJson(viejo);
  assert.deepEqual(await otra.training.sesiones(), []);
});

test('respaldo: rechaza entrenamiento inválido y límites', async () => {
  const api = nueva();
  const base = (await api.backup.exportJson());
  const con = (k, v) => ({ ...base, data: { ...base.data, [k]: v } });
  const sesionOk = { id: 's-1', fecha: '2026-03-02', series: [serie()] };
  await api.backup.importJson(con('sesiones', [sesionOk]));
  for (const mal of [
    con('sesiones', 'x'), con('sesiones', [{ ...sesionOk, id: 'z-1' }]), con('sesiones', [sesionOk, sesionOk]), con('sesiones', [{ ...sesionOk, fecha: 'hoy' }]),
    con('sesiones', [{ ...sesionOk, series: [serie({ kg: -3 })] }]), con('rutinas', [{ id: 'r-1', nombre: '', ejercicios: [] }]), con('rutinas', [{ id: 'x-1', nombre: 'A', ejercicios: [] }]),
    con('ejercicios', [{ id: 'b-1', nombre: 'A', grupo: 'core', equipo: 'otro' }]), con('ejercicios', [{ id: 'x-1', nombre: 'A', grupo: 'cuello', equipo: 'otro' }]),
    con('ejercicios', Array.from({ length: 501 }, (_, i) => ({ id: `x-${i}`, nombre: 'A', grupo: 'core', equipo: 'otro' }))),
    con('sesiones', [{ ...sesionOk, id: '__proto__' }]),
  ]) await assert.rejects(api.backup.importJson(mal));
  assert.equal((await api.training.sesiones()).length, 1); // un import fallido no pisa los datos
});

test('el almacenamiento sigue en una sola clave y es aditivo', async () => {
  const st = memStorage();
  const api = nueva(st);
  await api.training.guardarRutina(rut());
  const d = JSON.parse(st.getItem('forja:local:v1'));
  assert.equal(d.rutinas.length, 1);
  assert.deepEqual(d.sesiones, []);
  // datos guardados antes de E6 (sin las claves nuevas) se leen sin romperse
  st.setItem('forja:local:v1', JSON.stringify({ profile: null, diary: [], water: {}, seq: 0, foods: [], favs: [] }));
  assert.deepEqual(await nueva(st).training.rutinas(), []);
});

test('API falsa expone la misma superficie de entrenamiento que la local', async () => {
  const { createApi } = await import('../fake/api.js');
  const loc = nueva();
  const fake = createApi();
  assert.deepEqual(Object.keys(fake.training).sort(), Object.keys(loc.training).sort());
  const r = await fake.training.guardarRutina(rut());
  assert.equal((await fake.training.rutinas())[0].id, r.id);
});
