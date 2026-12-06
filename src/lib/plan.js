// Plan semanal y lista de compras: lógica pura (sin DOM ni almacenamiento).
// Un plan es { 'aaaa-mm-dd': { desayuno|almuerzo|once|cena|snack: [item] } } y un item es
// { food_id, nombre, gramos, estado: 'crudo'|'cocido', metodo?, aceite? }.
import { entryMacros, methodsFor, esListo } from './cooking.js';
import { addDays } from './dates.js';

export const COMIDAS_PLAN = [
  ['desayuno', 'Desayuno'], ['almuerzo', 'Almuerzo'], ['once', 'Once'], ['cena', 'Cena'], ['snack', 'Snack'],
];
export const IDS_COMIDA_PLAN = COMIDAS_PLAN.map(([id]) => id);

// El diario solo conoce desayuno/almuerzo/cena/snack: la once se registra como snack.
export const comidaDiario = (comida) => (comida === 'once' ? 'snack' : comida);

const r1 = (x) => Math.round(x * 10) / 10;
const r5 = (x) => Math.round(x / 5) * 5;
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);

// Lunes de la semana de una fecha aaaa-mm-dd.
export function inicioSemana(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = domingo
  return addDays(iso, -((dow + 6) % 7));
}
export const diasSemana = (inicio) => Array.from({ length: 7 }, (_, i) => addDays(inicio, i));

export function mapaCatalogo(catalogo) {
  if (catalogo instanceof Map) return catalogo;
  return new Map((catalogo || []).filter((f) => f && f.id != null).map((f) => [f.id, f]));
}

// Cómo se prepara y se pesa un ítem (método válido para el alimento, crudo/preparado).
export function preparacionItem(item, food) {
  if (!food || esListo(food)) return { metodo: 'crudo', pesadoComo: 'crudo' };
  const validos = methodsFor(food.categoria, food);
  let metodo = item.metodo && validos.includes(item.metodo) ? item.metodo : 'crudo';
  const cocido = item.estado === 'cocido';
  if (cocido && metodo === 'crudo') metodo = validos.find((m) => m !== 'crudo') || 'crudo';
  return { metodo, pesadoComo: cocido && metodo !== 'crudo' ? 'preparado' : 'crudo' };
}

// Macros de un ítem (entryMacros) o null si el alimento no existe o no se puede calcular.
export function macrosItem(item, food) {
  if (!item || !food || !food.per100) return null;
  const { metodo, pesadoComo } = preparacionItem(item, food);
  try {
    return { ...entryMacros({ food, metodo, pesadoComo, gramos: item.gramos, aceite: item.aceite || 'nada' }), metodo, pesadoComo };
  } catch { return null; }
}

function sumar(items, mapa) {
  const t = { k: 0, p: 0, c: 0, g: 0 };
  for (const it of items || []) {
    const m = macrosItem(it, mapa.get(it && it.food_id));
    if (!m) continue;
    for (const k of ['k', 'p', 'c', 'g']) t[k] += m[k];
  }
  return t;
}
const redondear = (t) => ({ k: Math.round(t.k), p: r1(t.p), c: r1(t.c), g: r1(t.g) });

export function totalComida(items, catalogo) { return redondear(sumar(items, mapaCatalogo(catalogo))); }

// Total de macros de un día del plan ({ comida: [item] }).
export function totalDia(dia, catalogo) {
  const mapa = mapaCatalogo(catalogo);
  const t = { k: 0, p: 0, c: 0, g: 0 };
  for (const items of Object.values(dia || {})) {
    const s = sumar(Array.isArray(items) ? items : [], mapa);
    for (const k of ['k', 'p', 'c', 'g']) t[k] += s[k];
  }
  return redondear(t);
}

