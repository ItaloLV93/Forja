// Catálogo de productos del mercado chileno (data/productos_cl.json) y su índice de búsqueda. Módulo puro: el fetch se inyecta.
//
// Formato del JSON (compacto):
//   { v: 2, fecha, cols: [...nombres], items: [ fila, ... ] }
//   fila = [nombre, marca, contenido, kcal, prot, carb, grasa, porcion, liquido, tienda, url, estado, nota?]
//   Las columnas se leen por nombre desde `cols` (v1 no tenía `estado`: se acepta igual, con estado vacío).
//   - kcal/prot/carb/grasa: por 100 g (o por 100 ml si liquido = 1)
//   - porcion: g o ml de una porción (o null); contenido: texto del envase ("400 g", "1 L", "")
//   - tienda: de qué ficha salieron los datos ("Jumbo", "All Nutrition", "Open Food Facts"); url: ficha
//     ("~" = https://www.jumbo.cl/, "@" = https://world.openfoodfacts.org/, "^" = https://allnutrition.cl/)
//   - estado: "crudo" (seco o sin cocer, como viene en el paquete), "cocido" (listo para comer) o "" (no aplica)
// Los datos son copiados de fichas de tienda u Open Food Facts: se muestran con la leyenda "verifica tu envase".
import { norm } from './search.js';
import { parsearConsulta, estadoValido } from './estado.js';

export const URL_PRODUCTOS = new URL('../../data/productos_cl.json', import.meta.url);
export const LIMITE = 15;
export const MAX_CONTENIDO = 24;
const PREFIJOS_URL = { '~': 'https://www.jumbo.cl/', '@': 'https://world.openfoodfacts.org/', '^': 'https://allnutrition.cl/' };
const COLS_V1 = ['nombre', 'marca', 'contenido', 'kcal', 'prot', 'carb', 'grasa', 'porcion', 'liquido', 'tienda', 'url', 'nota'];
const numOk = (n) => typeof n === 'number' && Number.isFinite(n);
const texto = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

// ---- datos ----
export function expandir(json) {
  if (!json || (json.v !== 1 && json.v !== 2) || !Array.isArray(json.items)) return [];
  const cols = Array.isArray(json.cols) && json.cols.length ? json.cols : COLS_V1;
  const ix = (n) => cols.indexOf(n);
  const I = Object.fromEntries(COLS_V1.concat('estado').map((n) => [n, ix(n)]));
  const out = [];
  for (const r of json.items) {
    if (!Array.isArray(r)) continue;
    const v = (n) => (I[n] >= 0 ? r[I[n]] : undefined);
    const [nombre, marca, contenido, k, p, c, g, por, liq, tienda, url, nota, estado] = ['nombre', 'marca', 'contenido', 'kcal', 'prot', 'carb', 'grasa', 'porcion', 'liquido', 'tienda', 'url', 'nota', 'estado'].map(v);
    const nom = texto(nombre, 80);
    if (!nom || ![k, p, c, g].every(numOk) || k < 0 || k > 900 || [p, c, g].some((x) => x < 0 || x > 100)) continue;
    const u = typeof url === 'string' ? (PREFIJOS_URL[url[0]] ? PREFIJOS_URL[url[0]] + url.slice(1) : url) : null;
    const prod = {
      nombre: nom, marca: texto(marca, 40) || null, contenido: texto(contenido, MAX_CONTENIDO), per100: { k, p, c, g },
      porcion: numOk(por) && por > 0 ? por : null, liquido: liq === 1 || liq === true, tienda: texto(tienda, 30) || null,
      url: u && /^https:\/\//.test(u) && u.length <= 200 ? u : null, estado: estadoValido(estado), nota: nota ? texto(nota, 200) : null,
    };
    prod.clave = claveProducto(prod);
    out.push(prod);
  }
  return out;
}

// Identidad de un producto: marca + nombre + contenido, sin mayúsculas ni tildes. Sirve para no duplicar al guardarlo.
export const claveProducto = (p) => [p.marca, p.nombre, p.contenido].map((x) => norm(x)).join('|');

