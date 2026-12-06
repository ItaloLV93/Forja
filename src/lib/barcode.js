// Códigos de barras y Open Food Facts. Funciones puras (el fetch se inyecta). Sin DOM.

const FORMATOS = { 8: 'EAN-8', 12: 'UPC-A', 13: 'EAN-13', 14: 'GTIN-14' };
export const OFF_TIMEOUT_MS = 8000;
const MAX_NOMBRE = 80;
const MAX_KCAL = 900;

// Dígito verificador GS1 (vale para EAN-8, UPC-A, EAN-13 y GTIN-14): pesos 3,1,3,1… desde la derecha.
export function checksumValido(digitos) {
  if (!/^\d+$/.test(digitos)) return false;
  let suma = 0;
  for (let i = digitos.length - 2, peso = 3; i >= 0; i--, peso = peso === 3 ? 1 : 3) suma += Number(digitos[i]) * peso;
  return (10 - (suma % 10)) % 10 === Number(digitos[digitos.length - 1]);
}

export function normalizarCodigo(str) {
  const t = String(str == null ? '' : str).replace(/[\s-]/g, '');
  if (!t) return { ok: false, motivo: 'Ingresa el código de barras.' };
  if (!/^\d+$/.test(t)) return { ok: false, motivo: 'El código solo puede tener números.' };
  if (!FORMATOS[t.length]) return { ok: false, motivo: 'El código debe tener 8, 12, 13 o 14 dígitos.' };
  if (!checksumValido(t)) return { ok: false, motivo: 'El código no es válido. Revisa los dígitos.' };
  return { ok: true, codigo: t, formato: FORMATOS[t.length] };
}

const num = (v) => {
  if (v === null || v === undefined || v === '') return NaN;
  const n = typeof v === 'number' ? v : Number(String(v).trim().replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
};
const r1 = (n) => Math.round(n * 10) / 10;
const limpiar = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();

// "1 porción (30 g)", "30g", "25,5 gr" -> gramos; en ml o sin peso -> null.
export function gramosDePorcion(texto) {
  const m = /(\d+(?:[.,]\d+)?)\s*(?:g|gr|grs|gramos?)(?![a-zA-Z])/i.exec(String(texto == null ? '' : texto));
  if (!m) return null;
  const g = Number(m[1].replace(',', '.'));
  return g >= 1 && g <= 5000 ? r1(g) : null;
}

// Respuesta de la API v2 de Open Food Facts -> alimento propio candidato.
export function mapearOpenFoodFacts(json, codigoPedido) {
  if (!json || typeof json !== 'object' || json.status === 0 || !json.product || typeof json.product !== 'object') {
    return { ok: false, motivo: 'no_encontrado' };
  }
  const prod = json.product;
  const nut = prod.nutriments && typeof prod.nutriments === 'object' ? prod.nutriments : {};
  const cod = String(codigoPedido || json.code || prod.code || '').replace(/\D/g, '');
  let k = num(nut['energy-kcal_100g']);
  if (Number.isNaN(k)) {
    const kj = num(nut['energy-kj_100g'] !== undefined ? nut['energy-kj_100g'] : nut.energy_100g);
    if (!Number.isNaN(kj)) k = kj / 4.184;
  }
  const p = num(nut.proteins_100g), c = num(nut.carbohydrates_100g), g = num(nut.fat_100g);
  const vals = [k, p, c, g];
  if (vals.some((v) => Number.isNaN(v) || v < 0 || v > MAX_KCAL)) return { ok: false, motivo: 'sin_nutrientes' };
  const marca = limpiar(String(prod.brands || '').split(',')[0]).slice(0, MAX_NOMBRE) || null;
  let nombre = limpiar(prod.product_name).slice(0, MAX_NOMBRE).trim();
  if (!nombre) nombre = marca ? `${marca} ${cod}`.slice(0, MAX_NOMBRE) : `Producto ${cod}`.trim();
  const gp = gramosDePorcion(prod.serving_size);
  const alimento = {
    nombre, marca, kcal: r1(k), p: r1(p), c: r1(c), g: r1(g),
    porcion: gp ? { nombre: '1 porción', g: gp } : null,
    origen: 'openfoodfacts', codigo: cod || null,
  };
  return { ok: true, alimento };
}

export const MENSAJES = {
  no_encontrado: 'No encontramos este producto en Open Food Facts.',
  sin_nutrientes: 'El producto existe pero no trae información nutricional completa.',
  sin_conexion: 'Sin conexión. Revisa tu internet o ingresa los datos a mano.',
  tiempo: 'Open Food Facts tardó demasiado en responder. Intenta de nuevo.',
  error: 'No pudimos consultar Open Food Facts. Intenta de nuevo.',
};

export const urlOpenFoodFacts = (codigo) => `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(codigo)}.json?fields=product_name,brands,nutriments,serving_size,serving_quantity`;

// Busca en Open Food Facts. Nunca lanza: devuelve { ok:true, alimento } o { ok:false, motivo, mensaje }.
export async function buscarProducto(codigo, { fetchFn = (typeof fetch === 'function' ? fetch : null), timeoutMs = OFF_TIMEOUT_MS } = {}) {
  const fallo = (motivo) => ({ ok: false, motivo, mensaje: MENSAJES[motivo] || MENSAJES.error });
  const n = normalizarCodigo(codigo);
  if (!n.ok) return { ok: false, motivo: 'codigo', mensaje: n.motivo };
  if (!fetchFn) return fallo('sin_conexion');
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  let vencio = false;
  const timer = setTimeout(() => { vencio = true; if (ctrl) ctrl.abort(); }, timeoutMs);
  const limite = new Promise((_, rej) => { ctrl && ctrl.signal.addEventListener('abort', () => rej(new Error('timeout'))); });
  limite.catch(() => {});
  try {
    const res = await Promise.race([fetchFn(urlOpenFoodFacts(n.codigo), { signal: ctrl ? ctrl.signal : undefined, headers: { Accept: 'application/json' } }), limite]);
    if (res.status === 404) return fallo('no_encontrado');
    if (!res.ok) return fallo('error');
    let json;
    try { json = await Promise.race([res.json(), limite]); } catch (e) { return fallo(vencio ? 'tiempo' : 'error'); }
    const m = mapearOpenFoodFacts(json, n.codigo);
    return m.ok ? m : fallo(m.motivo);
  } catch (e) {
    if (vencio) return fallo('tiempo');
    return fallo('sin_conexion');
  } finally {
    clearTimeout(timer);
  }
}

// Alimento propio que ya tiene este código (se abre directo, sin ir a la red).
export function buscarPorCodigo(catalogo, codigo) {
  return (catalogo || []).find((f) => f && typeof f.id === 'string' && f.id.startsWith('c-') && f.codigo === codigo) || null;
}
