// Validación pura de los formularios "Crear alimento" y "Crear receta". Sin DOM.
import { estadoValido } from './estado.js';
import { calcularReceta, recetaComoAlimento, MAX_GRAMOS_ING, MAX_PESO_FINAL, MAX_PORCIONES } from './receta.js';

export const CATEGORIAS = [
  ['ave', 'Ave'], ['vacuno', 'Vacuno'], ['cerdo', 'Cerdo'], ['pescado', 'Pescado'], ['marisco', 'Marisco'], ['huevo', 'Huevo'],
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

// Valores "por porción" -> por 100 g con el tamaño de la porción en gramos. Devuelve null si algo no es numérico.
export function convertirPorPorcion({ k, p, c, g }, porcionG) {
  const pg = num(porcionG);
  const v = [k, p, c, g].map(num);
  if (Number.isNaN(pg) || pg < 1 || pg > 5000 || v.some(Number.isNaN)) return null;
  const f = 100 / pg;
  const r = (n) => Math.round(n * f * 10) / 10;
  return { k: r(v[0]), p: r(v[1]), c: r(v[2]), g: r(v[3]) };
}

// Avisos (no bloquean): kcal vs macros y macros que suman más de 100 g en 100 g.
export function avisosAlimento({ k, p, c, g }) {
  const avisos = [];
  const a = avisoKcal({ k, p, c, g });
  if (a) avisos.push(a);
  const pp = num(p), cc = num(c), gg = num(g);
  if (![pp, cc, gg].some(Number.isNaN) && pp + cc + gg > 100.5) avisos.push('Los macros suman más de 100 g por cada 100 g. Revisa los valores. Puedes guardar igual.');
  return avisos;
}

// f: { nombre, categoria, k, p, c, g, cocina, estado ('crudo'|'cocido'|''), rend, porciones:[{nombre,g,estado}], seccion }
export function validarFormAlimento(f) {
  const errores = {};
  const nombre = String(f.nombre || '').trim();
  if (!nombre) errores.nombre = 'Ingresa el nombre del alimento.';
  else if (nombre.length > 80) errores.nombre = 'El nombre puede tener hasta 80 caracteres.';
  const categoria = CATEGORIAS.some(([id]) => id === f.categoria) ? f.categoria : null;
  if (!categoria) errores.categoria = 'Elige una categoría.';
  const marca = String(f.marca == null ? '' : f.marca).replace(/\s+/g, ' ').trim();
  if (marca.length > 40) errores.marca = 'La marca puede tener hasta 40 caracteres.';
  const contenido = String(f.contenido == null ? '' : f.contenido).replace(/\s+/g, ' ').trim();
  if (contenido.length > 24) errores.contenido = 'El contenido puede tener hasta 24 caracteres.';
  let envase = null;
  if (!vacio(f.envase)) {
    const n = num(f.envase);
    if (Number.isNaN(n) || n < 1 || n > 20000) errores.envase = 'El tamaño del envase debe estar entre 1 y 20000 g.';
    else envase = n;
  }
  const porPorcion = f.modo === 'porcion';
  let fuente = f;
  let porcionBase = null;
  if (porPorcion) {
    const pg = num(f.porcionG);
    if (Number.isNaN(pg) || pg < 1 || pg > 5000) errores.porcionG = 'Ingresa el tamaño de la porción en gramos (entre 1 y 5000).';
    else {
      porcionBase = pg;
      const conv = convertirPorPorcion(f, pg);
      if (conv) fuente = conv;
    }
  }
  const per100 = {};
  for (const [k, t] of [['k', 'las kcal'], ['p', 'la proteína'], ['c', 'los carbohidratos'], ['g', 'la grasa']]) {
    const n = num(fuente[k]);
    if (Number.isNaN(n)) errores[k] = `Ingresa un número para ${t} ${porPorcion ? 'por porción' : 'por 100 g'}.`;
    else if (n > 900) errores[k] = `${t[0].toUpperCase()}${t.slice(1)} por 100 g debe estar entre 0 y 900.`;
    else per100[k] = n;
  }
  // Estado de los valores: 'crudo' (seco o sin cocer), 'cocido' (listo para comer) o '' (no aplica). Un alimento cocido ya no se cocina.
  const estado = estadoValido(f.estado);
  if (f.estado != null && f.estado !== '' && !estado) errores.estado = 'El estado debe ser crudo, cocido o vacío.';
  const cocina = !!f.cocina && estado !== 'cocido';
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
  // Al ingresar "por porción" la porción queda guardada para agregarla en un toque.
  if (porcionBase && !porciones.some((p) => p.g === porcionBase) && porciones.length < MAX_PORCIONES_ALIMENTO) porciones.unshift({ nombre: '1 porción', g: porcionBase, estado: 'cocido' });
  const codigo = typeof f.codigo === 'string' && /^\d{1,14}$/.test(f.codigo) ? f.codigo : null;
  const seccion = SECCIONES.some(([id]) => id === f.seccion) ? f.seccion : 'almacen';
  if (Object.keys(errores).length) return { errores, valores: null };
  return {
    errores,
    valores: { nombre, categoria, per100, rend, listo: !cocina, estado, porciones, seccion_compra: seccion, ...(codigo ? { codigo } : {}), ...(contenido || f.contenido !== undefined ? { contenido } : {}), ...(f.liquido !== undefined ? { liquido: !!f.liquido } : {}), ...(marca || f.marca !== undefined ? { marca: marca || null } : {}), ...(envase || f.envase !== undefined ? { envase_g: envase } : {}) },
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
