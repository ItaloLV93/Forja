// Formulario corto "Agregar desde la etiqueta": valida, convierte "por porción" a por 100 g/ml y arma el alimento propio. Módulo puro.
import { convertirPorPorcion, avisoKcal } from './crear.js';
import { alimentoDesdeProducto } from './productos.js';
import { estadoValido } from './estado.js';

const MACROS = [['k', 'las kcal'], ['p', 'la proteína'], ['c', 'los carbohidratos'], ['g', 'las grasas']];
const num = (v) => {
  const t = String(v == null ? '' : v).trim().replace(',', '.');
  return t === '' ? NaN : Number(t);
};
const limpio = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();

// f: { nombre, marca, contenido, modo: 'porcion'|'f100', porcionG, k, p, c, g, liquido, estado ('crudo'|'cocido'|'') }
// -> { errores: {campo: msg}, avisos: [msg], valores: payload de createCustom | null }
export function validarEtiqueta(f) {
  const errores = {};
  const avisos = [];
  const nombre = limpio(f.nombre);
  const marca = limpio(f.marca);
  const contenido = limpio(f.contenido);
  const liquido = !!f.liquido;
  const u = liquido ? 'ml' : 'g';
  if (!nombre) errores.nombre = 'Ingresa el nombre del producto.';
  else if (nombre.length > 80) errores.nombre = 'El nombre puede tener hasta 80 caracteres.';
  if (marca.length > 40) errores.marca = 'La marca puede tener hasta 40 caracteres.';
  if (contenido.length > 24) errores.contenido = 'El contenido puede tener hasta 24 caracteres.';
  const porPorcion = f.modo === 'porcion';
  let porcionG = null;
  if (porPorcion) {
    porcionG = num(f.porcionG);
    if (Number.isNaN(porcionG) || porcionG < 1 || porcionG > 5000) { errores.porcionG = `Ingresa el tamaño de la porción en ${u} (entre 1 y 5000).`; porcionG = null; }
  }
  const base = porPorcion ? 'por porción' : `por 100 ${u}`;
  const vals = {};
  for (const [k, t] of MACROS) {
    const n = num(f[k]);
    if (Number.isNaN(n)) errores[k] = `Ingresa un número para ${t} ${base}.`;
    else if (n < 0) errores[k] = `${t[0].toUpperCase()}${t.slice(1)} no puede ser negativo.`;
    else vals[k] = n;
  }
  if (Object.keys(errores).length) return { errores, avisos, valores: null };
  const per100 = porPorcion ? convertirPorPorcion(vals, porcionG) : vals;
  if (!per100) return { errores: { porcionG: 'Revisa el tamaño de la porción y los valores.' }, avisos, valores: null };
  for (const [k, t] of MACROS) {
    const max = k === 'k' ? 900 : 100;
    if (per100[k] > max) errores[k] = `${t[0].toUpperCase()}${t.slice(1)} por 100 ${u} deben estar entre 0 y ${max}${porPorcion ? ` (equivalen a ${per100[k]} tras convertir)` : ''}.`;
  }
  if (Object.keys(errores).length) return { errores, avisos, valores: null };
  const a = avisoKcal(per100);
  if (a) avisos.push(a);
  if (per100.p + per100.c + per100.g > 100.5) avisos.push(`Los macros suman más de 100 g por cada 100 ${u}. Revisa los valores.`);
  const valores = alimentoDesdeProducto({ nombre, marca: marca || null, contenido, per100, porcion: porcionG, liquido, estado: estadoValido(f.estado), tienda: null, url: null });
  valores.origen = 'etiqueta';
  return { errores, avisos, valores };
}
