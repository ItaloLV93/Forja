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

// Método "proteína primero": se activa si llega cualquiera de los campos nuevos (todos opcionales).
const dado = (x) => x !== undefined && x !== null && x !== '';
const NUEVOS = ['pesoObjetivo', 'deficitPct', 'factor', 'proteinaGramos', 'grasaGramos', 'kcalManual'];
export const G_PROT_KG = 1.7;
export const G_GRASA_KG = 0.9;
export const G_GRASA_MIN_KG = 0.6;
export const CARBOS_MIN = 50;
export const DEFICIT_DEFECTO = 15;

export function factorPorDias(dias) { return factorActividad(Number(dias) || 0); }

function targetsProteinaPrimero({ sexo, kg, cm, edad, mantenimiento, pesoObjetivo, deficitPct, factor, proteinaGramos, grasaGramos, kcalManual, dias }) {
  const b = bmr({ sexo, kg, cm, edad });
  const f = dado(factor) ? Number(factor) : factorActividad(Number(dias) || 0);
  const man = Number(mantenimiento);
  const mant = Number.isFinite(man) && man >= 1000 && man <= 6000 ? man : redondear(b * f, 10);
  const pct = dado(deficitPct) ? Number(deficitPct) : DEFICIT_DEFECTO;
  const kManual = dado(kcalManual) ? Math.round(Number(kcalManual)) : null;
  const k = kManual != null ? kManual : redondear(mant * (1 - pct / 100), 10);
  const ref = dado(pesoObjetivo) && Number(pesoObjetivo) > 0 ? Number(pesoObjetivo) : kg;
  const p = dado(proteinaGramos) ? Math.round(Number(proteinaGramos)) : redondear(G_PROT_KG * ref, 5);
  let g = dado(grasaGramos) ? Math.round(Number(grasaGramos)) : redondear(G_GRASA_KG * ref, 5);
  let aviso = null;
  let c = Math.floor((k - 4 * p - 9 * g) / 4);
  if (c < CARBOS_MIN) {
    aviso = `Con ${k} kcal los carbohidratos quedan bajo ${CARBOS_MIN} g.`;
    const gMin = Math.round(G_GRASA_MIN_KG * ref);
    const gNecesaria = Math.floor((k - 4 * p - 4 * CARBOS_MIN) / 9);
    const g2 = Math.min(g, Math.max(gMin, gNecesaria));
    if (g2 < g) { g = g2; aviso += ` Se bajó la grasa a ${g} g (mínimo ${G_GRASA_MIN_KG} g/kg).`; }
    c = Math.max(CARBOS_MIN, Math.floor((k - 4 * p - 9 * g) / 4));
    if (c === CARBOS_MIN && k - 4 * p - 9 * g < 4 * CARBOS_MIN) aviso += ' Aun así no alcanzan: sube las kcal o baja la proteína.';
  }
  return { k, p, c, g, tdee: mant, bmr: b, mantenimiento: mant, aviso };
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
  pesoObjetivo, deficitPct, factor, proteinaGramos, grasaGramos, kcalManual,
}) {
  if (NUEVOS.some((k) => dado({ pesoObjetivo, deficitPct, factor, proteinaGramos, grasaGramos, kcalManual }[k]))) {
    return targetsProteinaPrimero({ sexo, kg, cm, edad, dias, mantenimiento, pesoObjetivo, deficitPct, factor, proteinaGramos, grasaGramos, kcalManual });
  }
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
