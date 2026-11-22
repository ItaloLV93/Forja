import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const run = (fixture) => spawnSync('node', ['scripts/validate_catalog.mjs', `tests/fixtures/${fixture}`], { cwd: root, encoding: 'utf8' });

test('ok catalog exits 0 and emits transactional SQL', () => {
  const r = run('catalog-ok.json');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^begin;/);
  assert.match(r.stdout, /commit;\s*$/);
  assert.equal((r.stdout.match(/insert into public\.foods/g) || []).length, 3);
  assert.match(r.stdout, /on conflict \(id\) do update set/);
  assert.match(r.stdout, /'global'/);
  assert.match(r.stderr, /3/);
});

test('kcal 40% off is an error naming the item', () => {
  const r = run('catalog-bad-kcal.json');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Fruta Mentirosa/);
});

test('kcal 20% off warns, exits 0 and forces verificado false', () => {
  const r = run('catalog-warn-kcal.json');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /Fruta Dudosa/);
  const stmt = r.stdout.split(';\n').find((s) => s.includes('Fruta Dudosa'));
  assert.ok(stmt.trimEnd().endsWith('false)') || /false\)\s*$/.test(stmt.split('on conflict')[0]));
});

test('deterministic ids are stable across runs and valid v5 uuids', () => {
  const a = run('catalog-ok.json').stdout;
  const b = run('catalog-ok.json').stdout;
  assert.equal(a, b);
  const ids = [...a.matchAll(/values \('([0-9a-f-]{36})'/g)].map((m) => m[1]);
  assert.equal(ids.length, 3);
  for (const id of ids) assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(new Set(ids).size, 3);
});

test('single quotes are escaped', () => {
  const r = run('catalog-quote.json');
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes("'Pan d''ajo'"));
  assert.ok(r.stdout.includes('"it\'\'s"'));
  assert.ok(r.stdout.includes('"a\\"b"'));
});

test('unknown categoria is an error', () => {
  const r = run('catalog-bad-cat.json');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Cosa/);
  assert.match(r.stderr, /inexistente/);
});

test('kcal uses available carbs when fibre is known (Limon passes)', () => {
  const r = run('catalog-limon.json');
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stderr, /WARN/);
});

test('duplicate nombre (accent/case-insensitive) is an error', () => {
  const r = run('catalog-dup.json');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /duplicado/);
});

test('bebida kcal >30% off only warns', () => {
  const r = run('catalog-bebida.json');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /Vino tinto/);
  assert.match(r.stderr, /WARN/);
});

test('invalid variant origen is an error', () => {
  const r = run('catalog-bad-origen.json');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /origen/);
});

test('variant kcal 40% off is an error', () => {
  const r = run('catalog-bad-variant-kcal.json');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Pollo/);
});

test('negative macro is an error', () => {
  const r = run('catalog-negative.json');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /negativ/);
});

test('low-kcal item within 8 kcal absolute passes without warnings', () => {
  const r = run('catalog-lowkcal-ok.json');
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stderr, /WARN/);
});

test('k 50 with expected 80 is still an error', () => {
  const r = run('catalog-lowkcal-bad.json');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Falso/);
});

test('fibre counted at 2 kcal/g: Frambuesa and Maracuya pass without warnings', () => {
  const r = run('catalog-fibre.json');
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stderr, /WARN/);
});

test('listo se emite (default false) y porción sin estado en categoría con cocción solo avisa', () => {
  const r = run('catalog-listo.json');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /insert into public\.foods \([^)]*\blisto\b[^)]*\)/);
  assert.match(r.stdout, /listo = excluded\.listo/);
  const atun = r.stdout.split(';\n').find((s) => s.includes('Atún Prueba'));
  const arroz = r.stdout.split(';\n').find((s) => s.includes('Arroz Prueba'));
  assert.match(atun, /"estado":"crudo"\}\]'::jsonb, true, /);
  assert.match(arroz, /\]'::jsonb, false, /);
  assert.match(r.stderr, /Arroz Prueba: porción "1 taza cocido" sin estado/);
  assert.ok(!/Atún Prueba: porción/.test(r.stderr));
  // el aviso de estado no marca el alimento como sin verificar
  assert.match(arroz, /, true\)\s*on conflict/);
});

test('estado de porción inválido es error', () => {
  const r = run('catalog-bad-estado.json');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Arroz Raro: porción "1 taza": estado inválido "tibio"/);
});
