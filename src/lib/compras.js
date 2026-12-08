// Lista de compras de la semana (módulo puro): cantidades de compra, secciones del supermercado, precios estimados y suplementos.
//
// Parte de lo que ya calcula plan.js (`listaCompras`): gramos en peso crudo de cada alimento del plan, con las recetas expandidas.
// Aquí se transforma en una lista "de supermercado":
//  - unidades de compra razonables: huevos en docenas, fruta y verdura por unidad, latas y potes, envases con contenido conocido,
//    kg y g en lo demás, L y ml en líquidos (siempre redondeando hacia arriba: se compra de más, no de menos);
//  - agrupada por sección (verdulería, frutas, carnicería, pescadería, lácteos y huevos, panadería, despensa, congelados, suplementos);
//  - con precio ESTIMADO por línea y total de la semana, calculado con src/lib/precios.js (nada se escribe a mano). Si un alimento no
//    tiene precio, la línea queda sin estimado y el total pasa a "parcial" con el conteo de líneas sin precio;
//  - con los suplementos y vitaminas activos: la cantidad del período según su dosis (p. ej. creatina 5 g/día × 7 = 35 g).
//    En suplementos el estimado es proporcional al consumo de la semana (un frasco dura varias semanas), no el precio del frasco.
import { listaCompras, mapaCatalogo } from './plan.js';
import { esLiquido } from './unidad.js';
import { norm } from './search.js';
import { cantidadDeContenido } from './productos.js';
import { precioDe, clavePrecio } from './precios.js';
import { cantidadPeriodo, textoCantidad } from './suplementos.js';

export const SECCIONES = [
  ['verduleria', 'Verdulería'], ['frutas', 'Frutas'], ['carniceria', 'Carnicería'], ['pescaderia', 'Pescadería'], ['lacteos', 'Lácteos y huevos'],
  ['panaderia', 'Panadería'], ['despensa', 'Despensa'], ['congelados', 'Congelados'], ['suplementos', 'Suplementos y vitaminas'],
];
const NOMBRE_SECCION = Object.fromEntries(SECCIONES);
const GRAMOS_HUEVO = 55; // un huevo mediano sin cáscara pesa unos 50 g; con cáscara, 55-60
const DENSIDAD = { aceite: 0.92 };

// Sección de supermercado de un alimento.
export function seccionDe(food) {
  if (!food) return 'despensa';
  const n = norm(food.nombre);
  if (food.seccion_compra === 'suplementos' || food.categoria === 'suplemento') return 'suplementos';
  if (/congelad/.test(n)) return 'congelados';
  switch (food.categoria) {
    case 'ave': case 'vacuno': case 'cerdo': return 'carniceria';
    case 'pescado': case 'marisco': return /\blata\b|conserva|en aceite|en agua|lomitos/.test(n) ? 'despensa' : 'pescaderia';
    case 'fruta': return 'frutas';
    case 'verdura': case 'tuberculo': return 'verduleria';
    case 'lacteo': case 'huevo': return 'lacteos';
    case 'pan': return 'panaderia';
    default: break;
  }
  const s = food.seccion_compra;
  if (s === 'feria') return 'verduleria';
  if (s === 'carniceria') return 'carniceria';
  if (s === 'pescaderia') return 'pescaderia';
  if (s === 'lacteos') return 'lacteos';
  if (s === 'panaderia') return 'panaderia';
  return 'despensa';
}

