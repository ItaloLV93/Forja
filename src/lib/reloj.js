// Lógica pura de relojes (cronómetro, cuenta regresiva, intervalos y cronómetro de sesión). Sin DOM.
// Todo se calcula con marcas de tiempo (ms) recibidas por parámetro, nunca contando ticks.

const p2 = (n) => String(n).padStart(2, '0');
const fin = (x, d = 0) => (Number.isFinite(Number(x)) ? Number(x) : d);

// mm:ss, mm:ss.cc (con centésimas) o h:mm:ss a partir de la hora.
export function formatoReloj(ms, { centesimas = false } = {}) {
  const t = Math.max(0, Math.floor(fin(ms)));
  const h = Math.floor(t / 3600000);
  const m = Math.floor((t % 3600000) / 60000);
  const s = Math.floor((t % 60000) / 1000);
  const base = h ? `${h}:${p2(m)}:${p2(s)}` : `${p2(m)}:${p2(s)}`;
  return centesimas ? `${base}.${p2(Math.floor((t % 1000) / 10))}` : base;
}

// Texto del usuario -> segundos enteros (1 a 5999). Acepta "90" o "1:30". null si no es válido.
export function parseSegundos(raw) {
  const t = String(raw == null ? '' : raw).trim();
  let seg = null;
  if (/^\d{1,4}$/.test(t)) seg = Number(t);
  else { const m = /^(\d{1,2}):([0-5]\d)$/.exec(t); if (m) seg = Number(m[1]) * 60 + Number(m[2]); }
  return seg != null && seg >= 1 && seg <= 5999 ? seg : null;
}

// ---- Cronómetro libre: { acumMs, desde (ts o null), vueltas: [totalMs] } ----
export const cronoNuevo = () => ({ acumMs: 0, desde: null, vueltas: [] });
export const cronoMs = (c, ahora) => Math.max(0, c.acumMs + (c.desde != null ? fin(ahora) - c.desde : 0));
export const cronoCorriendo = (c) => c.desde != null;
export const cronoIniciar = (c, ahora) => (c.desde != null ? c : { ...c, desde: fin(ahora) });
export const cronoPausar = (c, ahora) => (c.desde == null ? c : { ...c, acumMs: cronoMs(c, ahora), desde: null });
export const cronoVuelta = (c, ahora) => (c.desde == null ? c : { ...c, vueltas: [...c.vueltas, Math.round(cronoMs(c, ahora))] });
export const cronoReiniciar = () => cronoNuevo();

// Vueltas con tiempo parcial; marca la más rápida y la más lenta (solo si hay 3 o más).
export function detalleVueltas(totales) {
  const filas = totales.map((total, i) => ({ n: i + 1, total, parcial: total - (i ? totales[i - 1] : 0), mejor: false, peor: false }));
  if (filas.length >= 3) {
    const min = Math.min(...filas.map((f) => f.parcial));
    const max = Math.max(...filas.map((f) => f.parcial));
    if (min !== max) for (const f of filas) { f.mejor = f.parcial === min; f.peor = f.parcial === max; }
  }
  return filas;
}

// ---- Fases: cuenta regresiva simple (1 fase) o intervalos trabajo/descanso ----
// Devuelve [{ tipo: 'cuenta'|'trabajo'|'descanso', ronda, durMs }]. No hay descanso tras la última ronda.
export function planIntervalos({ trabajoS, descansoS, rondas }) {
  const w = Math.floor(fin(trabajoS));
  const d = Math.max(0, Math.floor(fin(descansoS)));
  const n = Math.min(99, Math.max(1, Math.floor(fin(rondas, 1))));
  if (w < 1) return [];
  const fases = [];
  for (let r = 1; r <= n; r++) {
    fases.push({ tipo: 'trabajo', ronda: r, durMs: w * 1000 });
    if (d > 0 && r < n) fases.push({ tipo: 'descanso', ronda: r, durMs: d * 1000 });
  }
  return fases;
}
export const planCuenta = (seg) => (Math.floor(fin(seg)) >= 1 ? [{ tipo: 'cuenta', ronda: 1, durMs: Math.floor(seg) * 1000 }] : []);

// Fase vigente tras `ms` transcurridos. terminado = se agotaron todas las fases.
export function faseEn(fases, ms) {
  let resto = Math.max(0, fin(ms));
  for (let i = 0; i < fases.length; i++) {
    if (resto < fases[i].durMs) return { indice: i, fase: fases[i], restanteMs: fases[i].durMs - resto, terminado: false };
    resto -= fases[i].durMs;
  }
  return { indice: fases.length, fase: null, restanteMs: 0, terminado: true };
}
export const duracionTotalMs = (fases) => fases.reduce((a, f) => a + f.durMs, 0);

// ---- Cronómetro de la sesión de entreno: inicio, pausaAcum (ms) y pausadoDesde (ts o null) ----
export function transcurridoSesionMs(ses, ahora) {
  const fija = ses && ses.pausadoDesde != null ? ses.pausadoDesde : fin(ahora);
  return Math.max(0, fija - fin(ses && ses.inicio, fija) - fin(ses && ses.pausaAcum));
}
export function pausarSesion(ses, ahora) {
  return ses.pausadoDesde != null ? ses : { ...ses, pausadoDesde: fin(ahora) };
}
export function reanudarSesion(ses, ahora) {
  if (ses.pausadoDesde == null) return ses;
  return { ...ses, pausaAcum: fin(ses.pausaAcum) + Math.max(0, fin(ahora) - ses.pausadoDesde), pausadoDesde: null };
}
// Normaliza campos de pausa al leer una sesión guardada (datos viejos no los tienen).
export function normalizaPausa(ses) {
  const acum = fin(ses.pausaAcum);
  ses.pausaAcum = acum > 0 ? acum : 0;
  ses.pausadoDesde = Number.isFinite(ses.pausadoDesde) && ses.pausadoDesde >= ses.inicio ? ses.pausadoDesde : null;
  return ses;
}
