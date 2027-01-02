import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLicence } from './offline-policy.ts';

const day = 86_400_000;
const start = Date.parse('2030-01-01T00:00:00Z');
const licence = { expiresAt: new Date(start + 7 * day).toISOString(), clockOffsetMs: 0, lastSeenMs: start };

test('opens inside seven days and not after', () => {
  assert.equal(checkLicence(licence, start + 6 * day), 'ok');
  assert.equal(checkLicence(licence, start + 7 * day), 'expired');
});
test('refuses a clock that was wound back', () => {
  assert.equal(checkLicence({ ...licence, lastSeenMs: start + 3 * day }, start + day), 'clock');
});
test('uses server time when the device clock is wrong', () => {
  assert.equal(checkLicence({ ...licence, clockOffsetMs: 8 * day }, start), 'expired');
});
