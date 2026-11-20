import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  type Kobo,
  type Naira,
  asKobo,
  asNaira,
  formatKobo,
  formatNairaFromKobo,
  isKobo,
  toKobo,
  toNaira
} from '../money.ts';

describe('Admin Dashboard Money Primitives (admin-dashboard/src/utils/money.ts)', () => {
  it('converts whole Naira amounts and handles IEEE-754 floating-point drift', () => {
    const k50k: Kobo = toKobo(50000);
    assert.strictEqual(k50k, 5000000 as Kobo);
    assert.strictEqual(isKobo(k50k), true);
    assert.strictEqual(toKobo(19.99), 1999 as Kobo);
    assert.strictEqual(toKobo(10.05), 1005 as Kobo);
    assert.strictEqual(toKobo(0), 0 as Kobo);
  });

  it('rounds > 2 decimal computed Naira values safely and logs precision warning', () => {
    const warnings: string[] = [];
    const origWarn = console.warn;
    console.warn = (msg: string) => warnings.push(msg);
    try {
      assert.strictEqual(toKobo(10.555), 1056 as Kobo);
      assert.strictEqual(toKobo(123.454), 12345 as Kobo);
      assert.strictEqual(warnings.length, 2);
      assert.match(warnings[0], /\[MONEY:PRECISION\]/);
    } finally {
      console.warn = origWarn;
    }
  });

  it('rejects non-finite numbers and unsafe integers', () => {
    assert.throws(() => toKobo(Number.NaN), TypeError);
    assert.throws(() => toKobo(Number.POSITIVE_INFINITY), TypeError);
    assert.throws(() => toKobo(Number.MAX_SAFE_INTEGER), RangeError);
  });

  it('toNaira converts Kobo to Naira and guards against double division', () => {
    const n50k: Naira = toNaira(5000000);
    assert.strictEqual(n50k, 50000 as Naira);
    assert.strictEqual(toNaira(1999), 19.99 as Naira);
    assert.throws(() => toNaira(19.99), TypeError);
    assert.throws(() => toNaira(Number.NaN), TypeError);
  });

  it('formatKobo / formatNairaFromKobo formats Kobo and enforces integer safety', () => {
    assert.strictEqual(formatKobo(5000000), '₦50,000.00');
    assert.strictEqual(formatNairaFromKobo(1999), '₦19.99');
    assert.strictEqual(formatKobo(-250000), '-₦2,500.00');
    assert.strictEqual(formatKobo(5000000, { minimumFractionDigits: 0, maximumFractionDigits: 0 }), '₦50,000');
    assert.strictEqual(formatKobo(5000000, { includeSymbol: false }), '50,000.00');
    assert.throws(() => formatKobo(50.5), TypeError);
  });

  it('asKobo and asNaira enforce runtime safety on values', () => {
    assert.strictEqual(asKobo(5000000), 5000000 as Kobo);
    assert.throws(() => asKobo(50.5), TypeError);
    assert.strictEqual(asNaira(50000.5), 50000.5 as Naira);
    assert.throws(() => asNaira(Number.NaN), TypeError);
  });
});

export function runAdminDashboardMoneyTests(): { passed: number; assertions: string[] } {
  const assertions: string[] = [];
  assert.strictEqual(toKobo(50000), 5000000 as Kobo);
  assertions.push('toKobo whole conversion');
  assert.strictEqual(toKobo(19.99), 1999 as Kobo);
  assertions.push('toKobo IEEE-754 drift');
  assert.strictEqual(toKobo(10.555), 1056 as Kobo);
  assertions.push('toKobo > 2 decimals');
  assert.strictEqual(toNaira(5000000), 50000 as Naira);
  assertions.push('toNaira whole conversion');
  assert.strictEqual(formatKobo(5000000), '₦50,000.00');
  assertions.push('formatKobo formatting');
  assert.strictEqual(asKobo(5000000), 5000000 as Kobo);
  assertions.push('asKobo assertions');
  return { passed: assertions.length, assertions };
}
