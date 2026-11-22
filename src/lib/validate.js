// Validación del formulario de perfil. Devuelve { errores, valores }; valores es null si hay errores.
const num = (s) => {
  const t = String(s == null ? '' : s).trim().replace(',', '.');
  if (t === '' || !/^-?\d+(\.\d+)?$/.test(t)) return NaN;
  return Number(t);
};
const ENTERO = 'Usa un número entero';
const ENTEROS = new Set(['edad']);
const RANGOS = {
  edad: [14, 90, 'La edad debe estar entre 14 y 90 años'],
  estatura: [120, 230, 'La estatura debe estar entre 120 y 230 cm'],
  peso: [35, 300, 'El peso debe estar entre 35 y 300 kg'],
  pesoMeta: [35, 300, 'El peso meta debe estar entre 35 y 300 kg'],
};

export function validarPerfil(f) {
  const errores = {};
  const valores = {};
  const nombre = String(f.nombre || '').trim();
  if (!nombre) errores.nombre = 'Ingresa tu nombre';
  valores.nombre = nombre;
  if (f.sexo !== 'h' && f.sexo !== 'm') errores.sexo = 'Elige una opción';
  valores.sexo = f.sexo;
  for (const [k, [min, max, msg]] of Object.entries(RANGOS)) {
    const n = num(f[k]);
    if (Number.isNaN(n)) errores[k] = 'Ingresa un número';
    else if (ENTEROS.has(k) && !Number.isInteger(n)) errores[k] = ENTERO;
    else if (n < min || n > max) errores[k] = msg;
    valores[k] = n;
  }
  const d = num(f.dias);
  if (Number.isNaN(d)) errores.dias = 'Ingresa un número';
  else if (!Number.isInteger(d)) errores.dias = ENTERO;
  else if (d < 2 || d > 6) errores.dias = 'Los días deben ser un número entero entre 2 y 6';
  valores.dias = d;
  if (!['bajar', 'mantener', 'subir'].includes(f.objetivo)) errores.objetivo = 'Elige un objetivo';
  valores.objetivo = f.objetivo;
  const aj = f.ajustePct === undefined || f.ajustePct === '' ? 20 : num(f.ajustePct);
  if (!Number.isNaN(aj) && !Number.isInteger(aj)) errores.ajustePct = ENTERO;
  else if (Number.isNaN(aj) || aj < 0 || aj > 40) errores.ajustePct = 'El ajuste debe estar entre 0 y 40 %';
  valores.ajustePct = aj;
  const pg = f.protGkg === undefined || f.protGkg === '' ? 2 : num(f.protGkg);
  if (Number.isNaN(pg) || pg < 0.8 || pg > 3.5) errores.protGkg = 'La proteína debe estar entre 0,8 y 3,5 g/kg';
  valores.protGkg = pg;
  const ag = f.aguaL === undefined || f.aguaL === '' ? 3 : num(f.aguaL);
  if (Number.isNaN(ag) || ag < 0.5 || ag > 8) errores.aguaL = 'El agua debe estar entre 0,5 y 8 L';
  valores.aguaL = ag;
  return { errores, valores: Object.keys(errores).length ? null : valores };
}
