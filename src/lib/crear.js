// Validación pura de los formularios "Crear alimento" y "Crear receta". Sin DOM.
import { calcularReceta, recetaComoAlimento, MAX_GRAMOS_ING, MAX_PESO_FINAL, MAX_PORCIONES } from './receta.js';

export const CATEGORIAS = [
  ['ave', 'Ave'], ['vacuno', 'Vacuno'], ['cerdo', 'Cerdo'], ['pescado', 'Pescado y mariscos'], ['huevo', 'Huevo'],
  ['lacteo', 'Lácteo'], ['cereal', 'Cereal y harinas'], ['legumbre', 'Legumbre'], ['tuberculo', 'Tubérculo'],
  ['verdura', 'Verdura'], ['fruta', 'Fruta'], ['pan', 'Pan'], ['grasa', 'Grasa y frutos secos'],
  ['snack', 'Snack'], ['bebida', 'Bebida'], ['preparacion', 'Preparación'],
];
export const SECCIONES = [
  ['almacen', 'Almacén'], ['carniceria', 'Carnicería'], ['pescaderia', 'Pescadería'], ['feria', 'Feria'],
  ['lacteos', 'Lácteos'], ['panaderia', 'Panadería'], ['bebidas', 'Bebidas'], ['comida_preparada', 'Comida preparada'],
];
export const MAX_PORCIONES_ALIMENTO = 12;

export const num = (s) => {
  if (typeof s === 'number') return Number.isFinite(s) ? s : NaN;
  const t = String(s == null ? '' : s).trim().replace(',', '.');
  return t !== '' && /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
};
const vacio = (s) => String(s == null ? '' : s).trim() === '';

// kcal que dan los macros (4/4/9).
export const kcalDesdeMacros = ({ p, c, g }) => Math.round(4 * (Number(p) || 0) + 4 * (Number(c) || 0) + 9 * (Number(g) || 0));

// Aviso (no bloquea) si la kcal difiere más de 15 % de lo que dan los macros.
export function avisoKcal({ k, p, c, g }) {
  const kk = num(k), pp = num(p), cc = num(c), gg = num(g);
  if ([kk, pp, cc, gg].some(Number.isNaN)) return null;
  const esperado = kcalDesdeMacros({ p: pp, c: cc, g: gg });
  const dif = Math.abs(kk - esperado);
  if (dif <= Math.max(0.15 * esperado, esperado === 0 ? 20 : 0)) return null;
  return `Las kcal no calzan con los macros: darían unas ${esperado} kcal. Puedes guardar igual.`;
}

// f: { nombre, categoria, k, p, c, g, cocina, rend, porciones:[{nombre,g,estado}], seccion }
export function validarFormAlimento(f) {
  const errores = {};
  const nombre = String(f.nombre || '').trim();
  if (!nombre) errores.nombre = 'Ingresa el nombre del alimento.';
  else if (nombre.length > 80) errores.nombre = 'El nombre puede tener hasta 80 caracteres.';
  const categoria = CATEGORIAS.some(([id]) => id === f.categoria) ? f.categoria : null;
  if (!categoria) errores.categoria = 'Elige una categoría.';
  const per100 = {};
  for (const [k, t] of [['k', 'las kcal'], ['p', 'la proteína'], ['c', 'los carbohidratos'], ['g', 'la grasa']]) {
    const n = num(f[k]);
    if (Number.isNaN(n)) errores[k] = `Ingresa un número para ${t} por 100 g.`;
    else if (n > 900) errores[k] = `${t[0].toUpperCase()}${t.slice(1)} por 100 g debe estar entre 0 y 900.`;
    else per100[k] = n;
  }
  const cocina = !!f.cocina;
  let rend = null;
  if (cocina && !vacio(f.rend)) {
    const n = num(f.rend);
    if (Number.isNaN(n) || n < 0.2 || n > 10) errores.rend = 'El rendimiento debe estar entre 0,2 y 10 (ej. 2,6 para arroz).';
    else rend = n;
  }
  const porciones = [];
  const filas = Array.isArray(f.porciones) ? f.porciones : [];
  if (filas.length > MAX_PORCIONES_ALIMENTO) errores.porciones = `Puedes guardar hasta ${MAX_PORCIONES_ALIMENTO} porciones.`;
  filas.forEach((p, i) => {
    const pn = String((p && p.nombre) || '').trim();
    const g = num(p && p.g);
    if (!pn || pn.length > 40 || Number.isNaN(g) || g <= 0 || g > 5000) {
      errores.porciones = errores.porciones || `Revisa la porción ${i + 1}: nombre (hasta 40 letras) y gramos entre 1 y 5000.`;
      return;
    }
    porciones.push({ nombre: pn, g, estado: cocina && p.estado === 'crudo' ? 'crudo' : 'cocido' });
  });
  const codigo = typeof f.codigo === 'string' && /^\d{1,14}$/.test(f.codigo) ? f.codigo : null;
  const seccion = SECCIONES.some(([id]) => id === f.seccion) ? f.seccion : 'almacen';
  if (Object.keys(errores).length) return { errores, valores: null };
  return {
    errores,
    valores: { nombre, categoria, per100, rend, listo: !cocina, porciones, seccion_compra: seccion, ...(codigo ? { codigo } : {}) },
  };
}

// f: { nombre, ingredientes:[{food, gramos}], pesoFinal, porciones } con gramos/pesoFinal/porciones como texto.
export function validarFormReceta(f) {
  const errores = {};
  const nombre = String(f.nombre || '').trim();
  if (!nombre) errores.nombre = 'Ingresa el nombre de la receta.';
  else if (nombre.length > 80) errores.nombre = 'El nombre puede tener hasta 80 caracteres.';
  const ings = Array.isArray(f.ingredientes) ? f.ingredientes : [];
  if (!ings.length) errores.ingredientes = 'Agrega al menos un ingrediente.';
  const ingredientes = [];
  for (const i of ings) {
    const g = num(i.gramos);
    if (Number.isNaN(g) || g <= 0 || g > MAX_GRAMOS_ING) {
      errores.ingredientes = `Ingresa los gramos de ${i.food.nombre} (entre 1 y ${MAX_GRAMOS_ING}).`;
      break;
    }
    ingredientes.push({ food: i.food, gramos: g });
  }
  let pesoFinal = null;
  if (!vacio(f.pesoFinal)) {
    const n = num(f.pesoFinal);
    if (Number.isNaN(n) || n <= 0 || n > MAX_PESO_FINAL) errores.pesoFinal = `El peso final debe estar entre 1 y ${MAX_PESO_FINAL} g.`;
    else pesoFinal = n;
  }
  let porciones = null;
  if (!vacio(f.porciones)) {
    const n = num(f.porciones);
    if (!Number.isInteger(n) || n < 1 || n > MAX_PORCIONES) errores.porciones = `Las porciones deben ser un entero entre 1 y ${MAX_PORCIONES}.`;
    else porciones = n;
  }
  if (Object.keys(errores).length) return { errores, valores: null, calc: null };
  let calc;
  try { calc = calcularReceta({ ingredientes, pesoFinal, porciones }); } catch (e) { return { errores: { ingredientes: e.message }, valores: null, calc: null }; }
  if (Object.values(calc.per100).some((v) => v > 900)) {
    return { errores: { pesoFinal: 'Con ese peso final la receta pasa de 900 por 100 g. Revisa el peso final o los gramos.' }, valores: null, calc };
  }
  const datos = { nombre, ingredientes, pesoFinal, porciones };
  return { errores, valores: recetaComoAlimento(datos, calc), calc };
}
