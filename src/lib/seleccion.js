// Selector de alimentos por comida: catálogo de "chips" (módulo puro, sin DOM).
//
// La persona elige, para cada comida (desayuno, almuerzo, once, cena, snack), con qué alimentos quiere armar su plan.
// Los chips salen de cuatro fuentes: el catálogo base, los cortes genéricos (data/cortes_cl.json), los productos de mercado
// populares (data/productos_cl.json; el resto aparece al buscar) y los alimentos propios.
//
// Almacenamiento: `planPrefs.porComida = { desayuno: [food_id], ... }` (ver local.js, validarPrefs). Solo guarda ids de alimentos:
// al guardar, los cortes y productos elegidos se convierten en alimentos propios (como al agregarlos en Comer) y se guarda su id.
// Un respaldo anterior sin `porComida` queda sin selección y el plan se genera como siempre.
import { IDS_COMIDA_PLAN, COMIDAS_PLAN, alimentoValido, mapaCatalogo, porComidaDe } from './plan.js';
import { norm } from './search.js';
import { claveCorte, buscarPropioCorte, asegurarCorte } from './cortes.js';
import { claveProducto, buscarPropio, asegurarPropio, categoriaPorNombre } from './productos.js';

export const GRUPOS_SEL = [
  ['proteinas', 'Proteínas'], ['carbs', 'Carbs'], ['grasas', 'Grasas'], ['lacteos', 'Lácteos'], ['frutas', 'Frutas'], ['verduras', 'Verduras'], ['platos', 'Platos y snacks'],
];
export const NOMBRE_GRUPO_SEL = Object.fromEntries(GRUPOS_SEL);
export const GRUPO_SEL_DE_CATEGORIA = {
  ave: 'proteinas', vacuno: 'proteinas', cerdo: 'proteinas', pescado: 'proteinas', marisco: 'proteinas', huevo: 'proteinas', suplemento: 'proteinas',
  legumbre: 'carbs', cereal: 'carbs', tuberculo: 'carbs', pan: 'carbs', grasa: 'grasas', lacteo: 'lacteos', fruta: 'frutas', verdura: 'verduras',
  preparacion: 'platos', snack: 'platos',
};
export const grupoSelDe = (categoria) => GRUPO_SEL_DE_CATEGORIA[categoria] || null;
export const MAX_POR_COMIDA = 60;

// Cortes que se muestran sin buscar (el resto, hasta 87 crudos, aparece al escribir).
export const CORTES_POPULARES = [
  'posta negra', 'posta rosada', 'lomo liso', 'filete', 'carne molida 5% grasa', 'carne molida 10% grasa', 'asiento', 'pollo pechuga sin piel',
  'pollo trutro entero sin piel', 'pavo pechuga sin piel', 'pavo molido 7% grasa', 'cerdo lomo', 'cerdo filete', 'salmon atlantico (cultivo)', 'merluza', 'reineta',
  'jurel', 'atun fresco', 'tilapia', 'trucha arcoiris (cultivo)', 'camaron', 'chorito (mejillon)', 'machas y almejas', 'loco', 'pulpo', 'huevo entero', 'clara de huevo',
];
// Productos de mercado que se muestran sin buscar: el primero que calce con cada expresión (sobre el nombre sin tildes).
export const PRODUCTOS_POPULARES = [
  /^atun lomitos en agua/, /^pechuga de pollo entera/, /^pechuga de pavo cocida/, /^salmon filete/, /^huevos extra blancos/,
  /^yogurt proteina natural/, /^yogurt griego natural/, /^yogurt proteina vainilla/, /^100% whey/, /^pasta spaghetti n/, /^arroz grado 1 grano largo/,
  /^arroz grado 1 integral/, /^avena tradicional/, /^pan molde integral/, /^tortilla wrap integral/, /^lentejas/, /^leche descremada/, /^leche semidescremada/,
  /^queso ricotta light/, /^queso cottage/, /^aceite de oliva extra/, /^mantequilla de mani/, /^nuez mariposa/, /^granola/, /^barra proteina/, /^hamburguesa de vacuno/,
];

const esPropio = (f) => typeof f.id === 'string' && f.id.startsWith('c-');
const texto = (...x) => norm(x.filter(Boolean).join(' '));

// Chips del selector. `foods` = catálogo completo (base + propios); `cortes` y `productos` = listas expandidas (cortes.js / productos.js).
// Cada chip: { key, id|null, nombre, grupo, fuente, popular, busca, food?, corte?, producto?, marca?, contenido? }.
// `id` es el id del alimento guardado (null mientras un corte o producto no se haya guardado como propio).
export function construirChips({ foods = [], cortes = [], productos = [] } = {}) {
  const propios = foods.filter(esPropio);
  const chips = [];
  const vistos = new Set();
  const agregar = (c) => { if (!vistos.has(c.key)) { vistos.add(c.key); chips.push(c); } };
  const usadosPropios = new Set();

  for (const f of foods) {
    if (esPropio(f) || !alimentoValido(f) || !grupoSelDe(f.categoria)) continue;
    agregar({ key: f.id, id: f.id, nombre: f.nombre, grupo: grupoSelDe(f.categoria), fuente: 'catalogo', popular: true, food: f, busca: texto(f.nombre, (f.sinonimos || []).join(' ')) });
  }
  for (const c of cortes) {
    if (c.estado !== 'crudo') continue;
    const propio = buscarPropioCorte(propios, c);
    if (propio) usadosPropios.add(propio.id);
    agregar({
      key: claveCorte(c), id: propio ? propio.id : null, nombre: c.nombre, grupo: 'proteinas', fuente: 'corte', corte: c, food: propio || null,
      popular: CORTES_POPULARES.includes(norm(c.nombre)), busca: texto(c.nombre, c.alias),
    });
  }
  const populares = new Set();
  for (const re of PRODUCTOS_POPULARES) { const p = productos.find((x) => re.test(norm(x.nombre))); if (p) populares.add(p.clave); }
  for (const p of productos) {
    const cat = categoriaPorNombre(p.nombre, p.liquido);
    const grupo = grupoSelDe(cat);
    if (!grupo || p.liquido && cat !== 'lacteo' && cat !== 'grasa') continue;
    const propio = buscarPropio(propios, p);
    if (propio) usadosPropios.add(propio.id);
    agregar({
      key: p.clave, id: propio ? propio.id : null, nombre: p.nombre, marca: p.marca, contenido: p.contenido, grupo, fuente: 'producto', producto: p, food: propio || null,
      popular: populares.has(p.clave), busca: texto(p.nombre, p.marca, p.contenido),
    });
  }
  for (const f of propios) {
    if (usadosPropios.has(f.id) || !alimentoValido(f) || !grupoSelDe(f.categoria)) continue;
    if (f.origen === 'corte' && f.estado === 'cocido') continue; // el crudo ya está como corte
    agregar({ key: f.id, id: f.id, nombre: f.nombre, marca: f.marca || null, grupo: grupoSelDe(f.categoria), fuente: 'propio', popular: true, food: f, busca: texto(f.nombre, f.marca) });
  }
  return chips;
}

