// API falsa en memoria para pruebas E2E (?fake=1). Misma superficie que src/lib/api.js.
// Por defecto arranca con sesión y sin perfil (se muestra el onboarding).
// ?fake=1&perfil=1 siembra además un perfil; ?fake=1&sesion=0 arranca sin sesión (pantalla de ingreso).
import { ApiError } from '../../src/lib/api.js';
import { createLocalApi } from '../../src/lib/local.js';
import { perfilMetasValido } from '../../src/lib/metas.js';
import { entradasDePlan } from '../../src/lib/plan.js';
export { ApiError };
const copy = (x) => (x == null ? x : structuredClone(x));

const SEED = [
  { id: 'pechuga-pollo', nombre: 'Pechuga de pollo cruda', sinonimos: [], marca: null, barcode: null, categoria: 'ave', per100: { k: 120, p: 22.5, c: 0, g: 2.6 }, variantes: [{metodo:'horno',origen:'medido',per100:{k:165,p:31,c:0,g:3.6},rend:0.75,fuente:'USDA'}], rend: null, porciones: [], listo: false, seccion_compra: 'carniceria', fuente: 'USDA', fuente_url: 'https://fdc.nal.usda.gov', visibilidad: 'global', verificado: true },
  { id: 'arroz-blanco', nombre: 'Arroz blanco', sinonimos: [], marca: null, barcode: null, categoria: 'cereal', per100: { k: 360, p: 7, c: 79, g: 0.6 }, variantes: [], rend: 2.6, porciones: [], listo: false, seccion_compra: 'almacen', fuente: 'USDA', fuente_url: 'https://fdc.nal.usda.gov', visibilidad: 'global', verificado: true },
  { id: 'leche-descremada', nombre: 'Leche descremada', sinonimos: [], marca: null, barcode: null, categoria: 'lacteo', per100: { k: 35, p: 3.4, c: 5, g: 0.1 }, variantes: [], rend: null, porciones: [], listo: false, seccion_compra: 'lacteos', fuente: 'USDA', fuente_url: 'https://fdc.nal.usda.gov', visibilidad: 'global', verificado: true },
  { id: 'papa', nombre: 'Papa', sinonimos: [], marca: null, barcode: null, categoria: 'tuberculo', per100: { k: 77, p: 2, c: 17, g: 0.1 }, variantes: [], rend: null, porciones: [], listo: false, seccion_compra: 'feria', fuente: 'USDA', fuente_url: 'https://fdc.nal.usda.gov', visibilidad: 'global', verificado: true },
  { id: 'marraqueta', nombre: 'Marraqueta', sinonimos: ['pan batido'], marca: null, barcode: null, categoria: 'pan', per100: { k: 270, p: 9, c: 55, g: 1.5 }, variantes: [], rend: null, porciones: [], listo: false, seccion_compra: 'panaderia', fuente: 'USDA', fuente_url: 'https://fdc.nal.usda.gov', visibilidad: 'global', verificado: true },
  { id: 'palta', nombre: 'Palta', sinonimos: ['aguacate'], marca: null, barcode: null, categoria: 'grasa', per100: { k: 160, p: 2, c: 9, g: 15 }, variantes: [], rend: null, porciones: [], listo: false, seccion_compra: 'feria', fuente: 'USDA', fuente_url: 'https://fdc.nal.usda.gov', visibilidad: 'global', verificado: true },
  { id: 'huevo', nombre: 'Huevo', sinonimos: [], marca: null, barcode: null, categoria: 'huevo', per100: { k: 143, p: 12.6, c: 0.7, g: 9.5 }, variantes: [], rend: null, porciones: [{ nombre: '1 unidad', g: 50, estado: 'crudo' }], listo: false, seccion_compra: 'almacen', fuente: 'USDA', fuente_url: 'https://fdc.nal.usda.gov', visibilidad: 'global', verificado: true },
  { id: 'jurel', nombre: 'Jurel', sinonimos: [], marca: null, barcode: null, categoria: 'pescado', per100: { k: 150, p: 20, c: 0, g: 7.5 }, variantes: [], rend: null, porciones: [], listo: false, seccion_compra: 'pescaderia', fuente: 'USDA', fuente_url: 'https://fdc.nal.usda.gov', visibilidad: 'global', verificado: true },
  { id: 'porotos', nombre: 'Porotos', sinonimos: [], marca: null, barcode: null, categoria: 'legumbre', per100: { k: 333, p: 23, c: 60, g: 1.2 }, variantes: [], rend: 2.3, porciones: [], listo: false, seccion_compra: 'almacen', fuente: 'USDA', fuente_url: 'https://fdc.nal.usda.gov', visibilidad: 'global', verificado: true },
  { id: 'avena', nombre: 'Avena', sinonimos: [], marca: null, barcode: null, categoria: 'cereal', per100: { k: 389, p: 16.9, c: 66, g: 6.9 }, variantes: [], rend: 2.5, porciones: [{ nombre: '4 cucharadas', g: 30, estado: 'crudo' }, { nombre: '1 taza cocida', g: 234, estado: 'cocido' }], listo: false, seccion_compra: 'almacen', fuente: 'USDA', fuente_url: 'https://fdc.nal.usda.gov', visibilidad: 'global', verificado: true },
  { id: 'atun-lata', nombre: 'Atún en lata al agua', sinonimos: [], marca: null, barcode: null, categoria: 'pescado', per100: { k: 116, p: 25.5, c: 0, g: 0.8 }, variantes: [], rend: null, porciones: [{ nombre: '1/2 lata', g: 60, estado: 'crudo' }], listo: true, seccion_compra: 'almacen', fuente: 'USDA', fuente_url: 'https://fdc.nal.usda.gov', visibilidad: 'global', verificado: true },
  { id: 'manzana', nombre: 'Manzana', sinonimos: [], marca: null, barcode: null, categoria: 'fruta', per100: { k: 52, p: 0.3, c: 13.8, g: 0.2 }, variantes: [], rend: null, porciones: [], listo: false, seccion_compra: 'feria', fuente: 'USDA', fuente_url: 'https://fdc.nal.usda.gov', visibilidad: 'global', verificado: true },
  { id: 'platano', nombre: 'Plátano', sinonimos: ['banana'], marca: null, barcode: null, categoria: 'fruta', per100: { k: 89, p: 1.1, c: 22.8, g: 0.3 }, variantes: [], rend: null, porciones: [], listo: false, seccion_compra: 'feria', fuente: 'USDA', fuente_url: 'https://fdc.nal.usda.gov', visibilidad: 'global', verificado: true },
  { id: 'tomate', nombre: 'Tomate', sinonimos: [], marca: null, barcode: null, categoria: 'verdura', per100: { k: 18, p: 0.9, c: 3.9, g: 0.2 }, variantes: [], rend: null, porciones: [], listo: false, seccion_compra: 'feria', fuente: 'USDA', fuente_url: 'https://fdc.nal.usda.gov', visibilidad: 'global', verificado: true },
  { id: 'lechuga', nombre: 'Lechuga', sinonimos: [], marca: null, barcode: null, categoria: 'verdura', per100: { k: 15, p: 1.4, c: 2.9, g: 0.2 }, variantes: [], rend: null, porciones: [], listo: false, seccion_compra: 'feria', fuente: 'USDA', fuente_url: 'https://fdc.nal.usda.gov', visibilidad: 'global', verificado: true },
  { id: 'zapallo', nombre: 'Zapallo', sinonimos: [], marca: null, barcode: null, categoria: 'verdura', per100: { k: 26, p: 1, c: 6.5, g: 0.1 }, variantes: [], rend: null, porciones: [], listo: false, seccion_compra: 'feria', fuente: 'USDA', fuente_url: 'https://fdc.nal.usda.gov', visibilidad: 'global', verificado: true },
  { id: 'lentejas', nombre: 'Lentejas', sinonimos: [], marca: null, barcode: null, categoria: 'legumbre', per100: { k: 353, p: 25.8, c: 60, g: 1.1 }, variantes: [], rend: 2.3, porciones: [], listo: false, seccion_compra: 'almacen', fuente: 'USDA', fuente_url: 'https://fdc.nal.usda.gov', visibilidad: 'global', verificado: true },
  { id: 'carne-vacuno', nombre: 'Posta de vacuno cruda', sinonimos: [], marca: null, barcode: null, categoria: 'vacuno', per100: { k: 143, p: 21, c: 0, g: 6 }, variantes: [], rend: null, porciones: [], listo: false, seccion_compra: 'carniceria', fuente: 'USDA', fuente_url: 'https://fdc.nal.usda.gov', visibilidad: 'global', verificado: true },
  { id: 'yogurt-natural', nombre: 'Yogurt natural', sinonimos: [], marca: null, barcode: null, categoria: 'lacteo', per100: { k: 61, p: 3.5, c: 4.7, g: 3.3 }, variantes: [], rend: null, porciones: [], listo: false, seccion_compra: 'lacteos', fuente: 'USDA', fuente_url: 'https://fdc.nal.usda.gov', visibilidad: 'global', verificado: true },
  { id: 'aceite-oliva', nombre: 'Aceite de oliva', sinonimos: [], marca: null, barcode: null, categoria: 'grasa', per100: { k: 884, p: 0, c: 0, g: 100 }, variantes: [], rend: null, porciones: [], listo: false, seccion_compra: 'almacen', fuente: 'USDA', fuente_url: 'https://fdc.nal.usda.gov', visibilidad: 'global', verificado: true },
  { id: 'fideos', nombre: 'Fideos', sinonimos: ['tallarines'], marca: null, barcode: null, categoria: 'cereal', per100: { k: 371, p: 13, c: 75, g: 1.5 }, variantes: [], rend: 2.2, porciones: [], listo: false, seccion_compra: 'almacen', fuente: 'USDA', fuente_url: 'https://fdc.nal.usda.gov', visibilidad: 'global', verificado: true },
];

