// Field validation shared by lead forms. Mirrors the rules in backend lead.service.js.
// Mobile numbers have per-country rules in utils/phone.js.
import { phoneError } from './phone.js';

export const isEmail   = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v).trim());
export const isPincode = (v) => /^[1-9]\d{5}$/.test(String(v).trim());
export const isName    = (v) => /^[\p{L}][\p{L} .'-]*$/u.test(String(v).trim());

// Each rule returns an error message, or '' when the value is fine.
export const rules = {
  name: (v) => {
    if (!String(v || '').trim()) return 'Customer name is required';
    if (String(v).trim().length < 2) return 'Name must be at least 2 letters';
    if (!isName(v)) return 'Name can only contain letters, spaces, dots and hyphens';
    return '';
  },
  mobile: (v, { required = true, label = 'Mobile number' } = {}) => phoneError(v, { required, label }),
  email:   (v) => (!String(v || '').trim() || isEmail(v) ? '' : 'Enter a valid email address'),
  pincode: (v) => (!String(v || '').trim() || isPincode(v) ? '' : 'Pincode must be 6 digits'),
  nonNegative: (v, label) => (v === '' || v === null || v === undefined || +v >= 0 ? '' : `${label} cannot be negative`),
};
