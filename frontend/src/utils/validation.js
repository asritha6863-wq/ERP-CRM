// Field validation shared by lead forms. Mirrors the rules in backend lead.service.js.

// Keeps only digits and drops a +91 / 91 / 0 prefix, so pasted numbers still work.
export function cleanMobile(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return d.slice(0, 10);
}

export const isMobile  = (v) => /^[6-9]\d{9}$/.test(cleanMobile(v));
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
  mobile: (v, { required = true } = {}) => {
    if (!String(v || '').trim()) return required ? 'Mobile number is required' : '';
    return isMobile(v) ? '' : 'Enter a valid 10-digit mobile number starting with 6-9';
  },
  email:   (v) => (!String(v || '').trim() || isEmail(v) ? '' : 'Enter a valid email address'),
  pincode: (v) => (!String(v || '').trim() || isPincode(v) ? '' : 'Pincode must be 6 digits'),
  nonNegative: (v, label) => (v === '' || v === null || v === undefined || +v >= 0 ? '' : `${label} cannot be negative`),
};
