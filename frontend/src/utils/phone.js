// Mobile number rules per country. Keep in sync with backend/src/utils/phone.js.
//
// Stored value:
//   India  → 10 digits (e.g. 9876543210)
//   Others → "+" + country code + number (e.g. +971501234567)
export const COUNTRIES = [
  { iso: 'IN', name: 'India',          code: '91',  flag: '🇮🇳', lengths: [10],    start: /^[6-9]/,   hint: 'starting with 6-9' },
  { iso: 'AE', name: 'UAE',            code: '971', flag: '🇦🇪', lengths: [9],     start: /^5/,       hint: 'starting with 5' },
  { iso: 'SA', name: 'Saudi Arabia',   code: '966', flag: '🇸🇦', lengths: [9],     start: /^5/,       hint: 'starting with 5' },
  { iso: 'QA', name: 'Qatar',          code: '974', flag: '🇶🇦', lengths: [8],     start: /^[3567]/,  hint: 'starting with 3, 5, 6 or 7' },
  { iso: 'KW', name: 'Kuwait',         code: '965', flag: '🇰🇼', lengths: [8],     start: /^[569]/,   hint: 'starting with 5, 6 or 9' },
  { iso: 'OM', name: 'Oman',           code: '968', flag: '🇴🇲', lengths: [8],     start: /^[79]/,    hint: 'starting with 7 or 9' },
  { iso: 'BH', name: 'Bahrain',        code: '973', flag: '🇧🇭', lengths: [8],     start: /^[36]/,    hint: 'starting with 3 or 6' },
  { iso: 'US', name: 'USA / Canada',   code: '1',   flag: '🇺🇸', lengths: [10],    start: /^[2-9]/,   hint: 'not starting with 0 or 1' },
  { iso: 'GB', name: 'United Kingdom', code: '44',  flag: '🇬🇧', lengths: [10],    start: /^7/,       hint: 'starting with 7' },
  { iso: 'SG', name: 'Singapore',      code: '65',  flag: '🇸🇬', lengths: [8],     start: /^[89]/,    hint: 'starting with 8 or 9' },
  { iso: 'MY', name: 'Malaysia',       code: '60',  flag: '🇲🇾', lengths: [9, 10], start: /^1/,       hint: 'starting with 1' },
  { iso: 'AU', name: 'Australia',      code: '61',  flag: '🇦🇺', lengths: [9],     start: /^4/,       hint: 'starting with 4' },
  { iso: 'LK', name: 'Sri Lanka',      code: '94',  flag: '🇱🇰', lengths: [9],     start: /^7/,       hint: 'starting with 7' },
  { iso: 'NP', name: 'Nepal',          code: '977', flag: '🇳🇵', lengths: [10],    start: /^9/,       hint: 'starting with 9' },
];

export const INDIA = COUNTRIES[0];
const BY_CODE = [...COUNTRIES].sort((a, b) => b.code.length - a.code.length);
export const countryByIso = (iso) => COUNTRIES.find((c) => c.iso === iso) || INDIA;

/** Splits a stored value into { country, national } for the input. */
export function parsePhone(value) {
  const raw = String(value || '').trim();
  if (!raw) return { country: INDIA, national: '' };
  const digits = raw.replace(/\D/g, '');
  if (raw.startsWith('+')) {
    const country = BY_CODE.find((c) => digits.startsWith(c.code));
    if (country) return { country, national: digits.slice(country.code.length) };
  }
  // Older records: Indian number, maybe with 91 / 0 in front
  if (digits.length === 12 && digits.startsWith('91')) return { country: INDIA, national: digits.slice(2) };
  if (digits.length === 11 && digits.startsWith('0'))  return { country: INDIA, national: digits.slice(1) };
  return { country: INDIA, national: digits };
}

/** Builds the stored value from a country and the digits typed. */
export function formatPhone(country, national) {
  const d = String(national || '').replace(/\D/g, '');
  if (!d) return '';
  return country.iso === 'IN' ? d : `+${country.code}${d}`;
}

/** Error message for a phone value ('' when fine). */
export function phoneError(value, { required = true, label = 'Mobile number' } = {}) {
  const { country, national } = parsePhone(value);
  if (!national) return required ? `${label} is required` : '';
  const max = Math.max(...country.lengths);
  if (!country.lengths.includes(national.length) || !country.start.test(national)) {
    return `Enter a valid ${country.name} number: ${country.lengths.join(' or ')} digits, ${country.hint}`;
  }
  return national.length > max ? `Too many digits for ${country.name}` : '';
}

export const maxDigits = (country) => Math.max(...country.lengths);