let cargado = null;
// Carga perezosa: una sola petición y caché en memoria. Si falla, la próxima búsqueda reintenta.
export function cargarProductos({ fetchFn = (typeof fetch === 'function' ? fetch : null), url = URL_PRODUCTOS } = {}) {
  if (!cargado) {
    cargado = (async () => {
      if (!fetchFn) throw new Error('Sin fetch');
      const r = await fetchFn(url);
      if (!r || !r.ok) throw new Error('No se pudo cargar el catálogo de productos');
      return crearIndice(expandir(await r.json()));
    })();
    cargado.catch(() => { cargado = null; });
  }
  return cargado;
}
export const olvidarProductos = () => { cargado = null; };

// ---- índice y búsqueda ----
const palabras = (s) => norm(s).split(/[^a-z0-9]+/).filter(Boolean);

// Distancia Damerau-Levenshtein (transposición adyacente = 1); sale antes si supera `max`.
export function distancia(a, b, max = 9) {
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > max) return max + 1;
  let prev2 = new Array(lb + 1).fill(0);
  let prev = Array.from({ length: lb + 1 }, (_, j) => j);
  let cur = new Array(lb + 1).fill(0);
  for (let i = 1; i <= la; i++) {
    cur[0] = i;
    let min = i;
    for (let j = 1; j <= lb; j++) {
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v;
      if (v < min) min = v;
    }
    if (min > max) return max + 1;
    [prev2, prev, cur] = [prev, cur, prev2];
  }
  return prev[lb];
}

// Palabras que la gente busca aunque no estén en el nombre del envase: "proteina whey" debe hallar "100% Whey Gold Standard".
const SINONIMOS = [[/\b(whey|isolate|isolada|plant protein|vegan matrix|caseina)\b/, 'proteina suplemento']];
const extras = (p) => { const n = norm(p.nombre); return SINONIMOS.filter(([re]) => re.test(n)).map(([, t]) => t).join(' '); };

export function crearIndice(productos) {
  return productos.map((p) => ({ p, w: [...new Set(palabras(`${p.nombre} ${p.marca || ''} ${p.contenido} ${p.alias || ''} ${extras(p)}`))] }));
}

// Nivel de coincidencia de una palabra de la consulta con una palabra del producto:
// 1 igual, 2 prefijo / plural / contenida, 3 con errores de tipeo, 0 nada.
function nivel(q, w) {
  if (q === w) return 1;
  if (q.length >= 2 && w.startsWith(q)) return 2;
  if (q.length >= 4 && w.length >= 4 && q.startsWith(w) && q.length - w.length <= 3) return 2; // espirales -> espiral
  if (q.length >= 4 && w.includes(q)) return 2;
  if (q.length >= 4) {
    const max = q.length >= 8 ? 2 : 1;
    if (distancia(q, w, max) <= max) return 3;
    if (w.length > q.length && distancia(q, w.slice(0, q.length), max) <= max) return 3;
    const sing = q.replace(/(es|s)$/, ''); // plural con error: "espriales" -> "espiral"
    if (sing !== q && sing.length >= 4 && distancia(sing, w, 1) <= 1) return 3;
  }
  return 0;
}

// Todas las palabras deben calzar (en cualquier orden). Primero los que calzan sin errores de tipeo; luego los aproximados.
// Una palabra de estado ("crudo", "cocido", "seco") filtra por estado; si el filtro no deja nada, se busca el texto tal cual.
export function buscarEnIndice(indice, consulta, limite = LIMITE, { depurar = false } = {}) {
  if (!Array.isArray(indice)) return [];
  const { texto, estado } = parsearConsulta(consulta);
  if (estado) {
    const filtrado = indice.filter((it) => it.p.estado === estado);
    const r = texto ? buscarTexto(filtrado, texto, limite, depurar) : filtrado.slice(0, limite).map((it) => it.p);
    if (r.length) return r;
  }
  return buscarTexto(indice, consulta, limite, depurar);
}

