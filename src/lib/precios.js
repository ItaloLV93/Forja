// Precios referenciales para la lista de compras (módulo puro: el fetch se inyecta).
//
// Los precios NO se escriben a mano ni aparecen al buscar o agregar alimentos: solo se usan para estimar la lista de compras.
// Salen de data/precios_cl.json, una lista de filas:
//   { k: clave, n: nombre, clp: precio en pesos, u: 'kg' | 'l' | 'un', q: nota del producto, f: tienda, url, fecha: 'aaaa-mm-dd', g?: gramos netos de cada unidad }
// `clp` es el precio por kilo (u = 'kg'), por litro (u = 'l') o por unidad (u = 'un'; `g` son los gramos que trae la unidad, si se sabe:
// una lata de atún de 140 g, un frasco de creatina de 330 g; en frascos de cápsulas el número va en `q`: "Frasco 120 capsulas").
//
// ---- Mapeo alimento -> clave de precio ----
// `clavePrecio(food)` recorre REGLAS_PRECIO en orden y devuelve la primera clave cuya expresión calce con el nombre del alimento
// (sin tildes ni mayúsculas) y cuya categoría esté permitida. Así sirven igual los alimentos del catálogo ("Pechuga de pollo sin piel"),
// los cortes ("Pollo pechuga sin piel", "Posta negra") y los productos del mercado ("Pasta Spaghetti N°5" -> fideos).
// Si ninguna regla calza, el alimento queda sin precio (la lista lo muestra sin estimado y el total pasa a "parcial").
// Platos preparados, snacks y bebidas nunca tienen precio. Algunas claves son aproximaciones y se dice en la nota de la fila
// (p. ej. la leche semidescremada usa el precio de la leche entera).
import { norm } from './search.js';

export const URL_PRECIOS = new URL('../../data/precios_cl.json', import.meta.url);
export const UNIDADES_PRECIO = ['kg', 'l', 'un'];
const MAX_CLP = 2000000;
const SIN_PRECIO = new Set(['preparacion', 'snack', 'bebida']);

const texto = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const fechaOk = (f) => typeof f === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(f) && !Number.isNaN(Date.parse(f));

