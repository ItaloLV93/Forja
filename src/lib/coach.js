// Coach determinista de progreso (sin IA): tendencia de peso, mantenimiento medido,
// alertas y promedio semanal. Lógica pura, sin DOM ni almacenamiento.
import { addDays, diffDays, todayCL } from './dates.js';
import { bmr, targets } from './nutrition.js';

export const KCAL_POR_KG = 7700;
export const KCAL_MIN_DIA = 500; // bajo esto el día se considera incompleto (no cuenta como registrado)
export const NOTA_TRATANTE = 'Si hace días te sientes mal o con mucha hambre, conviene conversarlo con tu médico o tratante.';

const esFecha = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const r1 = (x) => Math.round(x * 10) / 10;
const r2 = (x) => Math.round(x * 100) / 100;
const coma = (x, d = 1) => String(Math.round(Math.abs(x) * 10 ** d) / 10 ** d).replace('.', ',');

// Pesos válidos, una fila por fecha (el último gana), en orden cronológico.
export function limpiarPesos(pesos) {
  const m = new Map();
  for (const p of Array.isArray(pesos) ? pesos : []) {
    if (!p || !esFecha(p.fecha)) continue;
    const kg = typeof p.kg === 'string' ? Number(p.kg.replace(',', '.')) : p.kg;
    if (typeof kg !== 'number' || !Number.isFinite(kg) || kg <= 0) continue;
    m.set(p.fecha, kg);
  }
  return [...m].map(([fecha, kg]) => ({ fecha, kg })).sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
}

// kcal por día (Map fecha -> kcal). Acepta {fecha: kcal}, [{fecha, kcal|k}] o entradas del diario ({fecha, macros:{k}}).
export function kcalPorDia(diario) {
  const out = new Map();
  const suma = (f, k) => { if (esFecha(f) && Number.isFinite(k)) out.set(f, (out.get(f) || 0) + k); };
  if (Array.isArray(diario)) {
    for (const e of diario) {
      if (!e) continue;
      const k = e.macros && e.macros.k != null ? Number(e.macros.k) : e.kcal != null ? Number(e.kcal) : Number(e.k);
      suma(e.fecha, k);
    }
  } else if (diario && typeof diario === 'object') {
    for (const [f, v] of Object.entries(diario)) suma(f, Number(v));
  }
  return out;
}

// Regresión lineal por mínimos cuadrados. Devuelve pendiente, error estándar de la pendiente y n.
function regresion(pts) {
  const n = pts.length;
  const mx = pts.reduce((a, p) => a + p.x, 0) / n;
  const my = pts.reduce((a, p) => a + p.y, 0) / n;
  let sxx = 0; let sxy = 0;
  for (const p of pts) { sxx += (p.x - mx) ** 2; sxy += (p.x - mx) * (p.y - my); }
  if (sxx === 0) return { pendiente: 0, se: Infinity, n };
  const pendiente = sxy / sxx;
  const b0 = my - pendiente * mx;
  const sse = pts.reduce((a, p) => a + (p.y - (b0 + pendiente * p.x)) ** 2, 0);
  const se = n > 2 ? Math.sqrt(sse / (n - 2) / sxx) : Infinity;
  return { pendiente, se, n };
}

// Media móvil exponencial sensible al tiempo (constante de 7 días): cada pesaje lleva su tendencia.
export function tendenciaSerie(pesos, tau = 7) {
  const L = limpiarPesos(pesos);
  const out = [];
  let t = null;
  let prev = null;
  for (const p of L) {
    if (t === null) t = p.kg;
    else t += (1 - Math.exp(-diffDays(prev, p.fecha) / tau)) * (p.kg - t);
    prev = p.fecha;
    out.push({ fecha: p.fecha, kg: p.kg, tendencia: r2(t) });
  }
  return out;
}

// Tendencia: peso suavizado (EMA) y ritmo en kg/semana por regresión sobre las últimas 3 semanas.
// kgPorSemana es null con menos de 3 pesos o menos de 7 días de separación en la ventana.
export function tendenciaPeso(pesos, { hoy, dias = 21 } = {}) {
  let L = limpiarPesos(pesos);
  if (esFecha(hoy)) L = L.filter((p) => p.fecha <= hoy);
  if (!L.length) return { pesoTendencia: null, kgPorSemana: null, seKgPorSemana: null, n: 0, dias: 0 };
  const serie = tendenciaSerie(L);
  const ancla = esFecha(hoy) ? hoy : L[L.length - 1].fecha;
  const v = L.filter((p) => p.fecha >= addDays(ancla, -(dias - 1)));
  const res = { pesoTendencia: r1(serie[serie.length - 1].tendencia), kgPorSemana: null, seKgPorSemana: null, n: v.length, dias: 0 };
  if (v.length < 1) return res;
  const span = diffDays(v[0].fecha, v[v.length - 1].fecha);
  res.dias = span;
  if (v.length >= 3 && span >= 7) {
    const r = regresion(v.map((p) => ({ x: diffDays(v[0].fecha, p.fecha), y: p.kg })));
    res.kgPorSemana = r2(r.pendiente * 7);
    res.seKgPorSemana = Number.isFinite(r.se) ? r2(r.se * 7) : null;
  }
  return res;
}

