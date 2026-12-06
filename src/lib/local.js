// Modo personal: misma superficie que src/lib/api.js, pero todo se guarda en este dispositivo
// (sin cuenta ni servidor). Sirve para usar Forja solo, hasta que se configure Supabase.
const KEY = 'forja:local:v1';
const USER = { id: 'local', email: null };

export const slug = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

// Asigna ids estables (derivados del nombre) al catálogo, que no los trae.
export function withIds(rows) {
  const seen = new Map();
  return (rows || []).map((r) => {
    const base = slug(r.nombre) || 'alimento';
    const n = (seen.get(base) || 0) + 1;
    seen.set(base, n);
    return { visibilidad: 'global', barcode: null, ...r, id: n === 1 ? base : `${base}-${n}` };
  });
}

const copy = (x) => (x == null ? x : structuredClone(x));

function defaultStorage() {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
}

async function defaultLoadSeed() {
  const r = await fetch(new URL('../../data/catalog/seed.json', import.meta.url));
  if (!r.ok) throw new Error('No se pudo cargar el catálogo');
  return r.json();
}

export function createLocalApi({ storage = defaultStorage(), loadSeed = defaultLoadSeed, now = () => new Date() } = {}) {
  const mem = { profile: null, diary: [], water: {}, seq: 0 };
  const read = () => {
    try {
      const raw = storage && storage.getItem(KEY);
      return raw ? { ...mem, ...JSON.parse(raw) } : { ...mem };
    } catch { return { ...mem }; }
  };
  const write = (d) => {
    Object.assign(mem, d);
    try { if (storage) storage.setItem(KEY, JSON.stringify(d)); } catch { /* cuota o modo privado: queda en memoria */ }
  };
  let catalog = null;
  const getCatalog = async () => (catalog ||= withIds(await loadSeed()));
  const session = { user: USER };

  return {
    local: true,
    auth: {
      google: async () => {},
      sendCode: async () => {},
      verifyCode: async () => copy(session),
      session: async () => copy(session),
      onChange: () => () => {},
      signOut: async () => {},
    },
    profile: {
      get: async () => copy(read().profile),
      save: async (p) => {
        const d = read();
        d.profile = { ...(d.profile || {}), ...p, id: USER.id };
        write(d);
        return copy(d.profile);
      },
    },
    foods: {
      catalog: async () => copy(await getCatalog()),
      byId: async (id) => copy((await getCatalog()).find((f) => f.id === id) || null),
    },
    diary: {
      list: async (fecha) => copy(read().diary.filter((e) => e.fecha === fecha).sort((a, b) => a.created_at.localeCompare(b.created_at))),
      add: async (entry) => {
        const d = read();
        d.seq = (d.seq || 0) + 1;
        const row = { id: `l${now().getTime().toString(36)}${d.seq}`, user_id: USER.id, created_at: now().toISOString(), ...entry };
        d.diary = [...d.diary, row];
        write(d);
        return copy(row);
      },
      remove: async (id) => { const d = read(); d.diary = d.diary.filter((e) => e.id !== id); write(d); },
      range: async (desde, hasta) => copy(read().diary
        .filter((e) => e.fecha >= desde && e.fecha <= hasta)
        .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.created_at.localeCompare(b.created_at))),
    },
    water: {
      get: async (fecha) => read().water[fecha] || 0,
      set: async (fecha, vasos) => { const d = read(); d.water = { ...d.water, [fecha]: vasos }; write(d); return vasos; },
    },
  };
}
