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
