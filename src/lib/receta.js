// Recetas: cálculo y validación puros (sin DOM). Una receta se guarda como alimento propio "listo"
// (se registra tal cual) con per100 calculado desde sus ingredientes.
import { entryMacros } from './cooking.js';

export const MAX_GRAMOS_ING = 20000;
export const MAX_PESO_FINAL = 100000;
export const MAX_PORCIONES = 200;
export const MAX_INGREDIENTES = 60;

const r1 = (x) => Math.round(x * 10) / 10;
const finito = (n) => typeof n === 'number' && Number.isFinite(n);

// ingredientes: [{ food, gramos, metodo = 'crudo', pesadoComo = 'crudo' }]
// pesoFinal (g, opcional): lo que pesa la preparación terminada; porciones (entero >= 1, opcional).
export function calcularReceta({ ingredientes, pesoFinal, porciones } = {}) {
  if (!Array.isArray(ingredientes) || ingredientes.length === 0) throw new Error('Agrega al menos un ingrediente.');
  if (ingredientes.length > MAX_INGREDIENTES) throw new Error(`Una receta puede tener hasta ${MAX_INGREDIENTES} ingredientes.`);
  const total = { k: 0, p: 0, c: 0, g: 0 };
  let suma = 0;
  let estimado = false;
  for (const ing of ingredientes) {
    const nombre = ing && ing.food && ing.food.nombre ? ing.food.nombre : 'un ingrediente';
    if (!ing || !ing.food) throw new Error('Falta el alimento de un ingrediente.');
    if (!finito(ing.gramos) || ing.gramos <= 0) throw new Error(`Ingresa los gramos de ${nombre}.`);
    if (ing.gramos > MAX_GRAMOS_ING) throw new Error(`Los gramos de ${nombre} no pueden superar ${MAX_GRAMOS_ING}.`);
    const m = entryMacros({ food: ing.food, metodo: ing.metodo || 'crudo', pesadoComo: ing.pesadoComo || 'crudo', gramos: ing.gramos });
    for (const k of ['k', 'p', 'c', 'g']) total[k] += m[k];
    suma += ing.gramos;
    if (m.origen === 'estimado') estimado = true;
  }
  const hayPeso = pesoFinal !== undefined && pesoFinal !== null && pesoFinal !== '';
  if (hayPeso && (!finito(pesoFinal) || pesoFinal <= 0)) throw new Error('El peso final debe ser mayor que 0.');
  if (hayPeso && pesoFinal > MAX_PESO_FINAL) throw new Error(`El peso final no puede superar ${MAX_PESO_FINAL} g.`);
  const hayPorc = porciones !== undefined && porciones !== null && porciones !== '';
  if (hayPorc && (!Number.isInteger(porciones) || porciones < 1 || porciones > MAX_PORCIONES)) {
    throw new Error(`Las porciones deben ser un número entero entre 1 y ${MAX_PORCIONES}.`);
  }
  const gramosBase = hayPeso ? pesoFinal : suma;
  const t = { k: r1(total.k), p: r1(total.p), c: r1(total.c), g: r1(total.g) };
  const per100 = {};
  for (const k of ['k', 'p', 'c', 'g']) per100[k] = r1((total[k] / gramosBase) * 100);
  return {
    total: t,
    per100,
    gramosBase: r1(gramosBase),
    porcionG: hayPorc && hayPeso ? r1(pesoFinal / porciones) : null,
    origen: estimado ? 'estimado' : 'medido',
  };
}

// Forma guardada dentro del alimento propio: { ingredientes:[{food_id, nombre, gramos}], pesoFinal, porciones }.
export function recetaValida(r) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return false;
  if (!Array.isArray(r.ingredientes) || r.ingredientes.length === 0 || r.ingredientes.length > MAX_INGREDIENTES) return false;
  const okIng = r.ingredientes.every((i) => i && typeof i === 'object' && typeof i.food_id === 'string' && typeof i.nombre === 'string'
    && finito(i.gramos) && i.gramos > 0 && i.gramos <= MAX_GRAMOS_ING);
  if (!okIng) return false;
  if (r.pesoFinal != null && !(finito(r.pesoFinal) && r.pesoFinal > 0 && r.pesoFinal <= MAX_PESO_FINAL)) return false;
  if (r.porciones != null && !(Number.isInteger(r.porciones) && r.porciones >= 1 && r.porciones <= MAX_PORCIONES)) return false;
  return true;
}

// Arma el alimento propio (payload de createCustom/updateCustom) a partir de un cálculo.
export function recetaComoAlimento({ nombre, ingredientes, pesoFinal = null, porciones = null }, calc) {
  return {
    nombre,
    categoria: 'preparacion',
    per100: { ...calc.per100 },
    listo: true,
    porciones: calc.porcionG ? [{ nombre: '1 porción', g: calc.porcionG, estado: 'cocido' }] : [],
    seccion_compra: 'almacen',
    receta: {
      ingredientes: ingredientes.map((i) => ({ food_id: i.food.id, nombre: i.food.nombre, gramos: i.gramos })),
      pesoFinal: pesoFinal ?? null,
      porciones: porciones ?? null,
    },
  };
}