// Entradas del diario (mismo formato que diary.add en Comer) para un día del plan.
export function entradasDePlan({ fecha, comida, dia, catalogo }) {
  const mapa = mapaCatalogo(catalogo);
  const entradas = [];
  let omitidas = 0;
  for (const id of IDS_COMIDA_PLAN) {
    if (comida && id !== comida) continue;
    for (const it of (dia && dia[id]) || []) {
      const food = mapa.get(it.food_id);
      const m = macrosItem(it, food);
      if (!m) { omitidas++; continue; }
      entradas.push({
        fecha, comida: comidaDiario(id), food_id: it.food_id, nombre: food.nombre || it.nombre, metodo: m.metodo, pesado_como: m.pesadoComo,
        gramos: it.gramos, aceite: it.aceite || 'nada', macros: { k: m.k, p: m.p, c: m.c, g: m.g }, origen: m.origen,
      });
    }
  }
  return { entradas, omitidas };
}

// ---- Completar semana ----

export const TOLERANCIA = 0.05;
const PRINCIPALES = new Set(['ave', 'vacuno', 'cerdo', 'pescado', 'legumbre', 'preparacion']);
export const MAX_REPETICION_PRINCIPAL = 2;
// Límites y porción típica (g, en el peso en que se registra: crudo) por categoría.
export const PORCION = {
  ave: { min: 80, max: 300, tip: 150 }, vacuno: { min: 80, max: 300, tip: 150 }, cerdo: { min: 80, max: 300, tip: 150 },
  pescado: { min: 80, max: 300, tip: 150 }, huevo: { min: 50, max: 200, tip: 100 }, legumbre: { min: 40, max: 120, tip: 70 },
  cereal: { min: 30, max: 140, tip: 70 }, tuberculo: { min: 100, max: 400, tip: 200 }, verdura: { min: 80, max: 300, tip: 150 },
  fruta: { min: 80, max: 300, tip: 150 }, lacteo: { min: 100, max: 300, tip: 200 }, pan: { min: 30, max: 150, tip: 60 },
  grasa: { min: 5, max: 80, tip: 20 }, snack: { min: 20, max: 80, tip: 40 }, preparacion: { min: 150, max: 500, tip: 300 },
  suplemento: { min: 20, max: 60, tip: 30 },
};
const METODO_DEF = { ave: 'plancha', vacuno: 'plancha', cerdo: 'plancha', pescado: 'plancha', huevo: 'hervido', cereal: 'hervido', legumbre: 'hervido', tuberculo: 'hervido' };
const PROT = ['ave', 'vacuno', 'cerdo', 'pescado', 'legumbre', 'preparacion'];
const CARBO = ['cereal', 'tuberculo', 'pan'];
const SLOTS = {
  desayuno: [['lacteo', 'huevo'], ['pan', 'cereal'], ['fruta']],
  almuerzo: [PROT, CARBO, ['verdura']],
  once: [['pan', 'cereal'], ['lacteo', 'grasa'], ['fruta']],
  cena: [PROT, ['verdura'], CARBO],
  snack: [['fruta', 'lacteo', 'snack', 'suplemento']],
};
// Cereales de desayuno (avena, granola…): solo van en desayuno y once; arroz y fideos, en almuerzo y cena.
const esCerealDesayuno = (f) => f.categoria === 'cereal' && /avena|cereal|granola|muesli/i.test(f.nombre || '');
const sirveEn = (comida, f) => {
  if (f.categoria !== 'cereal') return true;
  return (comida === 'desayuno' || comida === 'once') === esCerealDesayuno(f);
};
const COMPARTE = { desayuno: 0.2, almuerzo: 0.35, once: 0.15, cena: 0.25, snack: 0.05 };
const ORDEN_RELLENO = ['almuerzo', 'cena', 'desayuno', 'once', 'snack'];
const PASO = [25, 5];

const aMapaUsados = (u) => {
  if (u instanceof Map) return u;
  if (Array.isArray(u)) return new Map(u.map((id) => [id, 1]));
  return new Map(Object.entries(u || {}));
};

function valido(f) {
  const p = f && f.per100;
  return !!(p && num(p.k) > 0 && PORCION[f.categoria]);
}

