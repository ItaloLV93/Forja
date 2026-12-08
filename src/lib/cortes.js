// Cortes genéricos de carnes, aves, pescados, mariscos y huevos (data/cortes_cl.json). Módulo puro: el fetch se inyecta.
//
// No son productos de tienda: no tienen marca, envase ni precio. Cada corte aparece como dos entradas distintas, "crudo" y "cocido"
// (valores por 100 g de USDA SR Legacy, vía la base abierta tempo-food-db, CC-BY-4.0, TempoLife). Cada entrada se guarda como
// alimento propio (id `c-…`, origen `corte`) y, si es cruda, usa los rendimientos de yields.js para pesar cocido y convertir a crudo.
//
// Formato del JSON: { v: 1, fecha, fuente, cols: [...], items: [ [nombre, grupo, kcal, prot, carb, grasa, estado, nota], ... ] }
import { norm } from './search.js';
import { estadoValido } from './estado.js';
import { crearIndice, buscarEnIndice } from './productos.js';

export const URL_CORTES = new URL('../../data/cortes_cl.json', import.meta.url);
export const LIMITE_CORTES = 24;
export const TITULO_SECCION = 'Carnes, aves y pescados';
export const TITULO_EMBUTIDOS = 'Embutidos y fiambres';
export const LEYENDA_FUENTE = 'Valores de referencia USDA SR Legacy; el corte chileno puede variar.';
export const TIENDA_CORTE = 'USDA SR Legacy';
export const NOTA_COCIDO = 'Cocido: asado, hervido o a la plancha, sin aceite agregado.';

// Orden de las secciones: vacuno, cerdo y cordero, aves, pescados, mariscos, huevos y, al final, embutidos y fiambres.
export const GRUPOS = ['vacuno', 'cerdo', 'cordero', 'ave', 'pescado', 'marisco', 'huevo', 'embutidos'];
export const NOMBRE_GRUPO = { vacuno: 'Vacuno', cerdo: 'Cerdo', cordero: 'Cordero', ave: 'Aves', pescado: 'Pescados', marisco: 'Mariscos', huevo: 'Huevos', embutidos: 'Embutidos' };
// Categoría de alimento (yields.js) de cada grupo. El cordero usa los factores de las carnes rojas (vacuno).
export const CATEGORIA_DE_GRUPO = { vacuno: 'vacuno', cerdo: 'cerdo', cordero: 'vacuno', ave: 'ave', pescado: 'pescado', marisco: 'marisco', huevo: 'huevo', embutidos: 'cerdo' };
const SECCION_DE_GRUPO = { vacuno: 'carniceria', cerdo: 'carniceria', cordero: 'carniceria', ave: 'carniceria', pescado: 'pescaderia', marisco: 'pescaderia', huevo: 'almacen', embutidos: 'carniceria' };
const texto = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const numOk = (n) => typeof n === 'number' && Number.isFinite(n);

