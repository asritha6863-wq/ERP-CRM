import { describe, it, expect } from 'vitest';
import { normalizeMobile, mobileError } from '../utils/phone.js';

describe('normalizeMobile', () => {
  it('keeps Indian numbers as 10 digits, as before country codes', () => {
    expect(normalizeMobile('9876543210')).toBe('9876543210');
    expect(normalizeMobile('+91 98765 43210')).toBe('9876543210');
    expect(normalizeMobile('919876543210')).toBe('9876543210');
    expect(normalizeMobile('09876543210')).toBe('9876543210');
  });

  it('stores other countries with their code', () => {
    expect(normalizeMobile('+971 50 123 4567')).toBe('+971501234567');
    expect(normalizeMobile('00971501234567')).toBe('+971501234567');
    expect(normalizeMobile('+966 5 1234 5678')).toBe('+966512345678');
    expect(normalizeMobile('+974 3312 3456')).toBe('+97433123456');
    expect(normalizeMobile('+1 (415) 555-0123')).toBe('+14155550123');
    expect(normalizeMobile('+44 07911 123456')).toBe('+447911123456'); // leading 0 after code is dropped
    expect(normalizeMobile('+60 12 345 6789')).toBe('+60123456789');
    expect(normalizeMobile('+60 11 2345 6789')).toBe('+601123456789');
  });

  it('rejects numbers with the wrong length or starting digit', () => {
    expect(normalizeMobile('5876543210')).toBeUndefined();      // India must start 6-9
    expect(normalizeMobile('98765')).toBeUndefined();
    expect(normalizeMobile('+971 40 123 4567')).toBeUndefined(); // UAE mobiles start with 5
    expect(normalizeMobile('+971 50 123 456')).toBeUndefined();  // one digit short
    expect(normalizeMobile('+999 123456789')).toBeUndefined();   // unknown code
  });

  it('treats empty as no number', () => {
    expect(normalizeMobile('')).toBeNull();
    expect(normalizeMobile(null)).toBeNull();
  });

  it('names the country in the error', () => {
    expect(mobileError('+971 40 123 4567')).toBe('Enter a valid UAE mobile number (9 digits)');
    expect(mobileError('12345')).toBe('Enter a valid 10-digit mobile number starting with 6-9');
  });
});
