import test from 'node:test';
import assert from 'node:assert/strict';
import { validarPerfil } from '../../src/lib/validate.js';
import { esc } from '../../src/ui/html.js';

const ok = { nombre: 'Demo', sexo: 'h', edad: '33', estatura: '178', peso: '111,8', pesoMeta: '95', dias: '3', objetivo: 'bajar' };

test('perfil válido devuelve números sin errores (coma decimal aceptada)', () => {
  const r = validarPerfil(ok);
  assert.deepEqual(r.errores, {});
  assert.equal(r.valores.peso, 111.8);
  assert.equal(r.valores.edad, 33);
});
test('rangos', () => {
  for (const [k, v] of [['edad', '13'], ['edad', '91'], ['estatura', '119'], ['estatura', '231'], ['peso', '34'], ['peso', '301'], ['pesoMeta', '34'], ['dias', '1'], ['dias', '7'], ['dias', '2.5']]) {
    assert.ok(validarPerfil({ ...ok, [k]: v }).errores[k], `${k}=${v}`);
  }
  for (const [k, v] of [['edad', '14'], ['edad', '90'], ['estatura', '120'], ['estatura', '230'], ['peso', '35'], ['dias', '2'], ['dias', '6']]) {
    assert.equal(validarPerfil({ ...ok, [k]: v }).errores[k], undefined, `${k}=${v}`);
  }
});
test('vacío, NaN y texto son errores; nunca NaN en valores', () => {
  const r = validarPerfil({ ...ok, edad: '', peso: 'abc', nombre: '  ', sexo: '', objetivo: 'x' });
  for (const k of ['edad', 'peso', 'nombre', 'sexo', 'objetivo']) assert.ok(r.errores[k], k);
  assert.equal(r.valores, null);
});
test('edad, días y ajuste deben ser enteros', () => {
  for (const [k, v] of [['edad', '33.5'], ['edad', '33,5'], ['dias', '2.5'], ['dias', '4,5'], ['ajustePct', '12.5'], ['ajustePct', '7,5']]) {
    assert.equal(validarPerfil({ ...ok, [k]: v }).errores[k], 'Usa un número entero', `${k}=${v}`);
  }
  for (const [k, v] of [['edad', '33.0'], ['dias', '4'], ['ajustePct', '15']]) {
    assert.equal(validarPerfil({ ...ok, [k]: v }).errores[k], undefined, `${k}=${v}`);
  }
  // estatura y peso siguen aceptando decimales
  assert.equal(validarPerfil({ ...ok, estatura: '178,5' }).errores.estatura, undefined);
});
test('esc escapa HTML', () => {
  assert.equal(esc(`<a href="x">'&</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&lt;/a&gt;');
  assert.equal(esc(null), '');
});
