// Estado crudo / cocido de un alimento. Módulo puro, sin DOM.
//
// `estado` describe a qué se refieren los valores por 100 g del alimento:
//   'crudo'  : producto crudo o seco, como viene en el paquete (pasta, arroz, legumbres, avena, harina, carnes frescas, huevos).
//   'cocido' : producto ya cocido o preparado, listo para comer (conservas, fiambres, precocinados).
//   ''       : no aplica o no se sabe (pan, lácteos, snacks, bebidas…).
// Los respaldos y alimentos antiguos no traen el campo: `estadoDe` lo deduce con las mismas reglas que usa la cocción.
import { norm, searchFoods } from './search.js';
import { rendDe } from './cooking.js';

export const ESTADOS = ['', 'crudo', 'cocido'];
export const ETIQUETA_SECO = 'En crudo (seco)';
export const ETIQUETA_CRUDO = 'Crudo';
export const ETIQUETA_COCIDO = 'Cocido';
export const AVISO_SECO = 'Valores del producto seco, tal como viene en el paquete.';

export const estadoValido = (v) => (v === 'crudo' || v === 'cocido' ? v : '');

// Categorías cuyo valor "sin cocer" ya tiene rendimiento en yields.js: si no traen estado, se deducen crudas.
const COCINABLES = new Set(['ave', 'vacuno', 'cerdo', 'pescado', 'marisco', 'huevo', 'cereal', 'legumbre', 'tuberculo', 'verdura']);
const SECOS_POR_NOMBRE = /\b(harina|maicena|semola|almidon)\b/;

export function estadoDe(food) {
  if (!food || typeof food !== 'object') return '';
  if (food.estado === 'crudo' || food.estado === 'cocido' || food.estado === '') return food.estado;
  if ((food.categoria === 'cereal' || food.categoria === 'legumbre') && SECOS_POR_NOMBRE.test(norm(food.nombre))) return 'crudo';
  return food.listo === false && COCINABLES.has(food.categoria) ? 'crudo' : '';
}

// Producto seco (pasta, arroz, legumbres, avena, harinas…): se muestra "En crudo (seco)" y el aviso del paquete.
export function esSeco(food) {
  if (estadoDe(food) !== 'crudo') return false;
  return food.categoria === 'cereal' || food.categoria === 'legumbre' || /\b(harina|almidon|semola|soya|avena|pasta|fideos?|arroz|lentejas?|porotos?|garbanzos?)\b/.test(norm(food.nombre));
}

// Texto del chip del alimento; '' si no aplica.
export function etiquetaEstado(food) {
  const e = estadoDe(food);
  if (e === 'cocido') return ETIQUETA_COCIDO;
  if (e === 'crudo') return esSeco(food) ? ETIQUETA_SECO : ETIQUETA_CRUDO;
  return '';
}

// Chip de lo que se pesó: peso 'crudo' | 'cocido'. Solo para alimentos con estado (si no, la etiqueta confundiría).
export function etiquetaPeso(food, peso) {
  const e = estadoDe(food);
  if (!e) return '';
  if (peso === 'cocido') return ETIQUETA_COCIDO;
  return e === 'cocido' ? ETIQUETA_COCIDO : (esSeco(food) ? ETIQUETA_SECO : ETIQUETA_CRUDO);
}

// ¿Se puede pesar cocido y convertir? Alimento crudo con rendimiento conocido para algún método de cocción.
export function metodoConversion(food, preferido) {
  if (estadoDe(food) !== 'crudo' || !food || food.listo === true) return null;
  for (const m of [preferido, 'hervido', 'vapor', 'plancha', 'horno', 'guisado']) {
    if (m && m !== 'crudo' && rendDe(food, m)) return m;
  }
  return null;
}

