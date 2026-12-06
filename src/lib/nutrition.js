// Metas nutricionales. Lógica pura, sin DOM.
// BMR: Mifflin-St Jeor. TDEE: BMR x factor de actividad por días de entreno.

const FACTORES = { 2: 1.375, 3: 1.45, 4: 1.55, 5: 1.65, 6: 1.725 };
const FACTOR_SEDENTARIO = 1.2; // 0-1 días de entreno
const PISO = { h: 1800, m: 1400 };

const redondear = (x, paso) => Math.round(x / paso) * paso;

export function bmr({ sexo, kg, cm, edad }) {
  const base = 10 * kg + 6.25 * cm - 5 * edad;
  return sexo === 'h' ? base + 5 : base - 161;
}

function factorActividad(dias) {
  if (dias < 2) return FACTOR_SEDENTARIO;
  return FACTORES[Math.min(dias, 6)];
}

function ajusteObjetivo(objetivo, ajustePct) {
  if (objetivo === 'bajar') return 1 - ajustePct / 100;
  if (objetivo === 'subir') return 1.1;
  return 1; // mantener
}

export function targets({
  sexo,
  kg,
  cm,
  edad,
  dias,
  objetivo,
  pesoMeta,
  protGkg = 2.0,
  ajustePct = 0,
  mantenimiento = null, // kcal medidas por la persona (opcional): reemplazan la estimación por actividad
}) {
  const b = bmr({ sexo, kg, cm, edad });
  const manual = Number(mantenimiento);
  const tdee = Number.isFinite(manual) && manual >= 1000 && manual <= 6000 ? manual : b * factorActividad(dias);
  const kCrudo = Math.max(tdee * ajusteObjetivo(objetivo, ajustePct), PISO[sexo]);
  const k = redondear(kCrudo, 10);
  const p = Math.round(protGkg * pesoMeta);
  const g = redondear((k * 0.3) / 9, 5);
  const c = Math.max(0, redondear((k - 4 * p - 9 * g) / 4, 5));
  return { k, p, c, g, tdee, bmr: b };
}
