import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { emojiProducto, emojiAlimento, emojiPorNombre, emojiGrupo, emojiCategoria, EMOJI_NEUTRO } from '../../src/ui/iconos.js';
import { expandir, categoriaPorNombre } from '../../src/lib/productos.js';

test('emoji por palabras clave: Nuggets ya no es una galleta', () => {
  assert.equal(emojiProducto('Nuggets'), '🍗');
  assert.equal(emojiProducto('Nuggets Congelado'), '🍗');
  assert.equal(categoriaPorNombre('Nuggets'), 'ave');
  assert.equal(categoriaPorNombre('Salame Italiano'), 'cerdo');
});

test('emoji por grupo: carne, pescado, marisco, huevo, lácteo, pan, pasta, arroz, fruta, verdura, bebida, snack, suplemento', () => {
  const casos = {
    'Pechuga de Pollo Entera': '🍗', 'Carne Molida Vacuno 7% Grasa': '🥩', 'Salmón Filete': '🐟', 'Choritos Al Natural': '🦐',
    'Huevos Grandes Blancos': '🥚', 'Queso Gauda Laminado': '🧀', 'Leche Entera': '🥛', 'Pan Molde Blanco': '🥖', 'Pasta Espiral N°49': '🍝',
    'Arroz Grado 1': '🍚', 'Palta Hass Malla': '🥑', 'Brócoli Congelado': '🥦', 'Bebida Cola Zero': '🧃', 'Galletas Soda': '🍪', 'Papas Fritas Corte Liso': '🍪',
    '100% Whey Gold Standard': '💪', 'Pizza Pepperoni': '🍕', 'Empanada de Pino': '🥟',
  };
  for (const [n, e] of Object.entries(casos)) assert.equal(emojiProducto(n), e, n);
  // el pan de hamburguesa y la pasta de caracol no se confunden con carne ni marisco
  assert.equal(emojiProducto('Pan de Hamburguesa'), '🥖');
  assert.equal(emojiProducto('Pasta Caracol N°55'), '🍝');
});

test('sin coincidencia: emoji neutro 🍽️, nunca 🍪', () => {
  assert.equal(emojiPorNombre('Endulzante Líquido Cero K'), null);
  assert.equal(emojiProducto('Endulzante Líquido Cero K'), '🍽️');
  assert.equal(emojiAlimento({ nombre: 'Cosa rara', categoria: 'snack', origen: 'catalogo' }), '🍽️');
  assert.equal(emojiAlimento({ nombre: 'Cosa rara', categoria: 'inexistente' }), '🍽️');
  assert.equal(emojiAlimento({ nombre: 'Cosa rara' }), '🍽️');
  assert.equal(emojiAlimento(null), EMOJI_NEUTRO);
});

test('alimento guardado: categoría explícita manda; el comodín "snack" de un producto usa el nombre', () => {
  assert.equal(emojiAlimento({ nombre: 'Nuggets', categoria: 'snack', origen: 'catalogo' }), '🍗');
  assert.equal(emojiAlimento({ nombre: 'Mi barrita', categoria: 'snack' }), '🍪'); // snack elegido por la persona
  assert.equal(emojiAlimento({ nombre: 'Lo que sea', categoria: 'vacuno' }), '🥩');
  assert.equal(emojiAlimento({ nombre: 'Loco', categoria: 'marisco' }), '🦐');
  assert.equal(emojiCategoria('marisco'), '🦐');
});

test('cortes: emoji por grupo', () => {
  assert.equal(emojiGrupo('vacuno'), '🥩');
  assert.equal(emojiGrupo('cerdo'), '🥩');
  assert.equal(emojiGrupo('ave'), '🍗');
  assert.equal(emojiGrupo('pescado'), '🐟');
  assert.equal(emojiGrupo('marisco'), '🦐');
  assert.equal(emojiGrupo('huevo'), '🥚');
  assert.equal(emojiAlimento({ nombre: 'Pollo muslo', categoria: 'ave', grupo: 'ave' }), '🍗');
});

test('catálogo de mercado: casi nada cae en el neutro y ningún producto de carne/ave/pescado muestra 🍪', () => {
  const ps = expandir(JSON.parse(fs.readFileSync(new URL('../../data/productos_cl.json', import.meta.url), 'utf8')));
  const neutros = ps.filter((p) => emojiProducto(p.nombre) === '🍽️');
  // hasta 5 neutros: dos endulzantes (neutros a propósito) y dos productos sin nombre reconocible (Radical White, Burro)
  assert.ok(neutros.length <= 5, neutros.map((p) => p.nombre).join(', '));
  for (const p of ps) if (/pollo|pavo|vacuno|salm[oó]n|merluza|huevos?/i.test(p.nombre)) assert.notEqual(emojiProducto(p.nombre), '🍪', p.nombre);
});