// Gramos cocidos -> gramos crudos equivalentes (y al revés) con el rendimiento (cocido / crudo).
export function cocidoACrudo(gramosCocido, rend) {
  const g = Number(gramosCocido);
  const r = Number(rend);
  return g > 0 && r > 0 ? g / r : null;
}
export function crudoACocido(gramosCrudo, rend) {
  const g = Number(gramosCrudo);
  const r = Number(rend);
  return g > 0 && r > 0 ? g * r : null;
}

const fmt = (n) => String(n >= 10 ? Math.round(n) : Math.round(n * 10) / 10).replace('.', ',');
export function textoEquivalencia(gramosCocido, gramosCrudo, unidad = 'g') {
  if (!(gramosCocido > 0) || !(gramosCrudo > 0)) return '';
  return `${fmt(gramosCocido)} ${unidad} cocido ≈ ${fmt(gramosCrudo)} ${unidad} crudo`;
}

export function textoEquivalenciaCrudo(gramosCrudo, gramosCocido, unidad = 'g') {
  if (!(gramosCocido > 0) || !(gramosCrudo > 0)) return '';
  return `${fmt(gramosCrudo)} ${unidad} crudo ≈ ${fmt(gramosCocido)} ${unidad} cocido`;
}

// ---- consulta con filtro de estado ----
const PALABRAS_ESTADO = { crudo: 'crudo', cruda: 'crudo', crudos: 'crudo', crudas: 'crudo', seco: 'crudo', seca: 'crudo', secos: 'crudo', secas: 'crudo',
  cocido: 'cocido', cocida: 'cocido', cocidos: 'cocido', cocidas: 'cocido' };

// "pollo crudo" -> { texto: 'pollo', estado: 'crudo' }. Sin palabra de estado: { texto: consulta, estado: '' }.
// Si hay palabras de ambos estados no se filtra (y se busca el texto completo).
export function parsearConsulta(consulta) {
  const palabras = norm(consulta).split(' ').filter(Boolean);
  const estados = new Set(palabras.map((w) => PALABRAS_ESTADO[w]).filter(Boolean));
  if (estados.size !== 1) return { texto: palabras.join(' '), estado: '' };
  return { texto: palabras.filter((w) => !PALABRAS_ESTADO[w]).join(' '), estado: [...estados][0] };
}

// Búsqueda de alimentos con filtro rápido por estado ("pollo crudo", "cocido"). Si el filtro no deja resultados,
// se busca el texto tal cual (p. ej. un alimento que se llama "…cocida" pero no tiene estado).
export function buscarAlimentos(consulta, foods, { usados } = {}) {
  const { texto, estado } = parsearConsulta(consulta);
  if (!estado || !Array.isArray(foods)) return searchFoods(consulta, foods, { usados });
  const cand = foods.filter((f) => estadoDe(f) === estado);
  const res = texto
    ? searchFoods(texto, cand, { usados })
    : cand.map((f, i) => ({ f, i })).sort((a, b) => ((usados && usados.get(b.f.id)) || 0) - ((usados && usados.get(a.f.id)) || 0) || a.i - b.i).map((x) => x.f).slice(0, 50);
  return res.length ? res : searchFoods(consulta, foods, { usados });
}

// Estado con el que se registra una entrada del diario según cómo se pesó. Sin estado del alimento no se registra nada.
export function estadoPesado(food, metodo, pesadoComo) {
  const e = estadoDe(food);
  if (!e) return { estado: undefined, seco: undefined };
  if (e === 'cocido') return { estado: 'cocido', seco: false };
  const crudo = metodo === 'crudo' || pesadoComo === 'crudo';
  return crudo ? { estado: 'crudo', seco: esSeco(food) } : { estado: 'cocido', seco: false };
}

// Chip de una entrada del diario: solo para las que guardaron `estado` (las antiguas no lo tienen).
export function etiquetaEntrada(e) {
  if (!e || (e.estado !== 'crudo' && e.estado !== 'cocido')) return '';
  if (e.estado === 'cocido') return ETIQUETA_COCIDO;
  return e.seco === true ? ETIQUETA_SECO : ETIQUETA_CRUDO;
}
