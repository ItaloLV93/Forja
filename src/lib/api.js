// Capa de datos sobre Supabase. createApi(client) es pura (testeable con un cliente falso).
export const SUPABASE_JS_URL = 'https://esm.sh/@supabase/supabase-js@2.104.1';
const CATALOG_PREFIX = 'forja:catalog';
const CATALOG_TTL_MS = 24 * 3600 * 1000;
const PAGE = 1000;
// v2: las filas traen `listo`; cachés v1 (sin ese campo) se descartan.
const CACHE_VERSION = 2;
const FOOD_COLS = 'id,nombre,sinonimos,marca,barcode,categoria,per100,variantes,rend,porciones,listo,seccion_compra,fuente,fuente_url,visibilidad,verificado';

// La API falsa (?fake=1) solo se habilita en desarrollo local, nunca en el sitio publicado.
export const fakePermitido = (hostname) => hostname === 'localhost' || hostname === '127.0.0.1';

export class ApiError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = 'ApiError';
    this.code = code;
  }
}

// Conserva status y código original (ej. "over_email_send_rate_limit") para mensajes más precisos.
export function toApiError(e) {
  if (e instanceof ApiError) return e;
  const err = mapError(e);
  const status = e && (e.status ?? e.statusCode);
  if (status != null) err.status = status;
  if (e && typeof e.code === 'string') err.reason = e.code;
  return err;
}

function mapError(e) {
  const msg = (e && e.message) || String(e);
  const status = e && (e.status ?? e.statusCode);
  const name = (e && e.name) || '';
  const netMsg = /failed to fetch|networkerror|network request failed|load failed|fetch failed/i.test(msg);
  if ((e instanceof TypeError && netMsg) || status === 0 || netMsg || name === 'AuthRetryableFetchError') {
    return new ApiError('offline', msg);
  }
  if (e instanceof TypeError || status === 429) return new ApiError('server', msg);
  if (status === 401 || status === 403 || (e && (e.code === '42501' || e.code === 'PGRST301' || e.code === 'PGRST303')) || (e && e.__isAuthError) || /^Auth/.test(name)) {
    return new ApiError('auth', msg);
  }
  return new ApiError('server', msg);
}

// Ejecuta una consulta (thenable) y devuelve data o lanza ApiError.
async function run(q) {
  let r;
  try { r = await q; } catch (e) { throw toApiError(e); }
  if (r && r.error) throw toApiError(r.error);
  return r ? r.data : null;
}

function store() {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
}
function clearCaches() {
  try {
    const s = store(); if (!s) return;
    const keys = [];
    for (let i = 0; i < s.length; i++) { const k = s.key(i); if (k && k.startsWith(CATALOG_PREFIX)) keys.push(k); }
    keys.forEach((k) => s.removeItem(k));
  } catch { /* ignorar */ }
}
function readCache(key) {
  try {
    const s = store(); if (!s) return null;
    const c = JSON.parse(s.getItem(key));
    return c && c.version === CACHE_VERSION && Array.isArray(c.foods) ? c : null;
  } catch { return null; }
}
function writeCache(key, foods) {
  try { const s = store(); if (s) s.setItem(key, JSON.stringify({ version: CACHE_VERSION, at: new Date().toISOString(), foods })); } catch { /* cuota/privado */ }
}

export function createApi(client) {
  async function uid() {
    let r;
    try { r = await client.auth.getSession(); } catch (e) { throw toApiError(e); }
    if (r.error) throw toApiError(r.error);
    const u = r.data && r.data.session && r.data.session.user;
    if (!u) throw new ApiError('auth', 'Sin sesión');
    return u.id;
  }
  const authCall = async (p) => {
    let r;
    try { r = await p; } catch (e) { throw toApiError(e); }
    if (r && r.error) throw toApiError(r.error);
    return r;
  };

  const auth = {
    google: async () => { await authCall(client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } })); },
    sendCode: async (email) => { await authCall(client.auth.signInWithOtp({ email, options: { shouldCreateUser: true } })); },
    verifyCode: async (email, code) => {
      const r = await authCall(client.auth.verifyOtp({ email, token: code, type: 'email' }));
      return (r.data && r.data.session) || null;
    },
    session: async () => {
      const r = await authCall(client.auth.getSession());
      return (r.data && r.data.session) || null;
    },
    onChange: (cb) => {
      const { data } = client.auth.onAuthStateChange((ev, session) => { if (ev === 'SIGNED_OUT') clearCaches(); cb(session); });
      return () => data.subscription.unsubscribe();
    },
    // Las cachés locales se borran siempre, aunque falle la llamada al servidor.
    signOut: async () => { clearCaches(); try { await authCall(client.auth.signOut()); } finally { clearCaches(); } },
  };

  const profile = {
    get: async () => {
      const id = await uid();
      return run(client.from('profiles').select('*').eq('id', id).maybeSingle());
    },
    save: async (p) => {
      const id = await uid();
      return run(client.from('profiles').upsert({ ...p, id }, { onConflict: 'id' }).select().single());
    },
  };

  const foods = {
    catalog: async () => {
      const key = CATALOG_PREFIX + ':' + (await uid());
      const cached = readCache(key);
      if (cached && Date.now() - Date.parse(cached.at) < CATALOG_TTL_MS) return cached.foods;
      try {
        const all = [];
        for (let from = 0; ; from += PAGE) {
          const rows = await run(client.from('foods').select(FOOD_COLS).order('id').range(from, from + PAGE - 1));
          all.push(...(rows || []));
          if (!rows || rows.length < PAGE) break;
        }
        writeCache(key, all);
        return all;
      } catch (e) {
        if (e.code === 'offline' && cached) return cached.foods;
        throw e;
      }
    },
    byId: async (id) => run(client.from('foods').select(FOOD_COLS).eq('id', id).maybeSingle()),
  };

  const diary = {
    list: async (fecha) => (await run(client.from('diary_entries').select('*').eq('fecha', fecha).order('created_at'))) || [],
    add: async (entry) => {
      const user_id = await uid();
      return run(client.from('diary_entries').insert({ ...entry, user_id }).select().single());
    },
    remove: async (id) => { await run(client.from('diary_entries').delete().eq('id', id)); },
    range: async (desde, hasta) => (await run(client.from('diary_entries').select('*').gte('fecha', desde).lte('fecha', hasta).order('fecha').order('created_at'))) || [],
  };

  const water = {
    get: async (fecha) => {
      const r = await run(client.from('water_logs').select('vasos').eq('fecha', fecha).maybeSingle());
      return r ? r.vasos : 0;
    },
    set: async (fecha, vasos) => {
      const user_id = await uid();
      await run(client.from('water_logs').upsert({ user_id, fecha, vasos }, { onConflict: 'user_id,fecha' }).select().single());
      return vasos;
    },
  };

  return { auth, profile, foods, diary, water };
}

// Fábrica usada por app.js: carga supabase-js bajo demanda.
export default async function createDefaultApi() {
  const { SUPABASE_URL, SUPABASE_ANON } = await import('../config.js');
  if (!SUPABASE_URL || !SUPABASE_ANON) throw new Error('Configuración pendiente');
  const { createClient } = await import(SUPABASE_JS_URL);
  return createApi(createClient(SUPABASE_URL, SUPABASE_ANON, { auth: { persistSession: true, detectSessionInUrl: true, flowType: 'pkce' } }));
}