// Peso de una unidad (g, comestible) de frutas y verduras que se compran por unidad.
const UNIDADES_G = [
  [/^platano|^banana/, 120], [/^manzana/, 180], [/^naranja/, 200], [/^pera\b/, 180], [/^mandarina/, 90], [/^kiwi/, 90], [/^durazno/, 150], [/^limon/, 80],
  [/^palta/, 150], [/^tomate/, 130], [/^cebolla/, 150], [/^zanahoria/, 80], [/^zapallo italiano/, 250], [/^pepino/, 250], [/^pimenton|^pimiento/, 180],
  [/^lechuga/, 300], [/^brocoli/, 400], [/^coliflor/, 600], [/^choclo/, 250], [/^marraqueta|^pan frances/, 100], [/^hallulla/, 90],
];
const unidadG = (food) => { const n = norm(food.nombre); const r = UNIDADES_G.find(([re]) => re.test(n)); return r ? r[1] : null; };
const NOMBRE_UNIDAD = [[/^atun|^sardina|^jurel|^choritos/, ['lata', 'latas']], [/^yogur|^yogurt/, ['pote', 'potes']], [/pan (de )?molde/, ['paquete', 'paquetes']]];
const nombreUnidad = (food, n) => { const r = NOMBRE_UNIDAD.find(([re]) => re.test(norm(food.nombre))); const [s, p] = r ? r[1] : ['unidad', 'unidades']; return n === 1 ? s : p; };

const coma = (n) => String(Math.round(n * 100) / 100).replace('.', ',');
const miles = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
export const fmtPeso = (g) => (g >= 1000 ? `${coma(g / 1000)} kg` : `${Math.round(g)} g`);
export const fmtVolumen = (ml) => (ml >= 1000 ? `${coma(ml / 1000)} L` : `${Math.round(ml)} ml`);
const techo = (x, paso) => Math.ceil(x / paso - 1e-9) * paso;

// Cuánto comprar de un alimento que el plan usa en `gramos` (g o ml, en peso crudo).
// -> { tipo, cantidad, texto, extra?, gramosCompra, unidades? } (gramosCompra = g o ml que se llevan a casa, para el estimado).
export function cantidadCompra(food, gramos, fila = null) {
  const liquido = esLiquido(food);
  const n = norm(food.nombre);
  if (food.categoria === 'huevo' && /^huevos?( entero| de gallina)?$|^huevos? (extra|grande|blanco|color)/.test(n)) {
    const huevos = Math.max(1, Math.ceil(gramos / GRAMOS_HUEVO - 1e-9));
    const docenas = Math.ceil(huevos / 12);
    return { tipo: 'docenas', cantidad: docenas, texto: `${docenas} ${docenas === 1 ? 'docena' : 'docenas'}`, extra: `necesitas ${huevos} huevos`, unidades: docenas * 12, gramosCompra: docenas * 12 * GRAMOS_HUEVO };
  }
  const env = cantidadDeContenido(food.contenido);
  if (env && food.contenido && !/\bun\b|un\./i.test(food.contenido)) {
    const k = Math.max(1, Math.ceil(gramos / env - 1e-9));
    const tam = liquido ? fmtVolumen(env) : fmtPeso(env);
    return { tipo: 'envases', cantidad: k, texto: `${k} ${k === 1 ? 'envase' : 'envases'} de ${tam}`, extra: `necesitas ${liquido ? fmtVolumen(gramos) : fmtPeso(gramos)}`, gramosCompra: k * env, unidades: k };
  }
  const ug = unidadG(food);
  if (ug) {
    const u = Math.max(1, Math.ceil(gramos / ug - 1e-9));
    return { tipo: 'unidades', cantidad: u, texto: `${u} ${u === 1 ? 'unidad' : 'unidades'}`, extra: `≈ ${fmtPeso(u * ug)}`, gramosCompra: u * ug, unidades: u, gramosUnidad: ug };
  }
  if (fila && fila.u === 'un' && fila.g > 0 && !liquido) {
    const u = Math.max(1, Math.ceil(gramos / fila.g - 1e-9));
    return { tipo: 'unidades', cantidad: u, texto: `${u} ${nombreUnidad(food, u)}`, extra: `de ${fmtPeso(fila.g)} · necesitas ${fmtPeso(gramos)}`, gramosCompra: u * fila.g, unidades: u, gramosUnidad: fila.g };
  }
  if (liquido) {
    const ml = gramos < 1000 ? techo(gramos, 50) : techo(gramos, 500);
    return { tipo: 'volumen', cantidad: ml, texto: fmtVolumen(ml), extra: ml !== Math.round(gramos) ? `necesitas ${fmtVolumen(gramos)}` : '', gramosCompra: ml };
  }
  const g = gramos < 1000 ? techo(gramos, 50) : techo(gramos, 100);
  return { tipo: 'peso', cantidad: g, texto: fmtPeso(g), extra: g !== Math.round(gramos) ? `necesitas ${fmtPeso(gramos)}` : '', gramosCompra: g };
}