// Valida y normaliza el JSON. Devuelve { filas, errores }: las filas inválidas se descartan y se describen en `errores`.
export function validarPrecios(json) {
  const filas = [];
  const errores = [];
  if (!Array.isArray(json)) return { filas, errores: ['El archivo de precios debe ser una lista.'] };
  const vistas = new Set();
  json.forEach((r, i) => {
    const mal = (m) => errores.push(`Fila ${i + 1}${r && r.k ? ` (${r.k})` : ''}: ${m}`);
    if (!r || typeof r !== 'object' || Array.isArray(r)) return mal('no es un objeto');
    if (typeof r.k !== 'string' || !/^[a-z0-9_]{1,40}$/.test(r.k)) return mal('clave k no válida');
    if (vistas.has(r.k)) return mal('clave repetida');
    if (!texto(r.n, 80)) return mal('falta el nombre n');
    if (typeof r.clp !== 'number' || !Number.isFinite(r.clp) || r.clp <= 0 || r.clp > MAX_CLP) return mal('clp debe ser un número mayor que 0');
    if (!UNIDADES_PRECIO.includes(r.u)) return mal(`u debe ser ${UNIDADES_PRECIO.join(', ')}`);
    if (typeof r.f !== 'string' || !texto(r.f, 30)) return mal('falta la tienda f');
    if (!fechaOk(r.fecha)) return mal('fecha debe ser aaaa-mm-dd');
    if (r.g !== undefined && (typeof r.g !== 'number' || !(r.g > 0) || r.g > 100000)) return mal('g debe ser un número mayor que 0');
    if (r.url !== undefined && r.url !== null && !(typeof r.url === 'string' && /^https:\/\//.test(r.url) && r.url.length <= 300)) return mal('url debe empezar con https://');
    vistas.add(r.k);
    const fila = { k: r.k, n: texto(r.n, 80), clp: Math.round(r.clp), u: r.u, q: texto(r.q, 200), f: texto(r.f, 30), url: r.url || null, fecha: r.fecha };
    if (r.g !== undefined) fila.g = r.g;
    if (r.f === 'ejemplo' || r.ejemplo === true) fila.ejemplo = true;
    filas.push(fila);
  });
  return { filas, errores };
}

// Mapa clave -> fila.
export function expandirPrecios(json) {
  return new Map(validarPrecios(json).filas.map((f) => [f.k, f]));
}

let cargado = null;
export function cargarPrecios({ fetchFn = (typeof fetch === 'function' ? fetch : null), url = URL_PRECIOS } = {}) {
  if (!cargado) {
    cargado = (async () => {
      if (!fetchFn) throw new Error('Sin fetch');
      const r = await fetchFn(url);
      if (!r || !r.ok) throw new Error('No se pudo cargar los precios');
      return expandirPrecios(await r.json());
    })();
    cargado.catch(() => { cargado = null; });
  }
  return cargado;
}
export const olvidarPrecios = () => { cargado = null; };
// Nunca lanza: mapa vacío si no se pudo cargar (la lista se muestra sin estimado).
export async function precios(opts = {}) { try { return await cargarPrecios(opts); } catch { return new Map(); } }

// ---- reglas de mapeo ----
// [expresión sobre el nombre sin tildes, clave de precio]. Orden: de lo más específico a lo más general.
export const REGLAS_PRECIO = [
  // embutidos y fiambres (antes que las aves: "pechuga de pavo fileteada" es fiambre, no filete fresco)
  [/pechuga.*pavo.*(filetead|laminad)|fiambre.*pavo/, 'pechuga_pavo_fiambre'],
  [/^jamon.*pavo|pavo.*jamon/, 'jamon_pavo'],
  [/^jamon( |$)(?!serrano|crudo|iberico)/, 'jamon_cocido'],
  [/^vienesas?|^salchicha/, 'vienesas'],
  [/^longaniza/, 'longaniza'],
  [/^chorizo/, 'chorizo'],
  [/^mortadela/, 'mortadela'],
  [/^pate( |$)/, 'pate'],
  [/^tocino/, 'tocino'],
  // aves
  [/pechuga.*pavo|pavo.*pechuga/, 'pavo_pechuga'],
  [/pechuga.*pollo|pollo.*pechuga|^pechuga/, 'pechuga_pollo'],
  [/trutro|muslo|pierna.*pollo|pollo.*pierna|contramuslo/, 'trutro_pollo'],
  [/^pollo( entero| asado)?( con piel| sin piel)?$/, 'pollo_entero'],
  // vacuno
  [/molid[ao].*(vacuno|carne)|carne.*molid[ao]/, 'carne_molida'],
  [/posta negra/, 'posta_negra'],
  [/posta rosada/, 'posta_rosada'],
  [/plateada/, 'plateada'],
  [/lomo vetado|ribeye|entrecot/, 'lomo_vetado'],
  [/^filete( de vacuno)?$|lomo fino/, 'filete'],
  [/tapapecho|tapa pecho/, 'tapapecho'],
  [/huachalomo|guachalomo/, 'huachalomo'],
  [/osobuco|osso buco/, 'osobuco'],
  // cerdo
  [/cerdo.*(pulpa|pierna)|(pulpa|pierna).*cerdo/, 'cerdo_pulpa'],
  [/cerdo.*(lomo|filete)|(lomo|filete).*cerdo/, 'cerdo_lomo'],
  [/costillar.*cerdo|cerdo.*costillar/, 'costillar_cerdo'],
  // pescados y mariscos
  [/atun.*(lata|agua|lomito)|(lata|lomito).*atun|^atun en/, 'atun_agua'],
  [/^salmon/, 'salmon_filete'],
  [/^merluza( austral)?( filete)?$|^merluza filete/, 'merluza_filete'],
  [/^reineta/, 'reineta_filete'],
  [/^congrio/, 'congrio_filete'],
  [/chorit|mejillon/, 'choritos'],
  [/macha|almeja/, 'machas'],
  [/camaron|langostino|gamba/, 'camarones'],
  [/calamar|jibia/, 'calamar'],
  [/^pulpo/, 'pulpo'],
  // huevos y lácteos
  [/^huevos?( entero| de gallina)?$|^huevos? (extra|grande|blanco|color)/, 'huevo_unidad'],
  [/yogur.*prote|prote.*yogur/, 'yogur_proteina'],
  [/^yogur|^yogurt|^yoghurt/, 'yogur_natural'],
  [/queso fresco|^queso cottage|^queso$/, 'queso_fresco'],
  [/queso (gauda|gouda|chanco|cheddar|mozzarella)/, 'queso_gauda'],
  [/queso mantecoso/, 'queso_mantecoso'],
  [/^mantequilla( con sal| sin sal)?$/, 'mantequilla'],
  [/^leche (entera|semidescremada|descremada|sin lactosa)|^leche$/, 'leche_entera'],
  // granos, panes y legumbres
  [/^arroz/, 'arroz_g1'],
  [/^(fideos|pasta|spag+h?etti|spaguetti|espirales|tallar|rigati|rigatoni|macarron)|^fideos/, 'fideos'],
  [/^avena/, 'avena'],
  [/^harina (de trigo|sin polvos|blanca|integral)|^harina$/, 'harina'],
  [/^quinoa|^quinua/, 'quinoa'],
  [/pan (de )?molde/, 'pan_molde_integral'],
  [/marraqueta|pan frances/, 'pan_marraqueta'],
  [/hallulla/, 'pan_hallulla'],
  [/^lentejas/, 'lentejas'],
  [/^garbanzos/, 'garbanzos'],
  [/^porotos/, 'porotos'],
  // verduras y frutas
  [/^papas?( |$)(?!fritas)/, 'papas'],
  [/^camote|^batata/, 'camote'],
  [/^palta/, 'palta_hass'],
  [/^platano|^banana/, 'platano'],
  [/^manzana/, 'manzana'],
  [/^naranja/, 'naranja'],
  [/^frutilla/, 'frutillas'],
  [/^arandano/, 'arandanos'],
  [/^uva/, 'uvas'],
  [/^tomate(?! (en )?(lata|salsa))/, 'tomate'],
  [/^lechuga/, 'lechuga'],
  [/^zanahoria/, 'zanahoria'],
  [/^cebolla/, 'cebolla'],
  [/^zapallo italiano/, 'zapallo_italiano'],
  [/^brocoli/, 'brocoli'],
  [/^espinaca/, 'espinaca'],
  [/^pepino/, 'pepino'],
  [/^pimenton verde|^pimiento verde/, 'pimenton_verde'],
  [/^pimenton|^pimiento/, 'pimenton'],
  [/^champin/, 'champinones'],
  // grasas y despensa
  [/aceite de oliva/, 'aceite_oliva'],
  [/aceite de maravilla/, 'aceite_maravilla'],
  [/^aceite/, 'aceite_vegetal'],
  [/mantequilla de mani|pasta de mani/, 'mantequilla_mani'],
  [/^almendras/, 'almendras'],
  [/^nueces?( |$)/, 'nueces'],
  [/^mani( |$)/, 'mani'],
  [/chia/, 'chia'],
  [/^miel/, 'miel'],
  [/^azucar/, 'azucar'],
  // suplementos y vitaminas
  [/creatin/, 'creatina'],
  [/whey|^proteina.*(polvo|aislada|concentrada)|^proteina whey/, 'whey'],
  [/omega ?3/, 'omega3'],
  [/multivit/, 'multivitaminico'],
  [/colageno/, 'colageno'],
];

// Clave de precio de un alimento (o de un nombre suelto), o null.
export function clavePrecio(food) {
  const f = typeof food === 'string' ? { nombre: food } : food;
  if (!f || !f.nombre) return null;
  if (SIN_PRECIO.has(f.categoria)) return null;
  const n = norm(f.nombre);
  for (const [re, k] of REGLAS_PRECIO) if (re.test(n)) return k;
  return null;
}

// Fila de precio de un alimento o null. `mapa` = Map clave -> fila (expandirPrecios).
export function precioDe(food, mapa) {
  const k = clavePrecio(food);
  return k && mapa && mapa.get ? mapa.get(k) || null : null;
}

// Fecha más reciente de los precios y tiendas (para el aviso "Precios referenciales de …").
export function resumenPrecios(mapa) {
  const filas = mapa && mapa.values ? [...mapa.values()] : [];
  if (!filas.length) return { fecha: null, tiendas: [], ejemplo: false };
  const fecha = filas.map((f) => f.fecha).sort().pop();
  const cuenta = new Map();
  for (const f of filas) cuenta.set(f.f, (cuenta.get(f.f) || 0) + 1);
  const tiendas = [...cuenta.keys()].sort((a, b) => cuenta.get(b) - cuenta.get(a) || (a < b ? -1 : 1));
  return { fecha, tiendas, ejemplo: filas.every((f) => f.ejemplo) };
}
export function textoAvisoPrecios(mapa, fmtFecha = (f) => f) {
  const r = resumenPrecios(mapa);
  if (!r.fecha) return 'Sin precios referenciales disponibles: la lista se muestra sin estimado.';
  const tiendas = r.tiendas.length > 1 ? `${r.tiendas[0]} y otras tiendas` : r.tiendas[0];
  return `Precios referenciales de ${fmtFecha(r.fecha)} (${tiendas}); pueden variar.`;
}