// Sinónimos y alias chilenos (clave: nombre del corte sin tildes). Se indexan para la búsqueda y se guardan como `sinonimos`
// del alimento propio. "guachalomo", "tapa pecho", "chancho", "gambas", "jibia"…
const ALIAS_GRUPO = { vacuno: 'carne de vacuno res', cerdo: 'chancho carne de cerdo', cordero: 'carne de cordero', ave: 'ave', pescado: 'pescado', marisco: 'marisco', huevo: 'huevos', embutidos: 'embutido fiambre' };
const ALIAS = {
  'huachalomo': 'guachalomo guachalomo huachalomo',
  'tapapecho': 'tapa pecho',
  'tapabarriga': 'tapa barriga',
  'punta ganso': 'punta de ganso',
  'punta picana': 'picana punta de picana',
  'lomo vetado': 'ribeye entrecot entrecote',
  'lomo liso': 'lomo liso new york',
  'filete': 'lomo fino filete de vacuno',
  'posta negra': 'posta negra',
  'posta rosada': 'posta rosada',
  'sobrecostilla': 'sobre costilla',
  'entrana': 'entrana skirt',
  'malaya': 'malaya flank',
  'osobuco': 'osso buco ossobuco',
  'carne molida 5% grasa': 'molida picada',
  'carne molida 7% grasa': 'molida picada',
  'carne molida 10% grasa': 'molida picada',
  'carne molida 15% grasa': 'molida picada',
  'higado de vacuno': 'higado',
  'ternera pierna': 'ternera vitela',
  'cerdo costillar': 'costillas costilla',
  'cerdo panceta': 'tocino bacon',
  'cerdo pulpa (pierna)': 'pulpa pierna',
  'cerdo plateada (paleta)': 'paleta',
  'cerdo molido': 'molida picada',
  'cordero costillar': 'costillas costilla',
  'cordero molido': 'molida picada',
  'pollo pechuga sin piel': 'pechuga filete de pollo',
  'pollo pechuga con piel': 'pechuga',
  'pollo trutro entero sin piel': 'trutro',
  'pollo trutro entero con piel': 'trutro',
  'pollo muslo sin piel': 'trutro largo',
  'pollo muslo con piel': 'trutro largo',
  'pollo pierna (trutro corto) sin piel': 'trutro corto pierna',
  'pollo pierna (trutro corto) con piel': 'trutro corto pierna',
  'pollo alitas con piel': 'alas alitas',
  'pavo pechuga sin piel': 'pavo pechuga',
  'pavo trutro sin piel': 'pavo trutro muslo',
  'pavo molido 7% grasa': 'molido picada',
  'pavo molido 15% grasa': 'molido picada',
  'salmon atlantico (cultivo)': 'salmon',
  'salmon coho (cultivo)': 'salmon',
  'merluza negra (lingcod)': 'bacalao de profundidad',
  'albacora (pez espada)': 'pez espada',
  'atun fresco': 'atun',
  'anchoveta (anchoa)': 'anchoa',
  'cojinova / blanquillo (pescado blanco)': 'cojinova blanquillo pescado blanco',
  'trucha arcoiris (cultivo)': 'trucha',
  'huevas de pescado': 'huevas',
  'loco': 'locos abulon',
  'machas y almejas': 'machas almejas',
  'chorito (mejillon)': 'choritos mejillones',
  'calamar': 'jibia calamares',
  'camaron': 'camarones gambas langostino',
  'pulpo': 'pulpos',
  'jaiba': 'jaibas cangrejo',
  'centolla': 'centollas cangrejo',
  'pancora / jaiba dungeness': 'pancora jaiba cangrejo',
  'ostion': 'ostiones',
  'ostra': 'ostras',
  'caracol': 'caracoles',
  'langosta': 'langostas',
  'huevo entero': 'huevo de gallina',
  'clara de huevo': 'claras',
  'yema de huevo': 'yemas',
  'huevo de codorniz': 'codorniz',
  'jamon cocido': 'jamon de cerdo jamon cocido',
  'jamon de pavo': 'jamon pavo',
  'pechuga de pavo fileteada': 'pechuga de pavo pavo fileteado fiambre de pavo',
  'pollo fileteado': 'pechuga de pollo fileteada fiambre de pollo',
  'vienesa': 'vienesas salchicha salchichas hot dog frankfurter',
  'mortadela': 'mortadelas bologna',
  'salame': 'salami salames',
  'pate': 'pates pate de higado',
  'tocino ahumado': 'tocino panceta ahumada bacon',
  'chorizo': 'chorizos chorizo parrillero',
  'longaniza': 'longanizas',
};
export function aliasDe(nombre, grupo) {
  const a = [ALIAS_GRUPO[grupo] || '', ALIAS[norm(nombre)] || ''].join(' ');
  return [...new Set(norm(a).split(' ').filter(Boolean))].join(' ');
}

export const claveCorte = (c) => ['corte', norm(c.nombre), c.estado].join('|');

// ---- datos ----
export function expandirCortes(json) {
  if (!json || json.v !== 1 || !Array.isArray(json.items)) return [];
  const cols = Array.isArray(json.cols) && json.cols.length ? json.cols : ['nombre', 'grupo', 'kcal', 'prot', 'carb', 'grasa', 'estado', 'nota'];
  const ix = (n) => cols.indexOf(n);
  const out = [];
  for (const r of json.items) {
    if (!Array.isArray(r)) continue;
    const v = (n) => (ix(n) >= 0 ? r[ix(n)] : undefined);
    const nombre = texto(v('nombre'), 80);
    const grupo = v('grupo');
    const estado = estadoValido(v('estado'));
    const [k, p, c, g] = ['kcal', 'prot', 'carb', 'grasa'].map(v);
    if (!nombre || !GRUPOS.includes(grupo) || !estado || ![k, p, c, g].every(numOk) || k < 0 || k > 900 || [p, c, g].some((x) => x < 0 || x > 100)) continue;
    const corte = {
      nombre, grupo, estado, per100: { k, p, c, g }, nota: texto(v('nota'), 120), categoria: CATEGORIA_DE_GRUPO[grupo], marca: null, contenido: '', liquido: false,
      alias: aliasDe(nombre, grupo),
    };
    corte.clave = claveCorte(corte);
    corte.orden = GRUPOS.indexOf(grupo) * 1000 + out.length; // vacuno, cerdo/cordero, aves, pescados, mariscos, huevos
    out.push(corte);
  }
  return out;
}