// Precio estimado (CLP) de lo que se compra, o null si no hay precio o la unidad no se puede convertir.
export function estimarCosto(food, compra, fila) {
  if (!fila || !compra) return null;
  const g = compra.gramosCompra;
  let costo = null;
  if (fila.u === 'kg') costo = (g / 1000) * fila.clp;
  else if (fila.u === 'l') { const d = /aceite/i.test(food.nombre) && !esLiquido(food) ? DENSIDAD.aceite : 1; costo = (g / d / 1000) * fila.clp; }
  else if (fila.u === 'un') {
    if (compra.tipo === 'docenas') costo = compra.cantidad * 12 * fila.clp; // la fila es por huevo
    else if (compra.gramosUnidad) costo = compra.unidades * fila.clp; // lata, pote, paquete o unidad de fruta/verdura
    else if (fila.g) costo = (g / fila.g) * fila.clp;
  }
  return costo != null && Number.isFinite(costo) ? Math.round(costo) : null;
}
// ---- suplementos ----
// Gramos o unidades que trae cada frasco, según la fila de precio ("Frasco 120 capsulas" en q, o g).
function contenidoFrasco(fila) {
  if (!fila) return null;
  const m = /(\d+)\s*(c[aá]psulas|capsulas|comprimidos|tabletas|pastillas)/i.exec(fila.q || '');
  if (m) return { tipo: 'conteo', n: Number(m[1]) };
  if (fila.g > 0 && fila.u === 'un') return { tipo: 'masa', g: fila.g };
  return null;
}
const MASA = { g: 1, mg: 0.001, mcg: 0.000001 };
export function estimarSuplemento(cant, fila) {
  const c = contenidoFrasco(fila);
  if (!cant || !c) return null;
  if (c.tipo === 'masa' && MASA[cant.unidad]) return Math.round((cant.total * MASA[cant.unidad] / c.g) * fila.clp);
  if (c.tipo === 'conteo' && (cant.unidad === 'cápsulas' || cant.unidad === 'comprimidos')) return Math.round((cant.total / c.n) * fila.clp);
  return null;
}

// Líneas de suplementos y vitaminas activos. `dias` = días que cubre la lista (7).
export function lineasSuplementos({ suplementos = [], dias = 7, preciosMapa = null, desde = '' } = {}) {
  return suplementos.map((s) => {
    const cant = cantidadPeriodo(s, dias);
    const fila = precioDe({ nombre: s.nombre, categoria: 'suplemento' }, preciosMapa);
    const est = cant ? estimarSuplemento(cant, fila) : null;
    return {
      clave: `${desde}|supl:${s.id}`, id: s.id, tipo: 'suplemento', nombre: s.nombre, dosis: s.dosis || '',
      compra: cant ? { tipo: 'suplemento', cantidad: cant.total, texto: textoCantidad(cant.total, cant.unidad), extra: `${textoCantidad(cant.porDia, cant.unidad)} al día × ${dias} días` } : { tipo: 'sin-cantidad', cantidad: null, texto: 'Cantidad por definir', extra: 'Escribe la dosis con número y unidad (p. ej. 5 g o 1 cápsula) en Perfil' },
      estimado: est, precioClave: est != null && fila ? fila.k : null, proporcional: est != null,
    };
  });
}