// depurar: si hay coincidencias sin errores de tipeo, no se mezclan las aproximadas ("locos" no debe traer "lomo").
function buscarTexto(indice, consulta, limite, depurar = false) {
  const qs = palabras(consulta);
  if (!qs.length) return [];
  const hits = [];
  indice.forEach((it, idx) => {
    let suma = 0;
    let peor = 1;
    for (const q of qs) {
      let mejor = 0;
      for (const w of it.w) {
        const l = nivel(q, w);
        if (l && (!mejor || l < mejor)) mejor = l;
        if (mejor === 1) break;
      }
      if (!mejor) return;
      suma += mejor;
      if (mejor > peor) peor = mejor;
    }
    hits.push({ p: it.p, idx, aprox: peor === 3 ? 1 : 0, suma });
  });
  hits.sort((a, b) => a.aprox - b.aprox || (a.p.orden || 0) - (b.p.orden || 0) || a.suma - b.suma || a.p.nombre.length - b.p.nombre.length || a.idx - b.idx);
  const util = depurar && hits.length && hits[0].aprox === 0 ? hits.filter((h) => h.aprox === 0) : hits;
  return util.slice(0, limite).map((h) => h.p);
}

// Busca en el catálogo (lo carga la primera vez). Nunca lanza: [] si no se pudo cargar.
export async function buscarProductos(consulta, opts = {}) {
  try {
    const indice = await cargarProductos(opts);
    return buscarEnIndice(indice, consulta, opts.limite);
  } catch { return []; }
}

// ---- conversión y guardado como alimento propio ----
const SECCION = { lacteo: 'lacteos', bebida: 'bebidas', pan: 'panaderia', pescado: 'pescaderia', marisco: 'pescaderia', vacuno: 'carniceria', ave: 'carniceria', cerdo: 'carniceria', fruta: 'feria', verdura: 'feria' };
const REGLAS = [
  ['bebida', /\b(bebida|jugo|nectar|gaseosa|cerveza|vino|energetica|isotonic[ao]|agua|te helado|infusion)\b/],
  ['lacteo', /\b(queso|leche|yoghurt|yogurt|yogur|crema|quesillo|ricota|kefir|manjar)\b/],
  ['pan', /\b(pan|marraqueta|hallulla|tortilla|pita)\b/],
  ['cereal', /\b(cereal|avena|arroz|fideos|spag+h?etti|spaguetti|espirales|tallarin(es)?|pasta|harina|granola|quinoa|rigati|rigatoni|fusilli|caracol(es)?|mariposas|lasana|ravioli|cous ?cous|semola|almidon)\b/],
  ['legumbre', /\b(lentejas?|garbanzos?|porotos?|arvejas?|frijoles?|proteina vegetal de soya)\b/],
  ['pescado', /\b(atun|salmon|jurel|merluza|reineta|trucha|sardinas?|choritos?|machas|camarones?)\b/],
  ['huevo', /\b(huevos?)\b/],
  ['ave', /\b(pollo|pavo|pechuga|filetillos|nuggets?)\b/],
  ['cerdo', /\b(cerdo|chuleta|jamon|salame|salchichas?|vienesas?|longaniza|tocino|chorizo|pate|mortadela)\b/],
  ['vacuno', /\b(carne|vacuno|churrasco|hamburguesas?|bistec|tartaro)\b/],
  ['fruta', /\b(fruta|manzana|platano|banana|pera|durazno|frutilla|frambuesa|uva|naranja)\b/],
  ['verdura', /\b(verduras?|tomate|zapallo|choclo|lechuga|zanahoria|espinaca)\b/],
  ['grasa', /\b(aceite|mantequilla|margarina|mayonesa|mani|nueces|almendras?|pistachos?|castanas?|manteca)\b/],
];
export function categoriaPorNombre(nombre, liquido = false) {
  const n = norm(nombre);
  for (const [cat, re] of REGLAS) if (re.test(n)) return liquido && cat !== 'bebida' && cat !== 'lacteo' && cat !== 'grasa' ? 'bebida' : cat;
  return liquido ? 'bebida' : 'snack';
}