// Chips visibles en un grupo: populares (o todos los que calzan con la búsqueda), propios y ya elegidos primero.
export function filtrarChips(chips, grupo, { busqueda = '', seleccion = new Set(), verTodos = false } = {}) {
  const q = norm(busqueda).split(' ').filter(Boolean);
  const calza = (c) => q.every((w) => c.busca.includes(w));
  const rango = (c) => (seleccion.has(c.key) ? 0 : c.fuente === 'propio' ? 1 : 2);
  return chips.filter((c) => c.grupo === grupo && (q.length ? calza(c) : verTodos || c.popular || seleccion.has(c.key)))
    .map((c, i) => ({ c, i })).sort((a, b) => rango(a.c) - rango(b.c) || a.i - b.i).map((x) => x.c);
}

// Estado inicial del selector (claves de chip por comida) a partir de lo guardado (ids de alimento).
export function seleccionInicial(chips, prefs) {
  const porId = new Map(chips.filter((c) => c.id).map((c) => [c.id, c.key]));
  const pc = porComidaDe(prefs);
  const out = {};
  for (const id of IDS_COMIDA_PLAN) out[id] = new Set([...(pc[id] || [])].map((x) => porId.get(x)).filter(Boolean));
  return out;
}

// Guarda el borrador: convierte cortes y productos elegidos en alimentos propios y devuelve prefs con `porComida` (ids).
// Mantiene el resto de las prefs (selección global, frecuencia y excluidos).
export async function guardarSeleccion(api, chips, borrador, prefsActuales = {}) {
  const porKey = new Map(chips.map((c) => [c.key, c]));
  const ids = new Map(); // key -> id (cada corte o producto se guarda una sola vez)
  const idDe = async (key) => {
    if (ids.has(key)) return ids.get(key);
    const c = porKey.get(key);
    if (!c) return null;
    let id = c.id;
    if (!id) {
      const food = c.fuente === 'corte' ? await asegurarCorte(api, c.corte) : await asegurarPropio(api, c.producto);
      id = food.id;
    }
    ids.set(key, id);
    return id;
  };
  const porComida = {};
  for (const comida of IDS_COMIDA_PLAN) {
    const lista = [];
    for (const key of borrador[comida] || []) { const id = await idDe(key); if (id && !lista.includes(id)) lista.push(id); }
    if (lista.length) porComida[comida] = lista.slice(0, MAX_POR_COMIDA);
  }
  const { porComida: _viejo, ...resto } = prefsActuales || {};
  return { seleccion: {}, frecuencia: {}, excluidos: [], ...resto, ...(Object.keys(porComida).length ? { porComida } : {}) };
}

// Selección inicial sugerida (alimentos comunes y baratos en Chile) por comida; solo ids que existan en el catálogo.
const SUGERIDOS_COMIDA = {
  desayuno: ['huevo-entero', 'yogur-griego-natural', 'avena', 'marraqueta', 'platano', 'palta-hass', 'leche-semidescremada'],
  almuerzo: ['pechuga-de-pollo-sin-piel', 'posta-rosada', 'merluza', 'carne-molida-de-vacuno-10-grasa', 'lentejas', 'arroz-blanco', 'papa', 'fideos-secos', 'tomate', 'lechuga', 'brocoli', 'zanahoria'],
  once: ['marraqueta', 'pan-de-molde-integral', 'queso-fresco', 'palta-hass', 'yogur-natural', 'manzana', 'huevo-entero'],
  cena: ['pechuga-de-pollo-sin-piel', 'salmon', 'merluza', 'huevo-entero', 'arroz-blanco', 'papa', 'brocoli', 'zapallo-italiano', 'tomate', 'lechuga'],
  snack: ['yogur-natural', 'manzana', 'platano', 'nueces', 'queso-cottage'],
};
export function sugerirPorComida(catalogo) {
  const mapa = mapaCatalogo(catalogo);
  const out = {};
  for (const [c, ids] of Object.entries(SUGERIDOS_COMIDA)) out[c] = ids.filter((id) => alimentoValido(mapa.get(id)));
  return out;
}

export const NOMBRE_COMIDA = Object.fromEntries(COMIDAS_PLAN);
// "3 alimentos elegidos" / "Sin elegir".
export const textoCuenta = (n) => (n ? `${n} ${n === 1 ? 'elegido' : 'elegidos'}` : 'Sin elegir');