// Datos disponibles para estimar el mantenimiento (para decir qué falta).
export function datosMantenimiento({ pesos, diario, hoy, ventana = 42 }) {
  let L = limpiarPesos(pesos);
  if (esFecha(hoy)) L = L.filter((p) => p.fecha <= hoy);
  if (!L.length) return { pesos: 0, diasRegistro: 0, primera: null, ultima: null };
  const ancla = esFecha(hoy) ? hoy : L[L.length - 1].fecha;
  const v = L.filter((p) => p.fecha >= addDays(ancla, -(ventana - 1)));
  if (!v.length) return { pesos: 0, diasRegistro: 0, primera: null, ultima: null };
  const primera = v[0].fecha;
  const ultima = v[v.length - 1].fecha;
  const kc = kcalPorDia(diario);
  let suma = 0; let dias = 0;
  for (let d = primera; d <= ultima; d = addDays(d, 1)) {
    const k = kc.get(d);
    if (k >= KCAL_MIN_DIA) { suma += k; dias++; }
  }
  return { pesos: v.length, diasRegistro: dias, primera, ultima, suma, span: diffDays(primera, ultima) };
}

// Mantenimiento medido = kcal promedio comidas - cambio de peso (kg) * 7700 / días.
// Solo con >= diasMin días con registro y >= 3 pesos. Devuelve null si no hay datos suficientes.
export function mantenimientoMedido({ pesos, diario, diasMin = 14, hoy, ventana = 42 }) {
  const d = datosMantenimiento({ pesos, diario, hoy, ventana });
  if (d.pesos < 3 || d.diasRegistro < diasMin || !d.span) return null;
  let L = limpiarPesos(pesos);
  if (esFecha(hoy)) L = L.filter((p) => p.fecha <= hoy);
  const v = L.filter((p) => p.fecha >= d.primera && p.fecha <= d.ultima);
  const { pendiente } = regresion(v.map((p) => ({ x: diffDays(d.primera, p.fecha), y: p.kg })));
  const cambio = pendiente * d.span; // kg en el período (regresión: no depende de un solo pesaje)
  const kcal = d.suma / d.diasRegistro - (cambio * KCAL_POR_KG) / d.span;
  if (!Number.isFinite(kcal) || kcal < 1000 || kcal > 6000) return null;
  const cobertura = d.diasRegistro / (d.span + 1);
  let confianza = 'baja';
  if (d.diasRegistro >= 25 && d.pesos >= 8 && cobertura >= 0.8) confianza = 'alta';
  else if (d.diasRegistro >= 18 && d.pesos >= 5 && cobertura >= 0.65) confianza = 'media';
  return { kcal: Math.round(kcal / 10) * 10, confianza, dias: d.diasRegistro };
}

// Mantenimiento estimado por actividad (sin mediciones).
export function mantenimientoEstimado(perfil, kg) {
  if (!perfil || !(perfil.sexo === 'h' || perfil.sexo === 'm')) return null;
  const k = Number(kg || perfil.peso_ini);
  const cm = Number(perfil.estatura_cm); const edad = Number(perfil.edad);
  if (!(k > 0 && cm > 0 && edad > 0)) return null;
  const t = targets({ sexo: perfil.sexo, kg: k, cm, edad, dias: Number(perfil.dias) || 0, objetivo: 'mantener', pesoMeta: Number(perfil.peso_meta) || k });
  return Math.round(t.tdee / 10) * 10;
}