// Gramos o ml que indica el texto de contenido ("400 g", "1,5 L", "500 ml"); null si no se entiende.
export function cantidadDeContenido(c) {
  const m = /(\d+(?:[.,]\d+)?)\s*(kg|g|gr|l|lt|lts|ml|cc)\b/i.exec(String(c || ''));
  if (!m) return null;
  let n = Number(m[1].replace(',', '.'));
  if (/^(kg|l|lt|lts)$/i.test(m[2])) n *= 1000;
  return n >= 1 && n <= 20000 ? Math.round(n * 10) / 10 : null;
}

// Rendimiento (peso cocido / peso crudo) de productos secos, para convertir lo que se pesó cocido. Mismos valores que el
// catálogo base (alimentos "Fideos secos" 2,3; arroz 2,6; legumbres 2,4 de yields.js; quinoa 2,7; cuscús 3,3).
// Sin factor: avena, harinas, almidón, lasaña y ravioli (se pesan secos o no tienen un factor confiable).
const REND_SECO = [
  [/^(lasana|ravioli)/, null],
  [/^(pasta (?!de )|fideos|spag+h?etti|spaguetti|espirales|tallarin|rigati|rigatoni|mariposas)/, 2.3],
  [/^arroz/, 2.6],
  [/^(lentejas|poroto|garbanzos|arvejas (verdes|secas))/, 2.4],
  [/^quinoa/, 2.7],
  [/^cous ?cous/, 3.3],
];
const CON_COCCION = new Set(['ave', 'vacuno', 'cerdo', 'pescado', 'marisco', 'huevo']); // yields.js ya trae el factor por método
export function rendDeProducto(nombre, categoria, estado) {
  if (estado !== 'crudo' || (categoria !== 'cereal' && categoria !== 'legumbre')) return null;
  const n = norm(nombre);
  for (const [re, r] of REND_SECO) if (re.test(n)) return r;
  return null;
}

export function alimentoDesdeProducto(p) {
  const cat = categoriaPorNombre(p.nombre, p.liquido);
  const estado = estadoValido(p.estado);
  const rend = rendDeProducto(p.nombre, cat, estado);
  // Crudo con factor de cocción (pasta, arroz, legumbres, carnes, huevos): se ofrece cocinar. Si no, se registra tal cual.
  const cocinable = estado === 'crudo' && (rend != null || CON_COCCION.has(cat));
  const pesoPorcion = estado === 'crudo' ? 'crudo' : 'cocido'; // la porción de un producto seco se pesa seca
  const porciones = [];
  if (p.porcion) porciones.push({ nombre: '1 porción', g: p.porcion, estado: pesoPorcion });
  const env = cantidadDeContenido(p.contenido);
  if (env && env <= 5000 && !porciones.some((x) => x.g === env)) porciones.push({ nombre: 'Envase completo', g: env, estado: pesoPorcion });
  return {
    nombre: p.nombre, marca: p.marca || null, categoria: cat, per100: { ...p.per100 }, listo: !cocinable, rend, estado, seccion_compra: SECCION[cat] || 'almacen',
    origen: 'catalogo', contenido: p.contenido || '', liquido: !!p.liquido, tienda: p.tienda || null, url: p.url || null, porciones,
  };
}

// Mismo producto (marca + nombre + contenido) ya guardado como alimento propio.
export const buscarPropio = (foods, p) => (foods || []).find((f) => typeof f.id === 'string' && f.id.startsWith('c-') && claveProducto({ marca: f.marca, nombre: f.nombre, contenido: f.contenido }) === p.clave) || null;

// Si el producto ya existe como alimento propio se reutiliza; si no, se crea. Sin pasar por "crear nuevo".
export async function asegurarPropio(api, producto) {
  const existente = buscarPropio((await api.foods.catalog()) || [], producto);
  if (existente) return existente;
  return api.foods.createCustom(alimentoDesdeProducto(producto));
}
