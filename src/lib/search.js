// Búsqueda tolerante de alimentos (módulo puro, sin DOM).

const MAX_RESULTS = 50;
const FUENTE_ORDEN = { forja: 0, comunidad: 1, off: 2 };

export function norm(s) {
  return String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Distancia Damerau-Levenshtein (transposición adyacente = 1), tres filas.
// Sale antes si la diferencia de largo ya supera `max`.
function distance(a, b, max) {
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > max) return max + 1;
  let prev2 = new Array(lb + 1).fill(0);
  let prev = Array.from({ length: lb + 1 }, (_, j) => j);
  let cur = new Array(lb + 1).fill(0);
  for (let i = 1; i <= la; i++) {
    cur[0] = i;
    let rowMin = i;
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, prev2[j - 2] + 1);
      }
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    [prev2, prev, cur] = [prev, cur, prev2];
  }
  return prev[lb];
}

const cache = new WeakMap();
function tokens(food) {
  let t = cache.get(food);
  if (!t) {
    const marca = typeof food.marca === 'string' ? food.marca : '';
    // La marca se indexa sola y junto al nombre (en ambos órdenes): "queso colun ranco" calza con "Queso Ranco" + "Colún".
    const names = [food.nombre, ...(Array.isArray(food.sinonimos) ? food.sinonimos : []),
      ...(marca ? [marca, `${food.nombre} ${marca}`] : [])]
      .map(norm)
      .filter(Boolean);
    t = names.map((full) => ({ full, words: full.split(' ') }));
    cache.set(food, t);
  }
  return t;
}

// 2 = coincidencia directa (prefijo/contenida/plural), 3 = typo, 0 = no coincide.
function wordLevel(q, w) {
  if (w.includes(q)) return 2;
  if (q.length >= 4 && w.length >= 4 && q.startsWith(w)) return 2;
  if (q.length >= 4) {
    const max = q.length >= 8 ? 2 : 1;
    if (distance(q, w, max) <= max) return 3;
    if (w.length > q.length && distance(q, w.slice(0, q.length), max) <= max) return 3;
  }
  return 0;
}

function nameRank(qFull, qWords, name) {
  if (name.full.startsWith(qFull)) return 1;
  let rank = 2;
  for (const q of qWords) {
    let best = 0;
    for (const w of name.words) {
      const l = wordLevel(q, w);
      if (l && (best === 0 || l < best)) best = l;
      if (best === 2) break;
    }
    if (!best) return 0;
    if (best > rank) rank = best;
  }
  return rank;
}

export function searchFoods(query, foods, { usados } = {}) {
  const qFull = norm(query);
  if (!qFull || !Array.isArray(foods)) return [];
  const qWords = qFull.split(' ');
  const hits = [];
  foods.forEach((food, idx) => {
    let rank = 0;
    for (const name of tokens(food)) {
      const r = nameRank(qFull, qWords, name);
      if (r && (rank === 0 || r < rank)) rank = r;
    }
    if (rank) {
      hits.push({
        food, idx, rank,
        used: usados?.get(food.id) ?? 0,
        src: FUENTE_ORDEN[food.fuente] ?? 3,
      });
    }
  });
  hits.sort((a, b) => a.rank - b.rank || b.used - a.used || a.src - b.src || a.idx - b.idx);
  return hits.slice(0, MAX_RESULTS).map((h) => h.food);
}
