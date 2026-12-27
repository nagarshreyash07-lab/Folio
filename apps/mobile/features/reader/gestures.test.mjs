import test from 'node:test';
import assert from 'node:assert/strict';
import { clampPan, clampScale, sliderPage, swipe, toggle } from './gestures.ts';

test('zoom stays between 1 and 4', () => { assert.equal(clampScale(0.3), 1); assert.equal(clampScale(9), 4); });
test('pan cannot leave the page', () => { assert.equal(clampPan(999, 2, 100), 50); assert.equal(clampPan(-999, 2, 100), -50); assert.equal(clampPan(20, 1, 100), 0); });
test('swipes turn pages only when horizontal and not zoomed', () => {
  assert.equal(swipe(-90, 5, 1), 1); assert.equal(swipe(90, 5, 1), -1);
  assert.equal(swipe(-90, 80, 1), 0); assert.equal(swipe(-90, 0, 2), 0); assert.equal(swipe(-20, 0, 1), 0);
});
test('slider maps to a valid page', () => { assert.equal(sliderPage(-5, 100, 10), 1); assert.equal(sliderPage(500, 100, 10), 10); assert.equal(sliderPage(50, 100, 1), 1); });
test('highlight toggles', () => { assert.deepEqual(toggle([1], 2), [1, 2]); assert.deepEqual(toggle([1, 2], 1), [2]); });
