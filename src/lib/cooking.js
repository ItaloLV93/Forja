// Estados de cocción. Lógica pura, sin DOM.
import { YIELDS } from './yields.js';

export const METHODS = [
  { id: 'crudo', label: 'Crudo' },
  { id: 'hervido', label: 'Hervido / cocido' },
  { id: 'vapor', label: 'Al vapor' },
  { id: 'plancha', label: 'A la plancha' },
  { id: 'horno', label: 'Asado / al horno' },
  { id: 'parrilla', label: 'A la parrilla' },
  { id: 'frito', label: 'Frito' },
  { id: 'apanado_frito', label: 'Apanado y frito' },
  { id: 'salteado', label: 'Salteado' },
  { id: 'guisado', label: 'Guisado' },
  { id: 'microondas', label: 'Microondas' },
];

const ACEITE_G = { nada: 0, cdta: 4.5, cda: 13 };
const REND_CEREAL = 2.6;

// Alimentos "listos" (enlatados, cecinas, harinas, cereales de desayuno, sashimi…): su per100
// ya es "tal cual se come", así que no se ofrece cocción ni se aplican rendimientos.
export const esListo = (food) => !!(food && food.listo === true);

// Etiqueta de un método; para alimentos listos "crudo" se muestra como "Tal cual".
export function labelMetodo(id, food) {
  if (id === 'crudo' && esListo(food)) return 'Tal cual';
  const m = METHODS.find((x) => x.id === id);
  return m ? m.label : id;
}

// Alimento propio con rendimiento propio (crudo -> cocido): se ofrece "hervido / cocido" aunque la categoría no lo tenga.
const rendPropio = (food) => !!(food && typeof food.id === 'string' && food.id.startsWith('c-') && Number(food.rend) > 0);

export function methodsFor(categoria, food) {
  if (esListo(food)) return ['crudo'];
  const tabla = YIELDS[categoria] || {};
  const ids = METHODS.map((m) => m.id).filter((id) => id !== 'crudo' && id in tabla);
  if (rendPropio(food) && !ids.includes('hervido')) ids.unshift('hervido');
  return ['crudo', ...ids];
}

function factor(food, metodo) {
  const base = (YIELDS[food.categoria] || {})[metodo];
  if (metodo === 'hervido' && rendPropio(food)) return { ...(base || {}), rend: Number(food.rend) };
  if (food.categoria === 'cereal' && metodo === 'hervido') {
    return { ...(base || {}), rend: food.rend ?? base?.rend ?? REND_CEREAL };
  }
  return base || null;
}

// Rendimiento (cocido / crudo) conocido para un método, o null si no hay. Usa la variante medida si la tiene.
export function rendDe(food, metodo = 'hervido') {
  if (!food || esListo(food) || metodo === 'crudo') return null;
  const v = variante(food, metodo);
  const f = factor(food, metodo);
  const r = v ? (v.rend ?? f?.rend) : f?.rend;
  return Number(r) > 0 ? Number(r) : null;
}

function variante(food, metodo) {
  return (food.variantes || []).find((v) => v.metodo === metodo && v.origen === 'medido');
}

export function per100For(food, metodo) {
  if (metodo === 'crudo' || esListo(food)) return { ...food.per100, origen: 'medido', fuente: food.fuente };
  const v = variante(food, metodo);
  if (v) return { ...v.per100, origen: 'medido', fuente: v.fuente };
  const f = factor(food, metodo);
  if (!f) throw new Error(`Método "${metodo}" no válido para categoría "${food.categoria}"`);
  const out = {};
  for (const [k, val] of Object.entries(food.per100)) {
    out[k] = typeof val === 'number' ? val / f.rend : val;
  }
  const abs = f.grasaAbs || 0;
  out.g += abs;
  out.k += 9 * abs;
  return { ...out, origen: 'estimado', fuente: food.fuente };
}

const r1 = (x) => Math.round(x * 10) / 10;

export function entryMacros({ food, metodo, pesadoComo, gramos, aceite = 'nada' }) {
  if (esListo(food)) { metodo = 'crudo'; pesadoComo = 'crudo'; }
  const crudoPath = metodo === 'crudo' || pesadoComo === 'crudo';
  const base = crudoPath ? per100For(food, 'crudo') : per100For(food, metodo);
  if (crudoPath && metodo !== 'crudo' && !factor(food, metodo) && !variante(food, metodo)) {
    throw new Error(`Método "${metodo}" no válido para categoría "${food.categoria}"`);
  }
  let k = (base.k * gramos) / 100;
  let p = (base.p * gramos) / 100;
  let c = (base.c * gramos) / 100;
  let g = (base.g * gramos) / 100;

  // Pesado crudo + fritura: la grasa absorbida no está en el valor crudo; se estima
  // sobre el peso cocido equivalente (gramos × rend).
  let origen = base.origen;
  if (crudoPath && metodo !== 'crudo') {
    const f = factor(food, metodo);
    if (f && f.grasaAbs) {
      const v = variante(food, metodo);
      const rend = (v && v.rend) || f.rend;
      const abs = (f.grasaAbs * (gramos * rend)) / 100;
      g += abs;
      k += 9 * abs;
      origen = 'estimado';
    }
  }

  let gramosCrudoEq = gramos;
  if (!crudoPath) {
    const v = variante(food, metodo);
    const f = factor(food, metodo);
    const rend = v ? v.rend ?? f?.rend : f?.rend;
    gramosCrudoEq = rend ? gramos / rend : gramos;
  }

  const oil = metodo === 'crudo' ? 0 : ACEITE_G[aceite] || 0;
  g += oil;
  k += 9 * oil;

  return { k: Math.round(k), p: r1(p), c: r1(c), g: r1(g), origen, gramosCrudoEq: r1(gramosCrudoEq) };
}
