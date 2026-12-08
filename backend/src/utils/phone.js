// Mobile number rules per country. Keep in sync with frontend/src/utils/phone.js.
//
// Storage format:
//   India  → 10 digits, no prefix (e.g. 9876543210), the format used before country codes existed
//   Others → "+" + country code + number (e.g. +971501234567)
export const COUNTRIES = [
  { iso: 'IN', name: 'India',          code: '91',  lengths: [10],    start: /^[6-9]/ },
  { iso: 'AE', name: 'UAE',            code: '971', lengths: [9],     start: /^5/ },
  { iso: 'SA', name: 'Saudi Arabia',   code: '966', lengths: [9],     start: /^5/ },
  { iso: 'QA', name: 'Qatar',          code: '974', lengths: [8],     start: /^[3567]/ },
  { iso: 'KW', name: 'Kuwait',         code: '965', lengths: [8],     start: /^[569]/ },
  { iso: 'OM', name: 'Oman',           code: '968', lengths: [8],     start: /^[79]/ },
  { iso: 'BH', name: 'Bahrain',        code: '973', lengths: [8],     start: /^[36]/ },
  { iso: 'US', name: 'USA / Canada',   code: '1',   lengths: [10],    start: /^[2-9]/ },
  { iso: 'GB', name: 'United Kingdom', code: '44',  lengths: [10],    start: /^7/ },
  { iso: 'SG', name: 'Singapore',      code: '65',  lengths: [8],     start: /^[89]/ },
  { iso: 'MY', name: 'Malaysia',       code: '60',  lengths: [9, 10], start: /^1/ },
  { iso: 'AU', name: 'Australia',      code: '61',  lengths: [9],     start: /^4/ },
  { iso: 'LK', name: 'Sri Lanka',      code: '94',  lengths: [9],     start: /^7/ },
  { iso: 'NP', name: 'Nepal',          code: '977', lengths: [10],    start: /^9/ },
];

const INDIA = COUNTRIES[0];
// Longest codes first so "+971…" is not read as "+97…"
const BY_CODE = [...COUNTRIES].sort((a, b) => b.code.length - a.code.length);

const valid = (country, national) => country.lengths.includes(national.length) && country.start.test(national);

/**
 * Normalises a mobile number to the storage format.
 * Returns null for an empty value, undefined when the number is invalid.
 * Accepts "+<code> <number>", or an Indian number with optional 91 / 0 prefix.
 */
export function normalizeMobile(v) {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  const raw = String(v).trim();
  let digits = raw.replace(/\D/g, '');

  if (raw.startsWith('+') || raw.startsWith('00')) {
    if (raw.startsWith('00')) digits = digits.slice(2);
    const country = BY_CODE.find((c) => digits.startsWith(c.code));
    if (!country) return undefined;
    let national = digits.slice(country.code.length);
    if (national.startsWith('0') && !valid(country, national)) national = national.slice(1); // "+44 07…"
    if (!valid(country, national)) return undefined;
    return country === INDIA ? national : `+${country.code}${national}`;
  }

  // No "+": treat as Indian, as before
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return valid(INDIA, digits) ? digits : undefined;
}

// Error text for an invalid number, naming the country when the code is recognised
export function mobileError(v, label = 'mobile number') {
  const raw = String(v || '').trim();
  if (raw.startsWith('+')) {
    const digits = raw.replace(/\D/g, '');
    const country = BY_CODE.find((c) => digits.startsWith(c.code));
    if (!country) return `Unknown country code in ${label}`;
    return `Enter a valid ${country.name} ${label} (${country.lengths.join(' or ')} digits)`;
  }
  return `Enter a valid 10-digit ${label} starting with 6-9`;
}
