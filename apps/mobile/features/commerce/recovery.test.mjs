import test from 'node:test';
import assert from 'node:assert/strict';
import { afterSync, parseRecord, rupeesToPaise } from './recovery.ts';

const s = (o) => ({ status: 'AWAITING_PAYMENT', accessGranted: false, review: false, message: '', ...o });
test('captured but not granted never starts a second charge', () => assert.equal(afterSync(s({ status: 'PAID', review: true })), 'review'));
test('recovered payment is confirmed', () => assert.equal(afterSync(s({ status: 'PAID', accessGranted: true })), 'confirmed'));
test('unpaid order is reused, refunded order is dropped', () => {
  assert.equal(afterSync(s({})), 'continue');
  assert.equal(afterSync(s({ status: 'REFUNDED' })), 'discard');
});
test('stored keys survive the older format', () => {
  assert.deepEqual(parseRecord('abc'), { key: 'abc' });
  assert.deepEqual(parseRecord('{"key":"k","orderId":"o"}'), { key: 'k', orderId: 'o' });
});
test('rupees convert to paise without floating point', () => {
  assert.equal(rupeesToPaise('149.5'), '14950');
  assert.equal(rupeesToPaise('0.29'), '29');
  assert.equal(rupeesToPaise('1,000'), null);
  assert.equal(rupeesToPaise('1.234'), null);
});
