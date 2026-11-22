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
