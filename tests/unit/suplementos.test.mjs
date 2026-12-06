import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLocalApi } from '../../src/lib/local.js';
import { racha, diaCompleto, resumen } from '../../src/lib/suplementos.js';
import { checklistHtml, configHtml } from '../../src/ui/suplementos.js';

const memStorage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
const mk = (storage = memStorage()) => createLocalApi({ storage, loadSeed: async () => [] });
const MAL = '"><img src=x onerror=alert(1)>';

test('racha: días completos seguidos; hoy incompleto no la rompe', () => {
  const s = [{ id: 'u-a' }, { id: 'u-b' }];
  const reg = { '2026-12-03': ['u-a', 'u-b'], '2026-12-04': ['u-b', 'u-a'], '2026-12-05': ['u-a'] };
  assert.equal(racha(reg, s, '2026-12-05'), 2);
  reg['2026-12-05'] = ['u-a', 'u-b'];
  assert.equal(racha(reg, s, '2026-12-05'), 3);
  assert.equal(racha({}, s, '2026-12-05'), 0);
  assert.equal(racha(reg, [], '2026-12-05'), 0);
  assert.equal(diaCompleto(reg, s, '2026-12-01'), false);
  assert.deepEqual(resumen(reg, s, '2026-12-03'), { tomados: 2, total: 2 });
});

test('racha cruza cambio de mes y año', () => {
  const s = [{ id: 'u-a' }];
  assert.equal(racha({ '2026-12-31': ['u-a'], '2027-01-01': ['u-a'], '2027-01-02': ['u-a'] }, s, '2027-01-02'), 3);
});

test('api: crear, editar, marcar por fecha, quitar limpia el registro', async () => {
  const api = mk();
  const c = await api.supplements.save({ nombre: ' Creatina ', dosis: '5 g' });
  const p = await api.supplements.save({ nombre: 'Proteína en polvo' });
  assert.equal(c.nombre, 'Creatina'); assert.equal(p.dosis, '');
  await api.supplements.save({ id: c.id, nombre: 'Creatina', dosis: '3 g' });
  assert.equal((await api.supplements.list()).length, 2);
  assert.equal((await api.supplements.list())[0].dosis, '3 g');
  await api.supplements.marcar('2026-12-05', c.id, true);
  await api.supplements.marcar('2026-12-05', c.id, true);
  await api.supplements.marcar('2026-12-04', p.id, true);
  assert.deepEqual(await api.supplements.registro('2026-12-05', '2026-12-05'), { '2026-12-05': [c.id] });
  assert.equal(Object.keys(await api.supplements.registro('2026-12-01', '2026-12-31')).length, 2);
  await api.supplements.marcar('2026-12-05', c.id, false);
  assert.deepEqual(await api.supplements.registro('2026-12-05', '2026-12-05'), {});
  await api.supplements.remove(p.id);
  assert.deepEqual(await api.supplements.registro('2026-12-01', '2026-12-31'), {});
});

test('api: validaciones y límites', async () => {
  const api = mk();
  await assert.rejects(api.supplements.save({ nombre: '  ' }), /nombre/);
  await assert.rejects(api.supplements.save({ nombre: 'x'.repeat(41) }), /40/);
  await assert.rejects(api.supplements.save({ nombre: 'a', dosis: 'x'.repeat(41) }), /dosis/);
  await assert.rejects(api.supplements.marcar('2026-12-05', 'u-no', true), /suplemento/);
  const s = await api.supplements.save({ nombre: 'a' });
  await assert.rejects(api.supplements.marcar('2026-13-45', s.id, true), /fecha/);
  for (let i = 1; i < 20; i++) await api.supplements.save({ nombre: 'n' + i });
  await assert.rejects(api.supplements.save({ nombre: 'otro' }), /hasta 20/);
});

test('respaldo: exporta, importa, descarta ids huérfanos y rechaza datos corruptos', async () => {
  const a = mk();
  const s = await a.supplements.save({ nombre: 'Creatina', dosis: '5 g' });
  await a.supplements.marcar('2026-12-05', s.id, true);
  const dump = await a.backup.exportJson();
  assert.equal(dump.data.suplementos.length, 1);
  const b = mk();
  await b.backup.importJson(dump);
  assert.deepEqual(await b.supplements.list(), dump.data.suplementos);
  assert.deepEqual(await b.supplements.registro('2026-12-01', '2026-12-31'), { '2026-12-05': [s.id] });
  const sucio = structuredClone(dump); sucio.data.supl_reg['2026-12-06'] = ['u-fantasma'];
  await b.backup.importJson(sucio);
  assert.deepEqual(Object.keys(await b.supplements.registro('2026-01-01', '2026-12-31')), ['2026-12-05']);
  for (const mal of [
    (d) => { d.data.suplementos = 'x'; },
    (d) => { d.data.suplementos[0].id = 'z-1'; },
    (d) => { d.data.suplementos[0].nombre = ''; },
    (d) => { d.data.supl_reg = []; },
    (d) => { d.data.supl_reg['no-fecha'] = []; },
    (d) => { d.data.supl_reg['2026-12-05'] = 'u'; },
  ]) {
    const d = structuredClone(dump); mal(d);
    await assert.rejects(b.backup.importJson(d), /no es un respaldo/);
  }
  // respaldo viejo sin suplementos sigue importando
  const viejo = structuredClone(dump); delete viejo.data.suplementos; delete viejo.data.supl_reg;
  await b.backup.importJson(viejo);
  assert.deepEqual(await b.supplements.list(), []);
});

test('UI escapa nombre y dosis; avisa que no suma macros', () => {
  const items = [{ id: 'u-1', nombre: MAL, dosis: MAL }];
  for (const html of [checklistHtml({ items, tomados: [], rachaN: 0 }), configHtml(items)]) {
    assert.ok(!html.includes('<img'), html);
    assert.match(html, /no suma macros/);
  }
  assert.match(checklistHtml({ items, tomados: ['u-1'], rachaN: 3 }), /1 de 1 · Racha: 3 días/);
});