const USER = { id: 'fake-user', email: 'fake@forja.test' };
const PERFIL = {
  id: 'fake-user', nombre: 'Demo', sexo: 'm', edad: 38, estatura_cm: 175, peso_ini: 90, peso_meta: 80,
  dias: 5, objetivo: 'bajar', ajuste_pct: 20, prot_gkg: 2, agua_l: 3,
  metas: { k: 2400, p: 190, c: 230, g: 80 }, pesado_pref: {},
};

export function createApi() {
  const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
  const conPerfil = q.get('perfil') === '1';
  let session = q.get('sesion') === '0' ? null : { user: USER };
  let profile = conPerfil ? { ...PERFIL } : null;
  const listeners = new Set();
  const diary = [];
  const water = new Map();
  let seq = 0;
  // Instancia interna (almacenamiento en memoria, sin semilla) que aporta alimentos propios, favoritos y respaldo.
  const kv = new Map();
  const interna = createLocalApi({ storage: { getItem: (k) => (kv.has(k) ? kv.get(k) : null), setItem: (k, v) => kv.set(k, String(v)) }, loadSeed: async () => [] });
  const fallas = new Map(); // método -> error que lanza una vez, p. ej. 'water.set'
  let demora = 0; // ms de latencia simulada en water.set
  const fallar = (n) => {
    if (!fallas.has(n)) return;
    const spec = fallas.get(n) || {};
    fallas.delete(n);
    const e = new ApiError(spec.code || 'server', spec.message || 'Falla simulada: ' + n);
    if (spec.status != null) e.status = spec.status;
    if (spec.reason) e.reason = spec.reason;
    throw e;
  };
  const emit = () => listeners.forEach((cb) => cb(copy(session)));
  if (typeof window !== 'undefined') window.__forjaFake = { emit: () => emit(), failNext: (n, spec) => fallas.set(n, spec || null), setDelay: (ms) => { demora = ms; }, water: () => Object.fromEntries(water) };
  const signIn = () => { session = { user: USER }; emit(); return copy(session); };
  const needSession = () => { if (!session) throw new ApiError('auth', 'Sin sesión'); };

  const api = {
    auth: {
      google: async () => { signIn(); },
      sendCode: async () => { fallar('auth.sendCode'); },
      verifyCode: async (_email, code) => {
        if (code !== '123456') throw new ApiError('auth', 'Código inválido');
        return signIn();
      },
      session: async () => copy(session),
      onChange: (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
      signOut: async () => { fallar('auth.signOut'); session = null; emit(); },
    },
    profile: {
      get: async () => { needSession(); return copy(profile); },
      save: async (p) => { needSession(); if (!perfilMetasValido(p)) throw new Error('Las metas del perfil no son válidas.'); profile = { ...profile, ...p, id: USER.id }; return copy(profile); },
    },
    foods: {
      catalog: async () => [...copy(SEED), ...(await interna.foods.catalog())],
      byId: async (id) => copy(SEED.find((f) => f.id === id) || null) || interna.foods.byId(id),
      createCustom: (f) => interna.foods.createCustom(f),
      updateCustom: (id, patch) => interna.foods.updateCustom(id, patch),
      removeCustom: (id) => interna.foods.removeCustom(id),
      favoritos: () => interna.foods.favoritos(),
      toggleFavorito: (id) => interna.foods.toggleFavorito(id),
    },
    diary: {
      list: async (fecha) => { needSession(); return copy(diary.filter((e) => e.fecha === fecha)); },
      add: async (entry) => {
        needSession();
        const row = { id: 'e' + (++seq), user_id: USER.id, created_at: new Date().toISOString(), ...entry };
        diary.push(copy(row));
        return copy(row);
      },
      update: async (id, patch) => {
        needSession();
        const row = diary.find((e) => e.id === id);
        if (!row) throw new Error('No encontramos esa entrada del diario.');
        for (const k of ['fecha', 'comida', 'gramos', 'macros', 'origen', 'metodo', 'pesado_como', 'aceite']) if (patch && patch[k] !== undefined) row[k] = copy(patch[k]);
        return copy(row);
      },
      remove: async (id) => { needSession(); const i = diary.findIndex((e) => e.id === id); if (i >= 0) diary.splice(i, 1); },
      range: async (desde, hasta) => { needSession(); return copy(diary.filter((e) => e.fecha >= desde && e.fecha <= hasta)); },
    },
    weights: {
      list: (d, h) => interna.weights.list(d, h),
      upsert: (w) => interna.weights.upsert(w),
      remove: (f) => interna.weights.remove(f),
    },
    measures: {
      list: (d, h) => interna.measures.list(d, h),
      upsert: (m) => interna.measures.upsert(m),
      remove: (f) => interna.measures.remove(f),
    },
    plan: {
      getPrefs: () => interna.plan.getPrefs(),
      setPrefs: (p) => interna.plan.setPrefs(p),
      get: (d, h) => interna.plan.get(d, h),
      set: (f, c, items) => interna.plan.set(f, c, items),
      clear: (f, c) => interna.plan.clear(f, c),
      copiarDia: (o, d) => interna.plan.copiarDia(o, d),
      aplicarAlDiario: async (fecha, comida) => {
        const dia = (await interna.plan.get(fecha, fecha))[fecha] || {};
        const { entradas, omitidas } = entradasDePlan({ fecha, comida: comida || null, dia, catalogo: await api.foods.catalog() });
        for (const e of entradas) await api.diary.add(e);
        return { agregadas: entradas.length, omitidas };
      },
    },
    shopping: {
      getChecks: () => interna.shopping.getChecks(),
      setCheck: (k, v) => interna.shopping.setCheck(k, v),
      getPrecios: () => interna.shopping.getPrecios(),
      setPrecio: (id, p) => interna.shopping.setPrecio(id, p),
    },
    training: Object.fromEntries(['ejercicios', 'guardarEjercicio', 'borrarEjercicio', 'rutinas', 'guardarRutina', 'borrarRutina', 'sesiones', 'guardarSesion', 'borrarSesion', 'ultimaSerie']
      .map((m) => [m, (...a) => interna.training[m](...a)])),
    supplements: Object.fromEntries(['list', 'save', 'remove', 'registro', 'marcar'].map((m) => [m, (...a) => interna.supplements[m](...a)])),
    backup: {
      exportJson: () => interna.backup.exportJson(),
      importJson: (obj) => interna.backup.importJson(obj),
    },
    water: {
      get: async (fecha) => { needSession(); return water.get(fecha) || 0; },
      set: async (fecha, vasos) => {
        needSession();
        if (demora) await new Promise((r) => setTimeout(r, demora));
        fallar('water.set');
        water.set(fecha, vasos);
        return vasos;
      },
    },
  };
  return api;
}
