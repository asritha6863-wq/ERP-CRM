import { useState, useEffect } from 'react';
import { COUNTRIES, parsePhone, formatPhone, maxDigits, countryByIso } from '../../utils/phone.js';

/**
 * Mobile number with a country code dropdown.
 * value / onChange use the stored format: Indian numbers as 10 digits, others as "+<code><number>".
 * Pasting a full number with "+<code>" switches the country automatically.
 */
export default function PhoneInput({ value, onChange, placeholder = 'Mobile number', invalid = false, id, autoFocus }) {
  const [country, setCountry] = useState(() => parsePhone(value).country);
  const national = parsePhone(value).national;

  // Follow the country of a value loaded from outside (e.g. opening a lead for edit)
  useEffect(() => {
    if (value) setCountry(parsePhone(value).country);
  }, [value]);

  const typed = (text) => {
    const raw = text.trim();
    if (raw.startsWith('+') || raw.startsWith('00')) {
      // Full international number pasted: work out the country from it
      const parsed = parsePhone(raw.startsWith('00') ? `+${raw.slice(2)}` : raw);
      setCountry(parsed.country);
      onChange(formatPhone(parsed.country, parsed.national.slice(0, maxDigits(parsed.country))));
      return;
    }
    let d = raw.replace(/\D/g, '');
    // Indian numbers pasted with 91 / 0 in front
    if (country.iso === 'IN' && d.length > 10) {
      if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
      else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
    }
    onChange(formatPhone(country, d.slice(0, maxDigits(country))));
  };

  const pickCountry = (iso) => {
    const c = countryByIso(iso);
    setCountry(c);
    onChange(formatPhone(c, national.slice(0, maxDigits(c))));
  };

  const border = invalid ? 'border-red-400' : 'border-gray-300';
  return (
    <div className="flex min-w-0">
      <select value={country.iso} onChange={(e) => pickCountry(e.target.value)} aria-label="Country code"
        className={`shrink-0 w-[5.75rem] rounded-l-lg border ${border} border-r-0 bg-gray-50 pl-2 pr-1 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-brand-400 focus:z-10`}>
        {COUNTRIES.map((c) => <option key={c.iso} value={c.iso}>{c.flag} +{c.code}</option>)}
      </select>
      <input id={id} value={national} onChange={(e) => typed(e.target.value)} autoFocus={autoFocus}
        type="tel" inputMode="tel" autoComplete="tel-national" placeholder={placeholder}
        maxLength={maxDigits(country) + 6}
        className={`flex-1 min-w-0 rounded-r-lg border ${border} bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400`} />
    </div>
  );
}