export const crearIndiceCortes = (cortes) => crearIndice(cortes);
export const buscarEnCortes = (indice, consulta, limite = LIMITE_CORTES) => buscarEnIndice(indice, consulta, limite, { depurar: true });

let cargado = null;
export function cargarCortes({ fetchFn = (typeof fetch === 'function' ? fetch : null), url = URL_CORTES } = {}) {
  if (!cargado) {
    cargado = (async () => {
      if (!fetchFn) throw new Error('Sin fetch');
      const r = await fetchFn(url);
      if (!r || !r.ok) throw new Error('No se pudo cargar el catálogo de cortes');
      return crearIndiceCortes(expandirCortes(await r.json()));
    })();
    cargado.catch(() => { cargado = null; });
  }
  return cargado;
}
export const olvidarCortes = () => { cargado = null; };

// Nunca lanza: [] si no se pudo cargar.
export async function buscarCortes(consulta, opts = {}) {
  try {
    return buscarEnCortes(await cargarCortes(opts), consulta, opts.limite);
  } catch { return []; }
}

// ---- conversión y guardado como alimento propio ----
// Porción típica: carnes, aves y pescados 120 g; mariscos 100 g; embutidos y fiambres 40 g; huevos por pieza (sin cáscara).
const PIEZA_HUEVO = { 'huevo entero': ['1 huevo mediano', 50], 'clara de huevo': ['1 clara', 33], 'yema de huevo': ['1 yema', 17], 'huevo de codorniz': ['1 huevo de codorniz', 10] };
export function porcionesDeCorte(c) {
  const pz = PIEZA_HUEVO[norm(c.nombre)];
  if (pz) return [{ nombre: pz[0], g: pz[1], estado: c.estado }];
  const g = c.grupo === 'marisco' ? 100 : c.grupo === 'embutidos' ? 40 : 120;
  return [{ nombre: `1 porción (${g} g)`, g, estado: c.estado }];
}

// Un corte crudo se cocina (rendimientos de yields.js por categoría y método); uno cocido se registra tal cual.
export function alimentoDesdeCorte(c) {
  return {
    nombre: c.nombre, marca: null, categoria: c.categoria, grupo: c.grupo, per100: { ...c.per100 }, listo: c.estado !== 'crudo', rend: null, estado: c.estado,
    seccion_compra: SECCION_DE_GRUPO[c.grupo] || 'almacen', origen: 'corte', contenido: '', liquido: false, tienda: TIENDA_CORTE, url: null,
    nota: c.nota, sinonimos: c.alias ? c.alias.split(' ') : [], porciones: porcionesDeCorte(c),
  };
}

// ¿Ya existe este corte (mismo nombre y estado) como alimento propio?
export const buscarPropioCorte = (foods, c) => (foods || []).find((f) => typeof f.id === 'string' && f.id.startsWith('c-') && f.origen === 'corte'
  && claveCorte({ nombre: f.nombre, estado: f.estado }) === c.clave) || null;

export async function asegurarCorte(api, corte) {
  const existente = buscarPropioCorte((await api.foods.catalog()) || [], corte);
  if (existente) return existente;
  return api.foods.createCustom(alimentoDesdeCorte(corte));
}

// Texto de la nota del corte equivalente (para el detalle y la edición). '' si el alimento no es un corte.
export function textoNotaCorte(food) {
  if (!food || food.origen !== 'corte') return '';
  const eq = food.nota ? `Corte USDA equivalente: ${food.nota}.` : '';
  return [eq, food.estado === 'cocido' ? NOTA_COCIDO : ''].filter(Boolean).join(' ');
}
