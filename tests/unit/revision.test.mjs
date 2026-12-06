import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLocalApi, esCuota, MSG_CUOTA } from '../../src/lib/local.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const sw = readFileSync(path.join(root, 'sw.js'), 'utf8');
const shell = new Function(`return ${/const SHELL = (\[[\s\S]*?\]);/.exec(sw)[1]}`)();
const rel = (p) => './' + path.relative(root, p).split(path.sep).join('/');
const walk = (d) => readdirSync(d).flatMap((n) => { const p = path.join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });

test('SHELL: todo módulo importado (estático o dinámico) por src/ y todo data/*.json usado está listado', () => {
  const faltan = [];
  const necesita = new Set(['./index.html', './manifest.webmanifest']);
  const re = /(?:from\s+|import\s*\(\s*|import\s+)['"](\.{1,2}\/[^'"]+)['"]/g;
  const reUrl = /new URL\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*,\s*import\.meta\.url/g;
  for (const f of walk(path.join(root, 'src')).filter((x) => x.endsWith('.js'))) {
    const src = readFileSync(f, 'utf8');
    for (const re_ of [re, reUrl]) {
      for (const m of src.matchAll(re_)) {
        const dest = path.resolve(path.dirname(f), m[1]);
        assert.ok(existsSync(dest), `${rel(f)} importa ${m[1]} que no existe`);
        necesita.add(rel(dest));
      }
    }
  }
  // index.html: hojas de estilo, scripts, manifest e íconos locales
  const html = readFileSync(path.join(root, 'index.html'), 'utf8');
  for (const m of html.matchAll(/(?:href|src)="(?!https?:|#|data:)([^"]+)"/g)) necesita.add('./' + m[1].replace(/^\.\//, ''));
  const man = JSON.parse(readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
  for (const i of man.icons) necesita.add('./' + i.src.replace(/^\.\//, ''));
  // el shell no debe depender de código de pruebas
  for (const n of necesita) if (n.startsWith('./tests/')) necesita.delete(n);
  for (const n of necesita) if (!shell.includes(n)) faltan.push(n);
  assert.deepEqual(faltan, [], `faltan en SHELL de sw.js: ${faltan.join(', ')}`);
  for (const s of shell) assert.ok(!s.startsWith('./tests/'), `${s}: el shell no incluye pruebas`);
});

test('cuota de localStorage llena: error claro, nada a medias y los datos previos quedan', async () => {
  const m = new Map();
  let lleno = false;
  const storage = {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { if (lleno) { const e = new Error('full'); e.name = 'QuotaExceededError'; throw e; } m.set(k, String(v)); },
  };
  const api = createLocalApi({ storage, loadSeed: async () => [] });
  await api.diary.add({ fecha: '2026-12-05', comida: 'cena', nombre: 'Arroz' });
  lleno = true;
  await assert.rejects(api.diary.add({ fecha: '2026-12-05', comida: 'cena', nombre: 'Pollo' }), (e) => e.code === 'quota' && e.message === MSG_CUOTA && /respaldo/i.test(e.message));
  assert.equal((await api.diary.list('2026-12-05')).length, 1);
  lleno = false;
  await api.diary.add({ fecha: '2026-12-05', comida: 'cena', nombre: 'Pollo' });
  assert.equal((await api.diary.list('2026-12-05')).length, 2);
  assert.ok(esCuota({ code: 22 }) && esCuota({ name: 'NS_ERROR_DOM_QUOTA_REACHED' }) && !esCuota(new Error('x')) && !esCuota(null));
});

test('otros fallos de almacenamiento (modo privado) siguen funcionando en memoria', async () => {
  const storage = { getItem: () => null, setItem: () => { const e = new Error('no'); e.name = 'SecurityError'; throw e; } };
  const api = createLocalApi({ storage, loadSeed: async () => [] });
  await api.water.set('2026-12-05', 3);
  assert.equal(await api.water.get('2026-12-05'), 3);
});

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };

test('importJson: diario con tipos corruptos se sanea y fechas inválidas se rechazan', async () => {
  const api = createLocalApi({ storage: mem(), loadSeed: async () => [] });
  const fila = (o) => ({ id: 'l1', created_at: '2026-12-05T00:00:00Z', fecha: '2026-12-05', ...o });
  const imp = (diary) => api.backup.importJson({ app: 'forja', v: 1, data: { diary } });
  await imp([fila({ nombre: { a: 1 }, gramos: 'abc', comida: 'x', macros: 'k', metodo: 5 }), fila({ id: 'l2', macros: { k: '9', p: 1, c: null, g: Infinity } })]);
  const [a, b] = await api.diary.list('2026-12-05');
  assert.equal(typeof a.nombre, 'string'); assert.equal(a.gramos, 0); assert.equal(a.comida, 'snack');
  assert.deepEqual(a.macros, { k: 0, p: 0, c: 0, g: 0 }); assert.ok(!('metodo' in a));
  assert.deepEqual(b.macros, { k: 0, p: 1, c: 0, g: 0 });
  await assert.rejects(imp([fila({ fecha: 'ayer' })]), /no es un respaldo/);
  await assert.rejects(imp([fila({ fecha: '2026-02-31' })]), /no es un respaldo/);
  await assert.rejects(imp('x'), /no es un respaldo/);
  await assert.rejects(api.backup.importJson(null), /no es un respaldo/);
  await assert.rejects(api.backup.importJson({ app: 'forja', v: 1, data: { diary: [], water: { a: 'x' } } }), /no es un respaldo/);
  assert.equal((await api.diary.list('2026-12-05')).length, 2); // el fallo no tocó los datos
});

test('localStorage corrupto: la app arranca vacía en vez de romperse', async () => {
  const s = mem(); s.setItem('forja:local:v1', '{no es json');
  const api = createLocalApi({ storage: s, loadSeed: async () => [] });
  assert.equal(await api.profile.get(), null);
  assert.deepEqual(await api.diary.list('2026-12-05'), []);
});
