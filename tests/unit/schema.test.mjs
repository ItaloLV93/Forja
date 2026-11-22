import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync(new URL('../../supabase/migrations/001_init.sql', import.meta.url), 'utf8');
const norm = sql.replace(/--.*$/gm, '').replace(/\s+/g, ' ').toLowerCase();

const tables = [...norm.matchAll(/create table (?:if not exists )?(?:public\.)?(\w+)/g)].map((m) => m[1]);

test('creates the expected tables', () => {
  for (const t of ['profiles', 'foods', 'diary_entries', 'water_logs']) {
    assert.ok(tables.includes(t), `missing table ${t}`);
  }
});

test('every table has RLS enabled', () => {
  for (const t of tables) {
    assert.match(norm, new RegExp(`alter table (?:public\\.)?${t} enable row level security`), `RLS not enabled on ${t}`);
  }
});

test('required policies exist', () => {
  const names = [
    'profiles_select_own', 'profiles_insert_own', 'profiles_update_own',
    'diary_select_own', 'diary_insert_own', 'diary_update_own', 'diary_delete_own',
    'water_select_own', 'water_insert_own', 'water_update_own', 'water_delete_own',
    'foods_select_visible', 'foods_insert_own', 'foods_update_own', 'foods_delete_own',
  ];
  for (const n of names) assert.ok(norm.includes(`create policy ${n} `), `missing policy ${n}`);
});

test('policies are idempotent, authenticated-only and use (select auth.uid())', () => {
  const policies = norm.match(/create policy .*?;/g) ?? [];
  assert.ok(policies.length >= 15);
  for (const p of policies) {
    assert.match(p, /to authenticated/, p);
    assert.ok(!p.replace(/\(select auth\.uid\(\)\)/g, '').includes('auth.uid()'), `bare auth.uid() in: ${p}`);
  }
  const drops = norm.match(/drop policy if exists/g) ?? [];
  assert.equal(drops.length, policies.length);
});

test('no permissive true policies', () => {
  assert.ok(!/using \(\s*true\s*\)/.test(norm));
  assert.ok(!/with check \(\s*true\s*\)/.test(norm));
});

test('foods insert forbids global visibility', () => {
  const m = norm.match(/create policy foods_insert_own .*?;/);
  assert.ok(m);
  assert.match(m[0], /creado_por = \(select auth\.uid\(\)\)/);
  assert.match(m[0], /visibilidad <> 'global'/);
});

test('foods update/delete not allowed on global rows', () => {
  for (const n of ['foods_update_own', 'foods_delete_own']) {
    const m = norm.match(new RegExp(`create policy ${n} .*?;`));
    assert.ok(m, n);
    assert.match(m[0], /visibilidad <> 'global'/);
  }
});

test('foods select visibility', () => {
  const m = norm.match(/create policy foods_select_visible .*?;/);
  assert.match(m[0], /visibilidad in \('global', ?'comunidad'\)/);
  assert.match(m[0], /creado_por = \(select auth\.uid\(\)\)/);
});

test('user_id defaults and cascades', () => {
  const m = norm.match(/user_id uuid not null default auth\.uid\(\) references auth\.users on delete cascade/g) ?? [];
  assert.equal(m.length, 2, 'cascade on diary_entries and water_logs');
  assert.match(norm, /id uuid primary key references auth\.users on delete cascade/);
});

test('indexes', () => {
  assert.match(norm, /on (?:public\.)?diary_entries ?\(user_id, fecha\)/);
  assert.ok(!/barcode text unique/.test(norm), 'barcode must not be globally unique');
  assert.match(norm, /create unique index if not exists \w+ on (?:public\.)?foods ?\(barcode\) where visibilidad in \('global', ?'comunidad'\) and barcode is not null/);
  assert.match(norm, /create unique index if not exists \w+ on (?:public\.)?foods ?\(creado_por, barcode\) where visibilidad in \('hogar', ?'privado'\) and barcode is not null/);
  assert.match(norm, /using gin ?\(to_tsvector\('spanish', nombre\)\)/);
  assert.match(norm, /using gin ?\(nombre extensions\.gin_trgm_ops\)/);
  assert.match(norm, /create extension if not exists pg_trgm with schema extensions/);
  assert.match(norm, /set search_path = ''/);
});

test('check constraints', () => {
  for (const v of ['global', 'comunidad', 'hogar', 'privado', 'desayuno', 'almuerzo', 'cena', 'snack',
    'feria', 'carniceria', 'pescaderia', 'almacen', 'lacteos', 'panaderia', 'congelados', 'bebidas', 'suplementos', 'comida_preparada',
    'ave', 'vacuno', 'cerdo', 'pescado', 'huevo', 'cereal', 'legumbre', 'tuberculo', 'verdura', 'lacteo', 'fruta', 'grasa', 'pan', 'preparacion', 'bebida', 'suplemento']) {
    assert.ok(norm.includes(`'${v}'`), `missing value ${v}`);
  }
});

test('foods.listo boolean not null default false', () => {
  assert.match(norm, /listo boolean not null default false/);
});

test('updated_at triggers on profiles and foods', () => {
  assert.match(norm, /create trigger \w+ before update on (?:public\.)?profiles/);
  assert.match(norm, /create trigger \w+ before update on (?:public\.)?foods/);
});

test('users cannot self-verify foods', () => {
  for (const n of ['foods_insert_own', 'foods_update_own']) {
    const m = norm.match(new RegExp(`create policy ${n} .*?;`));
    const wc = m[0].slice(m[0].indexOf('with check'));
    assert.match(wc, /verificado = false/, n);
  }
});

test('grants to authenticated only', () => {
  assert.match(norm, /grant select, insert, update, delete on public\.profiles, public\.diary_entries, public\.water_logs, public\.foods to authenticated;/);
  assert.ok(!/\banon\b/.test(norm));
});
