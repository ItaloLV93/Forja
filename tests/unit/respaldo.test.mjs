import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nombreArchivo, respaldoView } from '../../src/ui/respaldo.js';

test('nombreArchivo usa la fecha con ceros', () => assert.equal(nombreArchivo(new Date(2026, 0, 5)), 'forja-respaldo-2026-01-05.json'));
test('respaldoView ofrece exportar, importar y mensaje accesible', () => {
  const h = respaldoView();
  for (const t of ['Exportar mis datos', 'Importar respaldo', 'Reemplazar mis datos', 'role="alert"']) assert.ok(h.includes(t));
});