// -> { secciones: [{ id, nombre, items, total, sinPrecio }], total, sinPrecio, lineas, parcial, vacia, desde, hasta }
export function listaSemana({ plan, catalogo, desde, hasta, preciosMapa = null, suplementos = [], dias = 7 } = {}) {
  const mapa = mapaCatalogo(catalogo);
  const base = listaCompras({ plan, catalogo: mapa, desde, hasta });
  const porSeccion = new Map(SECCIONES.map(([id]) => [id, []]));
  for (const sec of base.secciones) {
    for (const it of sec.items) {
      const food = mapa.get(it.food_id) || { id: it.food_id, nombre: it.nombre, categoria: null, seccion_compra: sec.id };
      const fila = precioDe(food, preciosMapa);
      const compra = cantidadCompra(food, it.gramos, fila);
      const estimado = estimarCosto(food, compra, fila);
      porSeccion.get(seccionDe(food)).push({
        clave: it.clave, food_id: it.food_id, tipo: 'alimento', nombre: it.nombre, gramos: it.gramos, liquido: !!it.liquido,
        necesidad: `${it.liquido ? fmtVolumen(it.gramos) : fmtPeso(it.gramos)}${it.liquido ? '' : ' en crudo'}`,
        compra, estimado, precioClave: estimado != null && fila ? fila.k : null,
      });
    }
  }
  for (const l of lineasSuplementos({ suplementos, dias, preciosMapa, desde })) porSeccion.get('suplementos').push(l);
  let total = 0; let sinPrecio = 0; let lineas = 0; let conPrecio = 0;
  const secciones = [];
  for (const [id, items] of porSeccion) {
    if (!items.length) continue;
    items.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es') || (a.clave < b.clave ? -1 : 1));
    let t = 0; let sp = 0;
    for (const l of items) { if (l.estimado != null) { t += l.estimado; conPrecio++; } else sp++; }
    total += t; sinPrecio += sp; lineas += items.length;
    secciones.push({ id, nombre: NOMBRE_SECCION[id], items, total: t, sinPrecio: sp });
  }
  return { secciones, total: conPrecio ? total : null, sinPrecio, lineas, parcial: sinPrecio > 0, vacia: lineas === 0, desde, hasta };
}

// Progreso de la compra: cuántas líneas están marcadas.
export function progresoCompras(lista, checks = {}) {
  let hechas = 0;
  let total = 0;
  for (const s of lista.secciones) for (const it of s.items) { total++; if (checks[it.clave]) hechas++; }
  return { hechas, total, pct: total ? Math.round((hechas / total) * 100) : 0 };
}

export const fmtCLP = (n) => `$${miles(n)}`;
export function textoTotal(lista) {
  if (lista.total == null) return 'Sin estimado de precios';
  return `${fmtCLP(lista.total)}${lista.parcial ? ` · parcial: ${lista.sinPrecio} ${lista.sinPrecio === 1 ? 'línea' : 'líneas'} sin precio` : ''}`;
}

// Texto para copiar o compartir.
export function listaSemanaTexto(lista, { titulo = 'Lista de compras', rango = '', aviso = '' } = {}) {
  const l = [`${titulo}${rango ? ` (${rango})` : ''}`];
  if (!lista || lista.vacia) { l.push('', 'No hay nada por comprar.'); return l.join('\n'); }
  for (const s of lista.secciones) {
    l.push('', s.nombre.toUpperCase());
    for (const it of s.items) l.push(`- ${it.nombre}: ${it.compra.texto}${it.estimado != null ? ` (~${fmtCLP(it.estimado)})` : ''}`);
  }
  if (lista.total != null) l.push('', `Total estimado: ${fmtCLP(lista.total)}${lista.parcial ? ` (parcial: ${lista.sinPrecio} sin precio)` : ''}`);
  if (aviso) l.push(aviso);
  return l.join('\n');
}
