/**
 * Canonical Money Primitives (Step 2 — Branded Kobo / Naira Boundary)
 *
 * Single source of truth for Kobo <-> Naira conversions and Kobo-to-Naira display formatting.
 * Raw `/ 100` and `* 100` arithmetic is banned outside this module via ESLint
 * `no-restricted-syntax`.
 */

export type Kobo = number & { readonly __brand: 'Kobo' };
export type Naira = number & { readonly __brand: 'Naira' };

export interface FormatNairaOptions {
  minimumFractionDigits?: number;
  maximumFractionDigits?: number;
  includeSymbol?: boolean;
}

/**
 * Type guard verifying a value is a finite safe integer suitable as Kobo.
 */
export function isKobo(value: unknown): value is Kobo {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

/**
 * Asserts that `value` is already a safe integer Kobo amount and brands it as `Kobo`.
 * Never performs `* 100` multiplication.
 */
export function asKobo(value: number): Kobo {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new TypeError(`Invalid Kobo amount: expected a safe integer, received ${String(value)}`);
  }
  return value as Kobo;
}

/**
 * Asserts that `value` is a finite Naira number and brands it as `Naira`.
 */
export function asNaira(value: number): Naira {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`Invalid Naira amount: expected a finite number, received ${String(value)}`);
  }
  return value as Naira;
}

/**
 * Converts a Naira amount (major unit) into Kobo (minor unit).
 * - Rejects NaN, Infinity, or non-numeric inputs.
 * - Rounds safely to the nearest integer Kobo (`Math.round(naira * 100)`),
 *   handling both IEEE-754 drift (e.g. `19.99 * 100 -> 1999`) and computed
 *   percentage/FX Naira amounts without throwing on > 2 decimal places.
 * - Asserts the resulting Kobo integer is within `Number.MAX_SAFE_INTEGER`.
 */
export function toKobo(naira: Naira | number): Kobo {
  if (typeof naira !== 'number' || !Number.isFinite(naira)) {
    throw new TypeError(`toKobo: expected a finite Naira number, received ${String(naira)}`);
  }
  const scaled = naira * 100;
  const rounded = Math.round(scaled);
  if (Math.abs(scaled - rounded) > 1e-4) {
    // eslint-disable-next-line no-console
    if (typeof import.meta !== 'undefined' && (import.meta as any).env?.DEV) {

      console.warn(`[MONEY:PRECISION] toKobo: Naira amount ${naira} has >2 decimal places. Rounded to ${rounded} Kobo.`);

    }
  }
  if (!Number.isSafeInteger(rounded)) {
    throw new RangeError(`toKobo: resulting Kobo value ${rounded} exceeds safe integer bounds`);
  }
  return rounded as Kobo;
}

/**
 * Converts an integer Kobo amount (minor unit) into Naira (major unit).
 * - Asserts `kobo` is a safe integer so fractional Naira values cannot be accidentally divided twice.
 */
export function toNaira(kobo: Kobo | number): Naira {
  if (typeof kobo !== 'number' || !Number.isSafeInteger(kobo)) {
    throw new TypeError(`toNaira: expected a safe integer Kobo amount, received ${String(kobo)}`);
  }
  return (kobo / 100) as Naira;
}

/**
 * Formats an integer Kobo amount as a human-readable Naira currency string (e.g. `₦50,000.00`).
 * Named `formatKobo` (and aliased as `formatNairaFromKobo`) so it never collides with
 * Naira-input formatters.
 */
export function formatKobo(kobo: Kobo | number, options: FormatNairaOptions = {}): string {
  const naira = toNaira(kobo);
  const {
    minimumFractionDigits = 2,
    maximumFractionDigits = 2,
    includeSymbol = true
  } = options;

  const isNegative = naira < 0;
  const formatted = Math.abs(naira).toLocaleString('en-NG', {
    minimumFractionDigits,
    maximumFractionDigits
  });

  if (!includeSymbol) {
    return isNegative ? `-${formatted}` : formatted;
  }
  return isNegative ? `-₦${formatted}` : `₦${formatted}`;
}

export const formatNairaFromKobo = formatKobo;
