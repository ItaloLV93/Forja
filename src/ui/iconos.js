// Iconografía de Forja: SVG en línea (sin fuentes ni imágenes externas) y emoji de grupos de alimentos.
// Los SVG usan currentColor; el color lo pone el CSS (.comida-ico, .vacio-ilu, .nav a).

import { norm } from '../lib/search.js';

const svg = (inner, cls = 'ico') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${inner}</svg>`;

const COMIDA = {
  // sol naciente
  desayuno: '<path d="M3 18h18M6.5 18a5.5 5.5 0 0 1 11 0M12 5v2.5M4.6 9.6l1.8 1.8M19.4 9.6l-1.8 1.8"/>',
  // plato con cubiertos
  almuerzo: '<circle cx="12" cy="12" r="5.5"/><circle cx="12" cy="12" r="2.2"/><path d="M3.5 4v5.5a1.5 1.5 0 0 0 3 0V4M5 9.5V20M20.5 4c-1.6 1.2-2.5 3.2-2.5 5.5V13h2.5V20"/>',
  // taza humeante
  once: '<path d="M4 10h12v4a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5zM16 11h1.5a2.5 2.5 0 0 1 0 5H16M8 3.5c-.8 1-.8 2 0 3M12 3.5c-.8 1-.8 2 0 3"/>',
  // luna
  cena: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  // manzana
  snack: '<path d="M12 8.5c-1.8-1.6-6-1.3-6 3.7 0 3.7 2.4 7.3 4.3 7.3.8 0 1-.5 1.7-.5s.9.5 1.7.5c1.9 0 4.3-3.6 4.3-7.3 0-5-4.2-5.3-6-3.7zM12 8.5c0-2 .8-3.4 2.5-4"/>',
};
export const iconoComida = (id) => svg(COMIDA[id] || COMIDA.snack, 'ico comida-svg');

// Emoji por categoría de alimento (categorias del catálogo y de productos del mercado).
const EMOJI_CAT = {
  ave: '🍗', vacuno: '🥩', cerdo: '🥓', pescado: '🐟', huevo: '🥚', lacteo: '🥛', bebida: '🧃', cereal: '🌾', pan: '🥖',
  tuberculo: '🥔', legumbre: '🫘', fruta: '🍎', verdura: '🥦', grasa: '🥑', snack: '🍪', preparacion: '🍲', suplemento: '💪', marisco: '🦐',
};
export const EMOJI_NEUTRO = '🍽️';
export const emojiCategoria = (cat) => EMOJI_CAT[cat] || EMOJI_NEUTRO;

// Emoji de los cortes genéricos (carnes, aves, pescados, mariscos, huevos y embutidos) por grupo.
const EMOJI_GRUPO = { vacuno: '🥩', cerdo: '🥩', cordero: '🥩', ave: '🍗', pescado: '🐟', marisco: '🦐', huevo: '🥚', embutidos: '🌭' };
export const emojiGrupo = (grupo) => EMOJI_GRUPO[grupo] || EMOJI_NEUTRO;

// Emoji por palabras clave del nombre (sin tildes ni mayúsculas). El orden importa: lo más específico primero.
// Sirve para productos cuya categoría no se pudo deducir (p. ej. "Nuggets" caía en "snack" y mostraba 🍪).
const REGLAS_EMOJI = [
  // pasillos ampliados: bebidas, congelados, fiambres, despensa, dulces y panadería (van antes por ser específicos)
  [/\b(sprite|pepsi|bilz|pap|kem|canada dry|ginger ale|inca kola|energy|energetica|schweppes|fanta|coca|tonica)\b/, '🧃'],
  [/\b(repollo|col|repollitos)\b/, '🥬'], [/\b(berenjenas?)\b/, '🍆'], [/\b(betarragas?|betarraga|remolachas?)\b/, '🥕'],
  [/\b(moras?|mora pote)\b/, '🫐'], [/\b(pinas?)\b/, '🍍'],
  [/\b(chicken|rebozadas?|rebozados?|dinonuggets?|pechugas?|golden)\b/, '🍗'],
  [/\b(pizzetas?|pizza)\b/, '🍕'],
  [/\b(salteado|chapsui|wok)\b/, '🥡'],
  [/\b(edamame)\b/, '🫘'],
  [/\b(helados?|cassata|cremissimo|sorbete)\b/, '🍨'],
  [/\b(humitas?)\b/, '🌽'],
  [/\b(masa fillo|croissants?|hojaldres?)\b/, '🥐'],
  [/\b(alino|aderezo|passata|puré de tomate)\b/, '🫙'],
  [/\b(mermelada|chancaca|jalea)\b/, '🍯'],
  [/\b(caldos?|sopas?|consome)\b/, '🥣'],
  [/\b(vienna|gordas?|salchichon|salamin|pepperoni|pate|arrollado|longanicilla|longaniza|prietas?)\b/, '🥓'],
  [/\b(gansito|queques?|keque|bizcochos?|pasteles?|tortas?)\b/, '🍰'],
  [/\b(twix|snickers|kit kat)\b/, '🍫'],
  [/\b(caramelos?|chicle|mentos|chupetes?)\b/, '🍬'],
  [/\b(popcorn|cabritas|palomitas)\b/, '🍿'],
  [/\b(detodito|doritos|cheetos|nachos)\b/, '🥨'],
  [/\b(nut ?mix|mani)\b/, '🥜'],
  [/\b(pastas?|fideos|spag+h?etti|spaguetti|espirales|tallarin(es)?|rigati|rigatoni|fusilli|caracoles|mariposas|lasagna|lasana|ravioli|canelones|noquis|macarrones)\b/, '🍝'],
  [/\b(pan|marraqueta|hallulla|tortillas?|pita|sandwich|completo)\b/, '🥖'],
  [/\b(aceite|aceituna|mayonesa|ketchup|katchup|mostaza|salsa)\b/, '🫙'],
  [/\b(whey|proteina|protein|creatina|creatine|colageno|collagen|aminoacidos?|bcaa|gainer|mass|gainz|isolate|isolada|matrix|notprotein)\b/, '💪'],
  [/\b(nuggets?|pollo|pechuga|pavo|trutro|filetillos|alitas)\b/, '🍗'],
  [/\b(camarones?|camaron|langostinos?|langosta|jaiba|centolla|pancora|choritos?|mejillon(es)?|machas?|almejas?|locos?|ostras?|ostiones?|pulpo|calamar(es)?|jibia|erizos?|mariscos?|caracol(es)?)\b/, '🦐'],
  [/\b(salmon|atun|jurel|merluza|reineta|trucha|sardinas?|congrio|bacalao|pescado|corvina|lenguado|tilapia|surimi|anchoas?|halibut|sierra|albacora)\b/, '🐟'],
  [/\b(huevos?|clara|yema)\b/, '🥚'],
  [/\b(pizza)\b/, '🍕'],
  [/\b(empanadas?)\b/, '🥟'],
  [/\b(salame|jamon|salchichas?|vienesas?|longaniza|tocino|chorizo|mortadela|cecina)\b/, '🥓'],
  [/\b(carne|carnes|vacuno|churrasco|hamburguesas?|bistec|posta|lomo|filete|molida|asado|chuleta|tartaro|plateada|tapapecho|costillar|osobuco|cerdo|cordero|ternera|res)\b/, '🥩'],
  [/\b(queso|quesillo|ricota|mozzarella)\b/, '🧀'],
  [/\b(leche|yoghurt|yogurt|yogur|crema|kefir|manjar|postre|mantequilla|margarina)\b/, '🥛'],
  [/\b(bebida|jugo|nectar|gaseosa|cerveza|vino|energetica|isotonic[ao]|agua|te|cafe|infusion|cola|milo|colacao|crush)\b/, '🧃'],
  [/\b(palta|paltas|aguacate)\b/, '🥑'],
  [/\b(papas fritas|chips|snack|galletas?|galleta|chocolate|barras?|bar|barritas?|quest|rocklets|kuky|golazo|doblon|din don|gatolate|super 8|bombon|bon o bon|golosinas?|dulces?|alfajor|cereal(es)?|hojuelas|corn flakes|granola|miel|azucar|mani|nueces|nuez|almendras?|avellanas?|pistachos?|castanas?|frutos secos|pasas|mix)\b/, '🍪'],
  [/\b(arroz|cous ?cous|quinoa|avena|harina|semola|almidon)\b/, '🍚'],
  [/\b(lentejas?|garbanzos?|porotos?|arvejas?|habas|frijoles?)\b/, '🫘'],
  [/\b(tomates?)\b/, '🍅'], [/\b(zanahorias?)\b/, '🥕'], [/\b(cebollas?)\b/, '🧅'], [/\b(lechugas?|espinacas?|acelgas?|rucula)\b/, '🥬'],
  [/\b(pepinos?|zapallo italiano|zucchini)\b/, '🥒'], [/\b(pimenton(es)?|pimientos?)\b/, '🫑'], [/\b(choclos?|maiz)\b/, '🌽'], [/\b(champinon(es)?|hongos?)\b/, '🍄'],
  [/\b(platanos?|bananas?)\b/, '🍌'], [/\b(naranjas?)\b/, '🍊'], [/\b(uvas?)\b/, '🍇'], [/\b(frutillas?|fresas?)\b/, '🍓'], [/\b(limon(es)?)\b/, '🍋'], [/\b(peras?)\b/, '🍐'],
  [/\b(duraznos?|damascos?)\b/, '🍑'], [/\b(kiwis?)\b/, '🥝'], [/\b(sandia|melon)\b/, '🍉'],
  [/\b(papas?|camote|batata)\b/, '🥔'],
  [/\b(manzanas?|platanos?|bananas?|peras?|duraznos?|frutillas?|frambuesas?|uvas?|naranjas?|limon(es)?|fruta|frutas|kiwi|sandia|melon|mandarinas?|piña|arandanos?|cerezas?)\b/, '🍎'],
  [/\b(brocoli|tomates?|zapallo|choclo|lechuga|zanahorias?|espinacas?|verduras?|coliflor|cebollas?|pimenton|ensalada|ajo|apio|pepino|champinon(es)?)\b/, '🥦'],
];
export function emojiPorNombre(nombre) {
  const n = norm(nombre);
  for (const [re, e] of REGLAS_EMOJI) if (re.test(n)) return e;
  return null;
}
// Emoji de un producto del mercado: por palabras del nombre; sin coincidencia, el neutro (nunca 🍪 por defecto).
export const emojiProducto = (nombre) => emojiPorNombre(nombre) || EMOJI_NEUTRO;

// Emoji de un alimento guardado: los cortes, por su grupo; si no, por palabras del nombre cuando la categoría es un comodín
// ("snack" que dejó un producto sin categoría clara, o sin categoría) y, si no, por su categoría.
export function emojiAlimento(food) {
  if (!food) return EMOJI_NEUTRO;
  if (food.grupo) return emojiGrupo(food.grupo);
  const cat = food.categoria;
  const comodin = !cat || !EMOJI_CAT[cat] || (cat === 'snack' && (food.origen === 'catalogo' || food.origen === 'etiqueta'));
  if (!comodin) return EMOJI_CAT[cat];
  return emojiPorNombre(food.nombre) || EMOJI_NEUTRO;
}

// Emoji de cada sección de la lista de compras.
const EMOJI_SECCION = {
  feria: '🥬', carniceria: '🥩', pescaderia: '🐟', lacteos: '🥛', panaderia: '🥖', almacen: '🫙', bebidas: '🥤',
  comida_preparada: '🍲', suplementos: '💪', otros: '🛒',
  // secciones de la lista de compras (src/lib/compras.js)
  verduleria: '🥬', frutas: '🍎', despensa: '🫙', congelados: '🧊',
};
export const emojiSeccion = (id) => EMOJI_SECCION[id] || '🛒';

// Ilustraciones simples para estados vacíos: trazo + brasa, sin detalles.
const ILU = {
  plato: '<ellipse cx="60" cy="86" rx="38" ry="6" class="ilu-sombra"/><circle cx="60" cy="52" r="30" class="ilu-borde"/><circle cx="60" cy="52" r="19" class="ilu-borde"/><path d="M60 18c4 6 3 10-1 13" class="ilu-brasa"/><path d="M18 20v14a4 4 0 0 0 8 0V20M22 34v22M102 20c-5 4-7 9-7 15v8h7v13" class="ilu-borde"/>',
  lista: '<rect x="30" y="14" width="60" height="76" rx="10" class="ilu-borde"/><path d="M42 36l5 5 9-10M42 58l5 5 9-10" class="ilu-brasa"/><path d="M64 36h16M64 58h16M42 78h38" class="ilu-borde"/>',
  plan: '<rect x="20" y="22" width="80" height="66" rx="12" class="ilu-borde"/><path d="M20 40h80M40 14v14M80 14v14" class="ilu-borde"/><circle cx="42" cy="58" r="4" class="ilu-brasa-f"/><circle cx="60" cy="58" r="4" class="ilu-borde"/><circle cx="78" cy="58" r="4" class="ilu-borde"/><circle cx="42" cy="74" r="4" class="ilu-borde"/><circle cx="60" cy="74" r="4" class="ilu-borde"/>',
  pesa: '<path d="M14 40v24M26 30v44M94 30v44M106 40v24M26 52h68" class="ilu-borde"/><path d="M40 52h40" class="ilu-brasa"/><ellipse cx="60" cy="88" rx="34" ry="5" class="ilu-sombra"/>',
  historial: '<circle cx="60" cy="52" r="32" class="ilu-borde"/><path d="M60 32v21l14 8" class="ilu-brasa"/><ellipse cx="60" cy="92" rx="30" ry="4" class="ilu-sombra"/>',
  grafico: '<path d="M18 86h86M26 74l22-18 16 10 28-34" class="ilu-borde"/><circle cx="92" cy="32" r="5" class="ilu-brasa-f"/><path d="M26 74l22-18 16 10" class="ilu-brasa"/>',
  foto: '<rect x="20" y="26" width="80" height="58" rx="12" class="ilu-borde"/><circle cx="60" cy="55" r="15" class="ilu-borde"/><circle cx="60" cy="55" r="6" class="ilu-brasa-f"/><path d="M44 26l4-8h24l4 8" class="ilu-borde"/>',
};
export const ilustracion = (tipo) => `<svg class="vacio-ilu" viewBox="0 0 120 100" aria-hidden="true" focusable="false">${ILU[tipo] || ILU.plato}</svg>`;

// Estado vacío: ilustración, título, texto y (opcional) un llamado a la acción.
// cta: { texto, href? , id?, act? } -> enlace si trae href; si no, botón.
export function vacioHtml({ tipo = 'plato', titulo = '', texto = '', cta = null, id = '' } = {}, esc = (s) => s) {
  const boton = !cta ? '' : cta.href
    ? `<a class="btn primary" href="${esc(cta.href)}">${esc(cta.texto)}</a>`
    : `<button type="button" class="btn primary"${cta.id ? ` id="${esc(cta.id)}"` : ''}${cta.act ? ` data-act="${esc(cta.act)}"` : ''}>${esc(cta.texto)}</button>`;
  return `<div class="vacio"${id ? ` id="${esc(id)}"` : ''}>${ilustracion(tipo)}${titulo ? `<h3 class="vacio-t">${esc(titulo)}</h3>` : ''}${texto ? `<p class="vacio-x">${esc(texto)}</p>` : ''}${boton}</div>`;
}
