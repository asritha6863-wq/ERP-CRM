// Money as whole paise (integers) so totals never pick up floating point errors.

const bad = (message) => { throw { statusCode: 400, message }; };

/**
 * "1234.5" / 1234.5 → 123450. Empty → 0. Rounds to the nearest paisa (half up).
 * Rejects negatives and anything that is not a plain number.
 */
export function toPaise(v, label = 'Amount') {
  if (v === undefined || v === null || v === '') return 0;
  const s = String(v).trim();
  if (!/^\d+(\.\d+)?$/.test(s)) bad(`${label} must be a number of 0 or more`);
  const [whole, frac = ''] = s.split('.');
  const three = (frac + '000').slice(0, 3);            // paise + one digit for rounding
  let p = Number(whole) * 100 + Number(three.slice(0, 2));
  if (Number(three[2]) >= 5) p += 1;
  if (!Number.isSafeInteger(p) || p > 99_999_999_999_99) bad(`${label} is too large`);
  return p;
}

/** Quantity / weight in thousandths ("1.25" → 1250), same rules as toPaise. */
export function toMilli(v, label = 'Quantity') {
  if (v === undefined || v === null || v === '') return 0;
  const s = String(v).trim();
  if (!/^\d+(\.\d+)?$/.test(s)) bad(`${label} must be a number of 0 or more`);
  const [whole, frac = ''] = s.split('.');
  const four = (frac + '0000').slice(0, 4);
  let m = Number(whole) * 1000 + Number(four.slice(0, 3));
  if (Number(four[3]) >= 5) m += 1;
  if (!Number.isSafeInteger(m)) bad(`${label} is too large`);
  return m;
}

/** 123450 → "1234.50" (exact; for Decimal columns) */
export function paiseToString(p) {
  const neg = p < 0;
  const a = Math.abs(p);
  return `${neg ? '-' : ''}${Math.floor(a / 100)}.${String(a % 100).padStart(2, '0')}`;
}
/** 1250 → "1.250", -1500 → "-1.500" (exact; for Decimal columns) */
export const milliToString = (m) => {
  const a = Math.abs(m);
  return `${m < 0 ? '-' : ''}${Math.floor(a / 1000)}.${String(a % 1000).padStart(3, '0')}`;
};

/** Decimal / string from the database → paise */
export const dbToPaise = (d) => (d === null || d === undefined ? 0 : toPaiseSigned(String(d)));
function toPaiseSigned(s) {
  const neg = s.startsWith('-');
  const p = toPaise(neg ? s.slice(1) : s);
  return neg ? -p : p;
}

/** a × b / divisor, rounded half up, using integers only */
export function mulDivRound(a, b, divisor) {
  const n = BigInt(a) * BigInt(b);
  const d = BigInt(divisor);
  const q = n / d;
  const r = n % d;
  return Number(r * 2n >= d ? q + 1n : q);
}
