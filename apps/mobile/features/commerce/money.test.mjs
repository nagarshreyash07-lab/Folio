import { test } from 'node:test';
import assert from 'node:assert/strict';
import { providerAmount } from './money.ts';
test('passes server minor units unchanged', () => { assert.equal(providerAmount('12999', 'INR'), 12999); });
test('rejects invalid, fractional, zero, unsafe or non-INR amounts', () => {
 for (const v of [undefined, '', '0', '-1', '1.5', '1e3', '9007199254740992']) assert.throws(() => providerAmount(v, 'INR'));
 assert.throws(() => providerAmount('100', 'USD'));
});