// Ventana de 7 días terminando en `hoy`: kcal por día, estado frente a la meta y promedio.
// `metas` puede ser un objeto { k } o una función fecha -> { k } (meta distinta por día, p. ej. recarga).
const metaKDe = (metas, fecha) => {
  const m = typeof metas === 'function' ? metas(fecha) : metas;
  return Number(m && m.k) > 0 ? Number(m.k) : null;
};
export function promedioSemana(diario, metas, hoy, { mantenimiento = null } = {}) {
  const kc = kcalPorDia(diario);
  const dias = [];
  const metasDia = [];
  for (let i = 6; i >= 0; i--) {
    const fecha = addDays(hoy, -i);
    const meta = metaKDe(metas, fecha);
    metasDia.push(meta);
    const kcal = Math.round(kc.get(fecha) || 0);
    const registrado = kcal >= KCAL_MIN_DIA;
    const pct = meta && registrado ? Math.round((kcal / meta) * 100) : null;
    let estado = 'sin';
    if (registrado && meta) estado = kcal < meta * 0.85 ? 'bajo' : kcal <= meta * 1.05 ? 'meta' : 'sobre';
    else if (registrado) estado = 'meta';
    dias.push({ fecha, kcal, registrado, hoy: i === 0, pct, estado, meta });
  }
  const conMeta = metasDia.filter((x) => x != null);
  const meta = conMeta.length === 7 ? Math.round(conMeta.reduce((a, x) => a + x, 0) / 7) : null;
  const reg = dias.filter((d) => d.registrado);
  const promedio = reg.length ? Math.round(reg.reduce((a, d) => a + d.kcal, 0) / reg.length) : null;
  const m = Number(mantenimiento) > 0 ? Number(mantenimiento) : null;
  return {
    dias, promedio, diasRegistrados: reg.length, meta, mantenimiento: m,
    vsMeta: promedio != null && meta ? promedio - meta : null,
    vsMantenimiento: promedio != null && m ? promedio - m : null,
  };
}

// Grasa corporal por el método de la Marina de EE. UU. (aproximación). Medidas en cm.
export function grasaCorporalNavy({ sexo, alturaCm, cinturaCm, cuelloCm, caderaCm } = {}) {
  const err = (e) => ({ pct: null, error: e });
  if (sexo !== 'h' && sexo !== 'm') return err('Indica el sexo.');
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);
  const h = num(alturaCm); const w = num(cinturaCm); const n = num(cuelloCm);
  if (!(h >= 120 && h <= 230)) return err('La estatura debe estar entre 120 y 230 cm.');
  if (!(w >= 30 && w <= 300)) return err('La cintura debe estar entre 30 y 300 cm.');
  if (!(n >= 20 && n <= 80)) return err('El cuello debe estar entre 20 y 80 cm.');
  let pct;
  if (sexo === 'h') {
    if (w <= n) return err('La cintura debe ser mayor que el cuello.');
    pct = 495 / (1.0324 - 0.19077 * Math.log10(w - n) + 0.15456 * Math.log10(h)) - 450;
  } else {
    const c = num(caderaCm);
    if (!(c >= 30 && c <= 300)) return err('Para mujeres se necesita la cadera (entre 30 y 300 cm).');
    if (w + c <= n) return err('La cintura más la cadera deben ser mayores que el cuello.');
    pct = 495 / (1.29579 - 0.35004 * Math.log10(w + c - n) + 0.221 * Math.log10(h)) - 450;
  }
  if (!Number.isFinite(pct) || pct < 2 || pct > 60) return err('Con estas medidas el cálculo sale fuera de rango. Revisa los valores.');
  return { pct: r1(pct), error: null };
}

const alerta = (id, nivel, titulo, texto) => ({ id, nivel, titulo, texto });

