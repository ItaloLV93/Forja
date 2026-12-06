import { test } from 'node:test';
import assert from 'node:assert/strict';
import { todayCL, addDays, fmtCL } from '../../src/lib/dates.js';

test('todayCL usa America/Santiago', () => {
  assert.equal(todayCL(new Date('2026-11-23T02:30:00Z')), '2026-11-22');
});
test('addDays cruza fin de año', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2027-01-01', -1), '2026-12-31');
});
test('fmtCL entrega dd-mm-aaaa', () => {
  assert.equal(fmtCL('2026-11-22'), '22-11-2026');
});

test('todayCL: día correcto cerca de medianoche, verano (UTC-3) e invierno (UTC-4)', () => {
  assert.equal(todayCL(new Date('2026-12-06T02:59:59Z')), '2026-12-05');
  assert.equal(todayCL(new Date('2026-12-06T03:00:00Z')), '2026-12-06');
  assert.equal(todayCL(new Date('2026-07-01T03:59:59Z')), '2026-06-30');
  assert.equal(todayCL(new Date('2026-07-01T04:00:00Z')), '2026-07-01');
});

test('todayCL: cambios de horario no repiten ni saltan días', () => {
  // Chile adelanta el reloj el primer sábado de septiembre a medianoche (2026-09-05 24:00 -> 01:00).
  assert.equal(todayCL(new Date('2026-09-06T03:59:59Z')), '2026-09-05');
  assert.equal(todayCL(new Date('2026-09-06T04:00:00Z')), '2026-09-06');
  assert.equal(todayCL(new Date('2026-09-06T23:00:00Z')), '2026-09-06');
  // Atrasa el reloj el primer sábado de abril a medianoche (2027-04-03 24:00 -> 23:00).
  assert.equal(todayCL(new Date('2027-04-04T02:59:59Z')), '2027-04-03');
  assert.equal(todayCL(new Date('2027-04-04T03:00:00Z')), '2027-04-03');
  assert.equal(todayCL(new Date('2027-04-04T04:00:00Z')), '2027-04-04');
  assert.equal(addDays('2026-09-05', 1), '2026-09-06');
  assert.equal(addDays('2027-04-03', 1), '2027-04-04');
});
