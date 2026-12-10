import { Prisma } from '@prisma/client';
import prisma from '../utils/prisma.js';

/**
 * User Setup wizard fields besides name / email / role / access:
 * employee code, phone, extra branches (scope), HRMS profile and salary bank details.
 * clean() returns only the fields present in the body, so older clients that don't send them keep working.
 */

const bad = (message) => { throw { statusCode: 400, message }; };
const text = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const day = (v, label) => {
  if (!v) return null;
  const s = String(v).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(new Date(`${s}T00:00:00Z`).getTime())) bad(`${label} is not a valid date`);
  return s;
};

export const EMPLOYMENT = ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN'];
const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const UPI_RE = /^[A-Za-z0-9._-]{2,}@[A-Za-z]{2,}$/;

export async function clean(b, id) {
  const data = {};
  if (b.employeeCode !== undefined) {
    const code = text(b.employeeCode, 20)?.toUpperCase() || null;
    if (code && !/^[A-Z0-9/_-]+$/.test(code)) bad('Employee code: letters, numbers, / - and _ only');
    if (code && (await prisma.user.findFirst({ where: { employeeCode: code, ...(id && { NOT: { id } }) }, select: { id: true } }))) bad(`Employee code ${code} is already used`);
    data.employeeCode = code;
  }
  if (b.phone !== undefined) {
    const p = text(b.phone, 20)?.replace(/[\s-]/g, '') || null;
    if (p && !/^\+?\d{10,15}$/.test(p)) bad('Phone must be 10 to 15 digits');
    data.phone = p;
  }
  if (b.branchIds !== undefined) {
    const list = [...new Set((Array.isArray(b.branchIds) ? b.branchIds : []).filter((x) => typeof x === 'string' && x && x !== b.branchId))].slice(0, 100);
    if (list.length && (await prisma.branch.count({ where: { id: { in: list } } })) !== list.length) bad('One of the selected branches was not found');
    data.branchIds = list.length ? list : Prisma.DbNull;
  }
  if (b.hrms !== undefined) {
    const h = b.hrms || {};
    const pan = text(h.pan, 10)?.toUpperCase() || null;
    if (pan && !PAN_RE.test(pan)) bad('PAN must be 10 characters like ABCDE1234F');
    if (h.employmentType && !EMPLOYMENT.includes(h.employmentType)) bad('Choose the employment type');
    const out = { designation: text(h.designation, 60), department: text(h.department, 60), joiningDate: day(h.joiningDate, 'Joining date'), employmentType: h.employmentType || null,
      pan, emergencyContact: text(h.emergencyContact, 80), address: text(h.address, 300) };
    data.hrms = Object.values(out).some(Boolean) ? out : Prisma.DbNull;
  }
  if (b.bankDetails !== undefined) {
    const k = b.bankDetails || {};
    const accountNo = text(k.accountNo, 20)?.replace(/\s/g, '') || null;
    const ifsc = text(k.ifsc, 11)?.toUpperCase() || null;
    const upiId = text(k.upiId, 60) || null;
    if (accountNo && !/^\d{6,18}$/.test(accountNo)) bad('Account number must be 6 to 18 digits');
    if (ifsc && !IFSC_RE.test(ifsc)) bad('IFSC must look like SBIN0001234');
    if (accountNo && !ifsc) bad('Enter the IFSC for the bank account');
    if (upiId && !UPI_RE.test(upiId)) bad('UPI id must look like name@bank');
    const out = { accountName: text(k.accountName, 80), accountNo, ifsc, bankName: text(k.bankName, 80), upiId };
    data.bankDetails = Object.values(out).some(Boolean) ? out : Prisma.DbNull;
  }
  return data;
}

/** Lists show only the last 4 digits of the salary account */
export const masked = (bank) => (bank?.accountNo ? { ...bank, accountNo: `${'•'.repeat(Math.max(0, bank.accountNo.length - 4))}${bank.accountNo.slice(-4)}` } : bank || null);
