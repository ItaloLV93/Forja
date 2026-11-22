import test from 'node:test';
import assert from 'node:assert/strict';
import { createApi, ApiError } from '../../src/lib/api.js';

// Mock de cliente supabase: builder encadenable y "thenable".
function builder(result, log, table) {
  const b = {
    _op: null,
    select(...a) { log.push({ table, op: 'select', args: a }); return b; },
    insert(row) { log.push({ table, op: 'insert', row }); return b; },
    upsert(row, opts) { log.push({ table, op: 'upsert', row, opts }); return b; },
    delete() { log.push({ table, op: 'delete' }); return b; },
    eq(c, v) { log.push({ table, op: 'eq', c, v }); return b; },
    gte() { return b; }, lte() { return b; },
    order() { return b; },
    single() { return b; },
    maybeSingle() { return b; },
    range(from, to) { log.push({ table, op: 'range', from, to }); return b; },
    then(res, rej) {
      const r = typeof result === 'function' ? result(log) : result;
      if (r instanceof Error) return Promise.reject(r).then(res, rej);
      return Promise.resolve(r).then(res, rej);
    },
  };
  return b;
}
function mockClient(handlers = {}, user = { id: 'u1' }) {
  const log = [];
  return {
    log,
    auth: {
      getUser: async () => ({ data: { user }, error: null }),
      getSession: async () => ({ data: { session: user ? { user } : null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signOut: async () => ({ error: null }),
      signInWithOAuth: async (a) => { log.push({ op: 'oauth', a }); return { error: null }; },
      signInWithOtp: async (a) => { log.push({ op: 'otp', a }); return { error: null }; },
      verifyOtp: async (a) => { log.push({ op: 'verify', a }); return { data: { session: { user } }, error: null }; },
    },
    from: (t) => builder(handlers[t] ?? { data: [], error: null }, log, t),
  };
}

test('diary.add envía macros y fecha exactos y devuelve la fila', async () => {
  const macros = { k: 165, p: 31, c: 0, g: 3.6, origen: 'estimado' };
  const client = mockClient({ diary_entries: { data: { id: 'x', fecha: '2026-11-22', macros }, error: null } });
  const api = createApi(client);
  const row = await api.diary.add({ fecha: '2026-11-22', comida: 'almuerzo', nombre: 'Pollo', gramos: 150, macros });
  const ins = client.log.find((l) => l.op === 'insert');
  assert.equal(ins.table, 'diary_entries');
  assert.equal(ins.row.fecha, '2026-11-22');
  assert.deepEqual(ins.row.macros, macros);
  assert.equal(ins.row.user_id, 'u1');
  assert.equal(row.id, 'x');
});

test('error de red (TypeError) se mapea a ApiError offline', async () => {
  const client = mockClient({ diary_entries: new TypeError('Failed to fetch') });
  const api = createApi(client);
  await assert.rejects(api.diary.list('2026-11-22'), (e) => e instanceof ApiError && e.code === 'offline');
});

test('401/403 -> auth; otro -> server', async () => {
  const a = createApi(mockClient({ diary_entries: { data: null, error: { status: 401, message: 'JWT expired' } } }));
  await assert.rejects(a.diary.list('d'), (e) => e.code === 'auth');
  const b = createApi(mockClient({ diary_entries: { data: null, error: { status: 500, message: 'boom' } } }));
  await assert.rejects(b.diary.list('d'), (e) => e.code === 'server');
  const c = createApi(mockClient({ diary_entries: { data: null, error: { code: '42501', message: 'rls' } } }));
  await assert.rejects(c.diary.list('d'), (e) => e.code === 'auth');
});

test('foods.catalog pagina de a 1000 hasta recibir menos', async () => {
  const mk = (n) => Array.from({ length: n }, (_, i) => ({ id: 'f' + i, nombre: 'n' + i }));
  let call = 0;
  const client = mockClient({ foods: () => ({ data: call++ === 0 ? mk(1000) : mk(3), error: null }) });
  const api = createApi(client);
  const foods = await api.foods.catalog();
  assert.equal(foods.length, 1003);
  const ranges = client.log.filter((l) => l.op === 'range');
  assert.deepEqual(ranges.map((r) => [r.from, r.to]), [[0, 999], [1000, 1999]]);
});

test('auth: sendCode, verifyCode y google usan los parámetros pedidos', async () => {
  globalThis.location = { origin: 'https://x.test', pathname: '/app/' };
  const client = mockClient();
  const api = createApi(client);
  await api.auth.sendCode('a@b.cl');
  await api.auth.verifyCode('a@b.cl', '123456');
  await api.auth.google();
  assert.deepEqual(client.log.find((l) => l.op === 'otp').a, { email: 'a@b.cl', options: { shouldCreateUser: true } });
  assert.deepEqual(client.log.find((l) => l.op === 'verify').a, { email: 'a@b.cl', token: '123456', type: 'email' });
  assert.deepEqual(client.log.find((l) => l.op === 'oauth').a, { provider: 'google', options: { redirectTo: 'https://x.test/app/' } });
});

test('water.set hace upsert por (user_id, fecha)', async () => {
  const client = mockClient({ water_logs: { data: { fecha: 'd', vasos: 5 }, error: null } });
  await createApi(client).water.set('d', 5);
  const up = client.log.find((l) => l.op === 'upsert');
  assert.deepEqual(up.row, { user_id: 'u1', fecha: 'd', vasos: 5 });
  assert.equal(up.opts.onConflict, 'user_id,fecha');
});

test('fake: sesión, código y perfil', async () => {
  globalThis.location = { search: '?fake=1&sesion=0', origin: 'x', pathname: '/' };
  const { createApi: fake } = await import('../fake/api.js');
  const api = fake();
  assert.equal(await api.auth.session(), null);
  await assert.rejects(api.profile.get(), (e) => e.code === 'auth');
  let n = 0; api.auth.onChange(() => n++);
  await assert.rejects(api.auth.verifyCode('a@b.cl', '000000'), (e) => e.code === 'auth');
  await api.auth.verifyCode('a@b.cl', '123456');
  assert.ok(await api.auth.session());
  assert.equal(await api.profile.get(), null);
  assert.ok(n >= 1);
  const foods = await api.foods.catalog();
  assert.equal(foods.length, 21);
  assert.ok(foods.every((f) => typeof f.listo === 'boolean'));
});

test('caché del catálogo es por usuario y se borra al cerrar sesión', async () => {
  const mem = new Map();
  globalThis.localStorage = {
    get length() { return mem.size; }, key: (i) => [...mem.keys()][i] ?? null,
    getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k),
  };
  try {
    const row = [{ id: 'f1', nombre: 'x' }];
    const api = createApi(mockClient({ foods: { data: row, error: null } }, { id: 'u1' }));
    await api.foods.catalog();
    assert.deepEqual([...mem.keys()], ['forja:catalog:u1']);
    mem.set('forja:catalog', 'viejo');
    await api.auth.signOut();
    assert.equal(mem.size, 0);
    await createApi(mockClient({ foods: { data: row, error: null } }, { id: 'u2' })).foods.catalog();
    assert.deepEqual([...mem.keys()], ['forja:catalog:u2']);
    // signOut que falla en red: igual borra las cachés locales y propaga el error.
    const c = mockClient({ foods: { data: row, error: null } }, { id: 'u2' });
    c.auth.signOut = async () => { throw new TypeError('Failed to fetch'); };
    await assert.rejects(createApi(c).auth.signOut(), (e) => e.code === 'offline');
    assert.equal(mem.size, 0);
  } finally { delete globalThis.localStorage; }
});

test('mapeo: 429 -> server; TypeError sin patrón de red -> server', async () => {
  const a = createApi(mockClient({ diary_entries: { data: null, error: { status: 429, name: 'AuthApiError', message: 'over_email_send_rate_limit' } } }));
  await assert.rejects(a.diary.list('d'), (e) => e.code === 'server');
  const b = createApi(mockClient({ diary_entries: new TypeError("Cannot read properties of undefined") }));
  await assert.rejects(b.diary.list('d'), (e) => e.code === 'server');
});