function nuevoItem(food) {
  const m = METODO_DEF[food.categoria];
  const item = { food_id: food.id, nombre: food.nombre, gramos: PORCION[food.categoria].tip, estado: 'crudo' };
  if (m && !esListo(food) && methodsFor(food.categoria, food).includes(m)) item.metodo = m;
  return item;
}

// Propone, por reglas deterministas, llenar las comidas vacías de cada día para acercarse a las metas.
// No modifica nada: devuelve { dias: [{ fecha, comidas, antes, total, cumple, agregados }], avisos }.
export function completarSemana({ fechas, metas, plan, favoritos, usados, catalogo } = {}) {
  const mapa = mapaCatalogo(catalogo);
  const K = num(metas && metas.k);
  const P = num(metas && metas.p);
  const uso = new Map(); // food_id -> veces en la semana (plan existente + propuesta)
  const dias = [];
  const avisos = [];
  const lista = [...new Set(fechas || [])].sort();
  const cuenta = (id) => uso.get(id) || 0;
  // `plan` trae la semana completa: lo ya planeado (incluso en días que no se completan) cuenta para el tope.
  for (const dia of Object.values(plan || {})) {
    for (const items of Object.values(dia || {})) for (const it of items || []) uso.set(it.food_id, cuenta(it.food_id) + 1);
  }

  // Candidatos: favoritos y usados recientes (favoritos primero, luego por frecuencia, luego por id).
  const usadosM = aMapaUsados(usados);
  const favs = new Set(favoritos || []);
  const candidatos = [...new Set([...favs, ...usadosM.keys()])].map((id) => mapa.get(id)).filter(valido)
    .sort((a, b) => (favs.has(b.id) ? 1 : 0) - (favs.has(a.id) ? 1 : 0) || num(usadosM.get(b.id)) - num(usadosM.get(a.id)) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (!candidatos.length) avisos.push('No hay alimentos favoritos ni usados recientes para armar una propuesta.');
  let topeAlcanzado = false;

  const dentro = (t) => Math.abs(t.k - K) <= K * TOLERANCIA && Math.abs(t.p - P) <= P * TOLERANCIA;

  for (const fecha of lista) {
    const dia = (plan && plan[fecha]) || {};
    const antes = totalDia(dia, mapa);
    const vacio = { fecha, comidas: {}, antes, total: antes, cumple: K > 0 && P > 0 && dentro(antes), agregados: 0 };
    const falta = K - antes.k;
    if (!(K > 0) || !candidatos.length || falta < 150) { dias.push(vacio); continue; }

    // Comidas vacías con su parte del presupuesto (se descartan las que quedan con menos de 100 kcal).
    let vacias = ORDEN_RELLENO.filter((c) => !(dia[c] && dia[c].length));
    const reparto = (lst) => { const s = lst.reduce((a, c) => a + COMPARTE[c], 0); return Object.fromEntries(lst.map((c) => [c, (falta * COMPARTE[c]) / s])); };
    let presup = vacias.length ? reparto(vacias) : {};
    vacias = vacias.filter((c) => presup[c] >= 100);
    if (vacias.length) presup = reparto(vacias);
    if (!vacias.length) { dias.push(vacio); continue; }

    const agregados = {}; // comida -> items
    const todos = [];
    for (const comida of vacias) {
      const enComida = new Set();
      const items = [];
      for (const cats of SLOTS[comida]) {
        const opciones = candidatos.filter((f) => cats.includes(f.categoria) && sirveEn(comida, f) && !enComida.has(f.id)
          && !(PRINCIPALES.has(f.categoria) && cuenta(f.id) >= MAX_REPETICION_PRINCIPAL));
        if (!opciones.length) {
          if (cats.some((c) => PRINCIPALES.has(c)) && candidatos.some((f) => cats.includes(f.categoria))) topeAlcanzado = true;
          continue;
        }
        // Menos usado en la semana primero; en las comidas fuertes, más proteína por kcal; luego el orden de candidatos.
        const dens = (f) => (cats.some((c) => PRINCIPALES.has(c)) ? f.per100.p / f.per100.k : 0);
        const elegido = opciones.map((f, i) => ({ f, i })).sort((a, b) => cuenta(a.f.id) - cuenta(b.f.id) || dens(b.f) - dens(a.f) || a.i - b.i)[0].f;
        enComida.add(elegido.id);
        uso.set(elegido.id, cuenta(elegido.id) + 1);
        items.push(nuevoItem(elegido));
      }
      if (!items.length) continue;
      // Escala la comida a su presupuesto antes del ajuste fino.
      const k0 = sumar(items, mapa).k;
      if (k0 > 0) {
        const esc = Math.min(2, Math.max(0.5, presup[comida] / k0));
        for (const it of items) { const l = PORCION[mapa.get(it.food_id).categoria]; it.gramos = Math.min(l.max, Math.max(l.min, r5(it.gramos * esc))); }
      }
      agregados[comida] = items;
      todos.push(...items);
    }
    if (!todos.length) { dias.push(vacio); continue; }

    // Ajuste fino por pasos de 25 y 5 g dentro de los límites de cada categoría.
    const por1000 = todos.map((it) => { const m = macrosItem({ ...it, gramos: 1000 }, mapa.get(it.food_id)); return { k: m.k / 1000, p: m.p / 1000 }; });
    const lim = todos.map((it) => PORCION[mapa.get(it.food_id).categoria]);
    const err = (k, p) => Math.abs(k - K) / K + (P > 0 ? (p < P ? (P - p) / P : 0.6 * ((p - P) / P)) : 0);
    let k = antes.k; let p = antes.p;
    todos.forEach((it, i) => { k += por1000[i].k * it.gramos; p += por1000[i].p * it.gramos; });
    for (const paso of PASO) {
      for (let n = 0; n < 400; n++) {
        let mejor = null; let eMejor = err(k, p) - 1e-9;
        for (let i = 0; i < todos.length; i++) {
          for (const dir of [1, -1]) {
            const g = todos[i].gramos + dir * paso;
            if (g < lim[i].min || g > lim[i].max || g % 5 !== 0) continue;
            const e = err(k + por1000[i].k * dir * paso, p + por1000[i].p * dir * paso);
            if (e < eMejor) { eMejor = e; mejor = { i, g, dk: por1000[i].k * dir * paso, dp: por1000[i].p * dir * paso }; }
          }
        }
        if (!mejor) break;
        todos[mejor.i].gramos = mejor.g; k += mejor.dk; p += mejor.dp;
      }
    }
    const total = totalDia({ ...dia, ...agregados }, mapa);
    dias.push({ fecha, comidas: agregados, antes, total, cumple: dentro(total), agregados: todos.length });
  }
  if (topeAlcanzado) avisos.push('Faltan alimentos principales distintos: ninguno se repite más de 2 veces en la semana. Agrega más favoritos.');
  return { dias, avisos };
}

// ---- Lista de compras ----

export const SECCIONES_COMPRA = [
  ['feria', 'Feria'], ['carniceria', 'Carnicería'], ['pescaderia', 'Pescadería'], ['lacteos', 'Lácteos'], ['panaderia', 'Panadería'],
  ['almacen', 'Almacén'], ['bebidas', 'Bebidas'], ['comida_preparada', 'Comida preparada'], ['suplementos', 'Suplementos'], ['otros', 'Otros'],
];
const NOMBRE_SECCION = Object.fromEntries(SECCIONES_COMPRA);
const MAX_ANIDACION = 3;

export const claveCompra = (desde, foodId) => `${desde}|${foodId}`;

// Gramos crudos por alimento de un conjunto de ítems; las recetas se expanden a sus ingredientes.
function acumular(item, mapa, acum, prof) {
  const food = mapa.get(item.food_id);
  const gramos = num(item.gramos);
  if (!(gramos > 0)) return;
  if (food && food.receta && Array.isArray(food.receta.ingredientes) && prof < MAX_ANIDACION) {
    const ings = food.receta.ingredientes;
    const base = num(food.receta.pesoFinal) > 0 ? food.receta.pesoFinal : ings.reduce((a, i) => a + num(i.gramos), 0);
    if (base > 0) {
      for (const ing of ings) acumular({ food_id: ing.food_id, nombre: ing.nombre, gramos: (num(ing.gramos) * gramos) / base, estado: 'crudo' }, mapa, acum, prof + 1);
      return;
    }
  }
  const m = food ? macrosItem(item, food) : null;
  const crudo = m && num(m.gramosCrudoEq) > 0 ? m.gramosCrudoEq : gramos;
  const prev = acum.get(item.food_id) || { food_id: item.food_id, nombre: (food && food.nombre) || item.nombre || item.food_id, seccion: (food && food.seccion_compra) || 'almacen', gramos: 0 };
  prev.gramos += crudo;
  acum.set(item.food_id, prev);
}

const aCLP = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
export const fmtCLP = (n) => `$${aCLP(n)}`;
export function fmtCantidad(g) {
  if (g >= 1000) return `${String(Math.round((g / 1000) * 100) / 100).replace('.', ',')} kg`;
  return `${Math.round(g)} g`;
}

// -> { secciones: [{ id, nombre, items: [{ food_id, nombre, gramos, clave, precio?, costo? }] }], total: CLP|null, sinPrecio, desde, hasta }
export function listaCompras({ plan, catalogo, desde, hasta, precios } = {}) {
  const mapa = mapaCatalogo(catalogo);
  const acum = new Map();
  for (const fecha of Object.keys(plan || {}).sort()) {
    if ((desde && fecha < desde) || (hasta && fecha > hasta)) continue;
    for (const id of IDS_COMIDA_PLAN) for (const it of (plan[fecha] && plan[fecha][id]) || []) if (it && typeof it.food_id === 'string') acumular(it, mapa, acum, 0);
  }
  const pr = precios || {};
  const porSeccion = new Map();
  let total = 0; let conPrecio = 0; let sinPrecio = 0;
  for (const a of acum.values()) {
    const gramos = Math.max(10, Math.round(a.gramos / 10) * 10);
    const item = { food_id: a.food_id, nombre: a.nombre, gramos, clave: claveCompra(desde || '', a.food_id) };
    const precio = Object.hasOwn(pr, a.food_id) ? num(pr[a.food_id]) : 0;
    if (precio > 0) { item.precio = precio; item.costo = Math.round((gramos / 1000) * precio); total += item.costo; conPrecio++; } else sinPrecio++;
    const sec = NOMBRE_SECCION[a.seccion] ? a.seccion : 'otros';
    if (!porSeccion.has(sec)) porSeccion.set(sec, []);
    porSeccion.get(sec).push(item);
  }
  const secciones = SECCIONES_COMPRA.filter(([id]) => porSeccion.has(id)).map(([id, nombre]) => ({
    id, nombre, items: porSeccion.get(id).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es') || (a.food_id < b.food_id ? -1 : 1)),
  }));
  return { secciones, total: conPrecio ? total : null, sinPrecio, desde, hasta };
}

// Texto para copiar o compartir.
export function listaComprasTexto(lista, { titulo = 'Lista de compras', rango = '' } = {}) {
  const l = [`${titulo}${rango ? ` (${rango})` : ''}`];
  if (!lista || !lista.secciones.length) { l.push('', 'No hay nada por comprar.'); return l.join('\n'); }
  for (const s of lista.secciones) {
    l.push('', s.nombre.toUpperCase());
    for (const it of s.items) l.push(`- ${it.nombre}: ${fmtCantidad(it.gramos)}${it.costo ? ` (${fmtCLP(it.costo)})` : ''}`);
  }
  if (lista.total != null) l.push('', `Total estimado: ${fmtCLP(lista.total)}${lista.sinPrecio ? ` (${lista.sinPrecio} sin precio)` : ''}`);
  return l.join('\n');
}
