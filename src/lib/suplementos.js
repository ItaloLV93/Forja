// Suplementos: checklist diaria (solo recordatorio, no suma macros) y racha simple.
import { addDays } from './dates.js';

export const MAX_SUPLEMENTOS = 20;
export const MAX_DIAS_SUPL = 3000; // días con registro guardados

// Un día cuenta cuando están marcados todos los suplementos definidos.
export function diaCompleto(registro, suplementos, fecha) {
  if (!suplementos.length) return false;
  const hechos = new Set((registro && registro[fecha]) || []);
  return suplementos.every((s) => hechos.has(s.id));
}

// Días seguidos completos hasta hoy. Si hoy aún no está completo, la racha sigue viva desde ayer.
export function racha(registro, suplementos, hoy) {
  if (!suplementos.length) return 0;
  let dia = diaCompleto(registro, suplementos, hoy) ? hoy : addDays(hoy, -1);
  let n = 0;
  while (n < MAX_DIAS_SUPL && diaCompleto(registro, suplementos, dia)) { n++; dia = addDays(dia, -1); }
  return n;
}

export function resumen(registro, suplementos, fecha) {
  const hechos = new Set((registro && registro[fecha]) || []);
  return { tomados: suplementos.filter((s) => hechos.has(s.id)).length, total: suplementos.length };
}

// ---- Dosis y cantidad del período (para la lista de compras) ----
export const AVISO_DOSIS = 'Confirma la dosis con tu médico o la etiqueta.';
export const MAX_VECES = 6;
// Vitaminas que se pueden agregar con un toque. La dosis es solo un valor neutral inicial (1 unidad diaria): editable y sin indicación médica.
export const VITAMINAS = [
  { nombre: 'Multivitamínico', dosis: '1 comprimido' },
  { nombre: 'Vitamina D', dosis: '1 cápsula' },
  { nombre: 'Omega 3', dosis: '1 cápsula' },
  { nombre: 'Magnesio', dosis: '1 cápsula' },
];

const UNIDADES = [
  [/^(mg|miligramos?)$/, 'mg'], [/^(mcg|µg|ug|microgramos?)$/, 'mcg'], [/^(g|gr|gramos?)$/, 'g'], [/^(ml|cc|mililitros?)$/, 'ml'],
  [/^(ui|iu)$/, 'UI'], [/^(c[aá]psulas?|caps?|perlas?)$/, 'cápsulas'], [/^(comprimidos?|tabletas?|pastillas?)$/, 'comprimidos'],
  [/^(scoops?|medidas?|cucharad(as?|itas?))$/, 'scoops'], [/^gomitas?$/, 'gomitas'], [/^(sobres?|ampollas?)$/, 'sobres'],
];
const NUMEROS = { un: 1, una: 1, dos: 2, tres: 3 };

// "5 g" -> { cantidad: 5, unidad: 'g' }; "1 cápsula" -> { 1, 'cápsulas' }; "una pastilla" -> { 1, 'comprimidos' }; sin cantidad -> null.
export function parsearDosis(texto) {
  const t = String(texto || '').toLowerCase().replace(',', '.');
  const m = /(\d+(?:\.\d+)?|\b(?:un|una|dos|tres)\b)\s*([a-zµáéíóú]+)/.exec(t);
  if (!m) return null;
  const cantidad = Object.hasOwn(NUMEROS, m[1]) ? NUMEROS[m[1]] : Number(m[1]);
  if (!(cantidad > 0)) return null;
  for (const [re, u] of UNIDADES) if (re.test(m[2])) return { cantidad, unidad: u };
  return null;
}

// Cantidad que se necesita en `dias` días: dosis × veces al día × días. null si la dosis no tiene número y unidad.
export function cantidadPeriodo(s, dias = 7) {
  const d = parsearDosis(s && s.dosis);
  if (!d) return null;
  const veces = Number.isInteger(s.veces) && s.veces >= 1 ? s.veces : 1;
  const total = Math.round(d.cantidad * veces * dias * 1000) / 1000;
  return { total, unidad: d.unidad, porDia: Math.round(d.cantidad * veces * 1000) / 1000, veces, dias };
}

const coma = (n) => String(Math.round(n * 100) / 100).replace('.', ',');
export function textoCantidad(total, unidad) {
  if (unidad === 'mg' && total >= 1000) return `${coma(total / 1000)} g`;
  if (unidad === 'g' && total >= 1000) return `${coma(total / 1000)} kg`;
  if (unidad === 'ml' && total >= 1000) return `${coma(total / 1000)} L`;
  const u = total === 1 && /s$/.test(unidad) && unidad !== 'UI' ? unidad.slice(0, -1) : unidad;
  return `${coma(total)} ${u}`;
}