// Alertas del coach: reglas simples y explicadas. No es consejo médico ni diagnóstico.
export function alertas({ perfil, pesos, diario, metas, hoy } = {}) {
  const out = [];
  const dia = esFecha(hoy) ? hoy : todayCL();
  const p = perfil || {};
  const L = limpiarPesos(pesos).filter((x) => x.fecha <= dia);
  const kc = kcalPorDia(diario);
  const tend = tendenciaPeso(L, { hoy: dia });
  const kgRef = tend.pesoTendencia != null ? tend.pesoTendencia : Number(p.peso_ini) > 0 ? Number(p.peso_ini) : null;
  const metaK = metaKDe(metas, dia) || 0;
  const bmrV = kgRef && (p.sexo === 'h' || p.sexo === 'm') && Number(p.edad) > 0 && Number(p.estatura_cm) > 0
    ? bmr({ sexo: p.sexo, kg: kgRef, cm: Number(p.estatura_cm), edad: Number(p.edad) }) : null;

  // 1) Déficit demasiado grande
  let fuerte = false;
  if (bmrV && metaK > 0 && metaK < bmrV * 1.1) {
    fuerte = true;
    out.push(alerta('deficit-meta', 'atencion', 'Tu meta de calorías es bastante baja',
      `Tu meta de ${Math.round(metaK)} kcal queda muy cerca de lo que tu cuerpo gasta en reposo (unas ${Math.round(bmrV)} kcal). Un déficit tan grande suele ser difícil de sostener. Puedes revisar el ajuste calórico en tu perfil y probar uno más suave.`));
  }
  if (kgRef && tend.kgPorSemana != null && tend.n >= 5 && tend.dias >= 10 && -tend.kgPorSemana > 0.01 * kgRef) {
    fuerte = true;
    out.push(alerta('perdida-rapida', 'atencion', 'Tu peso está bajando más rápido de lo habitual',
      `Tu tendencia va en ${coma(tend.kgPorSemana)} kg por semana, más del 1 % de tu peso. Un ritmo más lento suele ser más cómodo y ayuda a conservar músculo. Si además notas mucha hambre o cansancio, puedes subir un poco tus calorías.`));
  }
  if (fuerte) out.push(alerta('nota-tratante', 'info', 'Una nota de cuidado', NOTA_TRATANTE));

  // 2) Peso estancado 3 semanas con déficit (con tolerancia a las fluctuaciones por agua)
  if (p.objetivo === 'bajar' && metaK > 0 && tend.kgPorSemana != null && tend.n >= 4 && tend.dias >= 14 && tend.seKgPorSemana != null) {
    let suma = 0; let sumaMeta = 0; let n = 0;
    for (let i = 0; i < 21; i++) { const f = addDays(dia, -i); const k = kc.get(f); if (k >= KCAL_MIN_DIA) { suma += k; sumaMeta += metaKDe(metas, f) || metaK; n++; } }
    const cumple = n >= 7 && suma <= sumaMeta * 1.1;
    const sinBajar = tend.kgPorSemana > -0.1 && tend.kgPorSemana - 1.64 * tend.seKgPorSemana > -0.5;
    if (cumple && sinBajar) {
      out.push(alerta('estancado', 'info', 'Tu peso se ha mantenido estable unas 3 semanas',
        'Es normal: el peso sube y baja varios kilos por agua, sal y digestión, y a veces el cuerpo tarda en reflejar el cambio. Revisa que las porciones se pesen igual cada vez y espera un par de semanas más antes de ajustar. Si sigue igual, puedes recalcular tus metas.'));
    }
  }

  // 3) Días sin registrar
  const logueados = [...kc].filter(([, k]) => k >= KCAL_MIN_DIA).map(([f]) => f).sort();
  if (logueados.length && logueados[0] < dia) {
    const primero = logueados[0];
    let racha = 0;
    for (let d = addDays(dia, -1); d >= primero && !(kc.get(d) >= KCAL_MIN_DIA); d = addDays(d, -1)) racha++;
    let sin = 0;
    for (let i = 1; i <= 7; i++) { const d = addDays(dia, -i); if (d >= primero && !(kc.get(d) >= KCAL_MIN_DIA)) sin++; }
    if (racha >= 3) {
      out.push(alerta('retomar', 'info', 'Cuando quieras, retomamos',
        `Llevas ${racha} días sin anotar comidas. Pasa, la rutina se interrumpe a veces. Con anotar una sola comida hoy ya retomas el hilo.`));
    } else if (sin >= 3) {
      out.push(alerta('dias-sin-registro', 'info', 'Hay días sin registro esta semana',
        `En los últimos 7 días hay ${sin} sin comidas anotadas. Mientras más días registres, más confiables son el promedio y la estimación de tu mantenimiento.`));
    }
  }

  // 4) Recalcular metas cada ~3 semanas
  const kgAhora = tend.pesoTendencia;
  if (esFecha(p.metas_fecha)) {
    const d = diffDays(p.metas_fecha, dia);
    if (d >= 21) out.push(alerta('recalcular-metas', 'info', 'Buen momento para recalcular tus metas',
      `Hace ${d} días que calculaste tus metas. Si tu peso cambió, actualizar el perfil las deja acordes a tu peso de hoy.`));
  } else if (kgAhora != null && Number(p.peso_ini) > 0 && Math.abs(kgAhora - Number(p.peso_ini)) >= 2) {
    out.push(alerta('recalcular-metas', 'info', 'Buen momento para recalcular tus metas',
      'Tu peso cambió al menos 2 kg desde que armaste tu perfil. Guardar el perfil de nuevo recalcula tus metas con tu peso actual.'));
  }

  return out.sort((a, b) => (a.nivel === b.nivel ? 0 : a.nivel === 'atencion' ? -1 : 1));
}
