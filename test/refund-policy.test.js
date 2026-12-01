// No change-of-mind refunds by default (owner, 1 Dec 2026): every plan can
// start with a free 14-day trial, so that is the time to try Kairo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { refundDays } from '../platform/refund-policy.js';

test('there is no no-reason refund window unless one is switched on', () => {
  const before = process.env.KAIRO_REFUND_DAYS;
  try {
    delete process.env.KAIRO_REFUND_DAYS;
    assert.equal(refundDays(), 0);
    process.env.KAIRO_REFUND_DAYS = '14';
    assert.equal(refundDays(), 14);
    process.env.KAIRO_REFUND_DAYS = 'nonsense';
    assert.equal(refundDays(), 0, 'a broken setting never opens a window');
    process.env.KAIRO_REFUND_DAYS = '-3';
    assert.equal(refundDays(), 0);
  } finally {
    if (before === undefined) delete process.env.KAIRO_REFUND_DAYS; else process.env.KAIRO_REFUND_DAYS = before;
  }
});
