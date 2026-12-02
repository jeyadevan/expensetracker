/**
 * BigInt fixed-point (18 decimals) for the few calculations that need
 * non-integer intermediates: EMI amortisation and inflation compounding.
 * Results are converted back to integer paise exactly once, at the end.
 */

export type Fixed = bigint;

export const SCALE = 10n ** 18n;
export const ONE: Fixed = SCALE;

export function fromInt(n: number): Fixed {
  return BigInt(n) * SCALE;
}

/** Rate in basis points → fixed fraction (920 bps → 0.092). */
export function fromBps(b: number, divisor = 1): Fixed {
  return divRoundBig(BigInt(b) * SCALE, 10_000n * BigInt(divisor));
}

function divRoundBig(a: bigint, b: bigint): bigint {
  const neg = (a < 0n) !== (b < 0n);
  const aa = a < 0n ? -a : a;
  const bb = b < 0n ? -b : b;
  const q = (2n * aa + bb) / (2n * bb);
  return neg ? -q : q;
}

export function mul(a: Fixed, b: Fixed): Fixed {
  return divRoundBig(a * b, SCALE);
}

export function div(a: Fixed, b: Fixed): Fixed {
  if (b === 0n) throw new Error("fixed division by zero");
  return divRoundBig(a * SCALE, b);
}

export function pow(base: Fixed, n: number): Fixed {
  if (!Number.isInteger(n) || n < 0) throw new Error("pow exponent must be a non-negative integer");
  let result = ONE;
  let b = base;
  let e = n;
  while (e > 0) {
    if (e & 1) result = mul(result, b);
    b = mul(b, b);
    e >>= 1;
  }
  return result;
}

/** n-th root via Newton's method, for x > 0. */
export function nthRoot(x: Fixed, n: number): Fixed {
  if (x <= 0n) throw new Error("nthRoot needs x > 0");
  if (n === 1) return x;
  const N = BigInt(n);
  let g = x > ONE ? ONE + (x - ONE) / N : x; // decent starting guess near 1
  for (let i = 0; i < 200; i++) {
    const next = divRoundBig((N - 1n) * g + div(x, pow(g, n - 1)), N);
    const diff = next > g ? next - g : g - next;
    g = next;
    if (diff <= 1n) break;
  }
  return g;
}

export function toPaiseRound(x: Fixed): number {
  return Number(divRoundBig(x, SCALE));
}

export function toPaiseCeil(x: Fixed): number {
  if (x <= 0n) return -Number(-x / SCALE);
  return Number((x + SCALE - 1n) / SCALE);
}
