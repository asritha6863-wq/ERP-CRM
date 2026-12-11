import prisma from '../../utils/prisma.js';
import { toPaise, toMilli, paiseToString, milliToString, dbToPaise, mulDivRound } from './money.js';

const bad = (message) => { throw { statusCode: 400, message }; };
const notFound = (message) => { throw { statusCode: 404, message }; };

// State the company is registered in: same-state notes split GST into CGST + SGST, others use IGST
export const COMPANY_STATE = (process.env.COMPANY_STATE || 'KERALA').toUpperCase();

export const INDIAN_STATES = [
  'ANDAMAN AND NICOBAR ISLANDS', 'ANDHRA PRADESH', 'ARUNACHAL PRADESH', 'ASSAM', 'BIHAR', 'CHANDIGARH', 'CHHATTISGARH',
  'DADRA AND NAGAR HAVELI AND DAMAN AND DIU', 'DELHI', 'GOA', 'GUJARAT', 'HARYANA', 'HIMACHAL PRADESH', 'JAMMU AND KASHMIR',
  'JHARKHAND', 'KARNATAKA', 'KERALA', 'LADAKH', 'LAKSHADWEEP', 'MADHYA PRADESH', 'MAHARASHTRA', 'MANIPUR', 'MEGHALAYA',
  'MIZORAM', 'NAGALAND', 'ODISHA', 'PUDUCHERRY', 'PUNJAB', 'RAJASTHAN', 'SIKKIM', 'TAMIL NADU', 'TELANGANA', 'TRIPURA',
  'UTTAR PRADESH', 'UTTARAKHAND', 'WEST BENGAL',
];

export const GROUP_LABELS = {
  CAPITAL_ACCOUNT: 'Capital Account', RESERVES_SURPLUS: 'Reserves & Surplus', LOANS_LIABILITY: 'Loans (Liability)',
  CURRENT_LIABILITIES: 'Current Liabilities', SUNDRY_CREDITORS: 'Sundry Creditors', DUTIES_TAXES: 'Duties & Taxes',
  PROVISIONS: 'Provisions', FIXED_ASSETS: 'Fixed Assets', INVESTMENTS: 'Investments', CURRENT_ASSETS: 'Current Assets',
  SUNDRY_DEBTORS: 'Sundry Debtors', BANK_ACCOUNTS: 'Bank Accounts', CASH_IN_HAND: 'Cash-in-Hand', STOCK_IN_HAND: 'Stock-in-Hand',
  LOANS_ADVANCES_ASSET: 'Loans & Advances (Asset)', SALES_ACCOUNTS: 'Sales Accounts', PURCHASE_ACCOUNTS: 'Purchase Accounts',
  DIRECT_INCOMES: 'Direct Incomes', INDIRECT_INCOMES: 'Indirect Incomes', DIRECT_EXPENSES: 'Direct Expenses', INDIRECT_EXPENSES: 'Indirect Expenses',
};
const GROUPS = Object.keys(GROUP_LABELS);

// Accounts the app creates itself for automatic note postings
const SYSTEM_ACCOUNTS = {
  SALES:             ['Sales', 'SALES_ACCOUNTS'],
  SALES_RETURNS:     ['Sales Returns', 'SALES_ACCOUNTS'],
  PURCHASE:          ['Purchase', 'PURCHASE_ACCOUNTS'],
  PURCHASE_RETURNS:  ['Purchase Returns', 'PURCHASE_ACCOUNTS'],
  OLD_GOLD_PURCHASE: ['Old Gold Purchase', 'PURCHASE_ACCOUNTS'],
  OLD_GOLD_SALES:    ['Old Gold Sales', 'SALES_ACCOUNTS'],
  REPAIR_INCOME:     ['Repair Income', 'SALES_ACCOUNTS'],
  SCHEME_DEPOSITS:   ['Customer Scheme Deposits', 'CURRENT_LIABILITIES'],
  SCHEME_BONUS:      ['Scheme Bonus', 'INDIRECT_EXPENSES'],
  SCHEME_DEDUCTIONS: ['Scheme Closure Deductions', 'INDIRECT_INCOMES'],
  GST_INPUT_CGST:    ['Input CGST', 'DUTIES_TAXES'],
  GST_INPUT_SGST:    ['Input SGST', 'DUTIES_TAXES'],
  GST_INPUT_IGST:    ['Input IGST', 'DUTIES_TAXES'],
  GST_OUTPUT_CGST:   ['Output CGST', 'DUTIES_TAXES'],
  GST_OUTPUT_SGST:   ['Output SGST', 'DUTIES_TAXES'],
  GST_OUTPUT_IGST:   ['Output IGST', 'DUTIES_TAXES'],
  GST_RCM_PAYABLE:   ['GST Payable (Reverse Charge)', 'DUTIES_TAXES'],
  TDS_PAYABLE:       ['TDS Payable', 'DUTIES_TAXES'],
  ROUND_OFF:         ['Round Off', 'INDIRECT_EXPENSES'],
  OPENING_DIFF:      ['Difference in Opening Balances', 'CAPITAL_ACCOUNT'],
};

const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const GST_RATES = [0, 0.25, 3, 5, 12, 18, 28];
const text = (v, max, label) => {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  if (s.length > max) bad(`${label} must be at most ${max} characters`);
  return s || null;
};
const day = (v, label, { required = false } = {}) => {
  if (!v) { if (required) bad(`${label} is required`); return null; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v))) bad(`${label} must be a date`);
  const d = new Date(`${v}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) bad(`${label} must be a date`);
  return d;
};
const iso = (d) => (d ? d.toISOString().slice(0, 10) : null);
const money = (d) => (d === null || d === undefined ? null : dbToPaise(d) / 100);

// ── Accounts ─────────────────────────────────────────────

export async function listAccounts(q = {}) {
  const and = [];
  const search = (q.search || '').trim();
  if (search) and.push({ OR: [{ name: { contains: search, mode: 'insensitive' } }, { code: { contains: search, mode: 'insensitive' } }] });
  const groups = String(q.groups || '').split(',').filter((g) => GROUPS.includes(g));
  if (groups.length) and.push({ group: { in: groups } });
  if (q.active === 'true') and.push({ isActive: true });
  const rows = await prisma.financeAccount.findMany({
    where: and.length ? { AND: and } : {}, orderBy: [{ group: 'asc' }, { name: 'asc' }], take: 1000,
  });
  const used = rows.length ? await prisma.voucherLine.groupBy({ by: ['accountId'], where: { accountId: { in: rows.map((r) => r.id) } }, _count: { _all: true } }) : [];
  const usedBy = new Map(used.map((u) => [u.accountId, u._count._all]));
  return rows.map((r) => ({ ...r, groupLabel: GROUP_LABELS[r.group], entries: usedBy.get(r.id) || 0 }));
}

function cleanAccount(b, existing) {
  const name = text(b.name, 100, 'Account name');
  if (!name) bad('Account name is required');
  const group = b.group || existing?.group;
  if (!GROUPS.includes(group)) bad('Choose an account group');
  const gstin = text(b.gstin, 15, 'GSTIN')?.toUpperCase() || null;
  if (gstin && !GSTIN_RE.test(gstin)) bad('GSTIN must be 15 characters, e.g. 32ABCDE1234F1Z5');
  const state = text(b.state, 60, 'State')?.toUpperCase() || null;
  if (state && !INDIAN_STATES.includes(state)) bad('Choose a state from the list');
  const pincode = text(b.pincode, 6, 'Pincode');
  if (pincode && !/^[1-9]\d{5}$/.test(pincode)) bad('Pincode must be 6 digits');
  const code = text(b.code, 20, 'Code')?.toUpperCase() || null;
  if (code && !/^[A-Z0-9][A-Z0-9_-]*$/.test(code)) bad('Code can only use letters, numbers, - and _');
  return { name, group, gstin, state, pincode, code, address: text(b.address, 300, 'Address'), ...(b.isActive !== undefined && { isActive: !!b.isActive }) };
}

async function checkAccountUnique(data, id) {
  const dupName = await prisma.financeAccount.findFirst({ where: { group: data.group, name: { equals: data.name, mode: 'insensitive' }, ...(id && { NOT: { id } }) } });
  if (dupName) bad(`"${data.name}" already exists in ${GROUP_LABELS[data.group]}`);
  if (data.code) {
    const dupCode = await prisma.financeAccount.findFirst({ where: { code: data.code, ...(id && { NOT: { id } }) } });
    if (dupCode) bad(`Code ${data.code} is already used`);
  }
}

export async function createAccount(body) {
  const data = cleanAccount(body);
  await checkAccountUnique(data);
  return prisma.financeAccount.create({ data });
}

export async function updateAccount(id, body) {
  const existing = await prisma.financeAccount.findUnique({ where: { id } });
  if (!existing) notFound('Account not found');
  const data = cleanAccount(body, existing);
  if (existing.systemKey && data.group !== existing.group) bad('The group of a system account cannot be changed');
  if (data.group !== existing.group && (await prisma.voucherLine.count({ where: { accountId: id } }))) {
    bad('This account already has entries, so its group cannot be changed');
  }
  await checkAccountUnique(data, id);
  return prisma.financeAccount.update({ where: { id }, data });
}

export async function deleteAccount(id) {
  const existing = await prisma.financeAccount.findUnique({ where: { id } });
  if (!existing) notFound('Account not found');
  if (existing.systemKey) bad('System accounts cannot be deleted');
  const entries = await prisma.voucherLine.count({ where: { accountId: id } });
  const notes = await prisma.voucher.count({ where: { partyAccountId: id } });
  if (entries || notes) bad(`This account is used in ${entries + notes} entr${entries + notes === 1 ? 'y' : 'ies'}. Set it inactive instead.`);
  await prisma.financeAccount.delete({ where: { id } });
  return { deleted: true };
}

async function systemAccount(db, key) {
  const [name, group] = SYSTEM_ACCOUNTS[key];
  const found = await db.financeAccount.findUnique({ where: { systemKey: key } });
  if (found) return found;
  // An account with the same name may already exist (made by hand); adopt it instead of failing on the unique name
  const same = await db.financeAccount.findFirst({ where: { group, name: { equals: name, mode: 'insensitive' } } });
  if (same) return db.financeAccount.update({ where: { id: same.id }, data: { systemKey: key } });
  return db.financeAccount.create({ data: { name, group, systemKey: key } });
}

// ── Voucher numbers ──────────────────────────────────────

const PREFIX = { CAPITAL_JOURNAL: 'CJV', DEBIT_NOTE: 'DN', CREDIT_NOTE: 'CN', JOURNAL: 'JV', CONTRA: 'CTR', PAYMENT: 'PV', RECEIPT: 'RV', PETTY_CASH: 'PCE', VENDOR_INVOICE: 'VI', PURCHASE: 'PUR', PURCHASE_RETURN: 'PRT', SALES: 'SAL' };

/** Indian financial year (April–March) of a date, e.g. 2026-12-08 → "2026-27" */
export function financialYear(date) {
  const y = date.getUTCFullYear();
  const start = date.getUTCMonth() >= 3 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

async function nextVoucherNo(db, type, fy) {
  const last = await db.voucher.findFirst({ where: { type, financialYear: fy }, orderBy: { createdAt: 'desc' }, select: { voucherNo: true } });
  const seq = last ? Number(last.voucherNo.split('/').pop()) || 0 : 0;
  return `${PREFIX[type]}/${fy}/${String(seq + 1).padStart(4, '0')}`;
}

// Creates a voucher, retrying if two users take the same number at the same moment
/**
 * Refuses a date inside a closed financial year (Finance → Master → Financial Year Settings).
 * Every path that writes or cancels a voucher calls this inside its transaction.
 */
export async function assertOpenDate(db, date) {
  if (!date) return;
  const fy = await db.financialYear.findFirst({ where: { status: 'CLOSED', startDate: { lte: date }, endDate: { gte: date } }, select: { name: true } });
  if (fy) bad(`${fy.name} is closed. Reopen it in Financial Year Settings to post or cancel entries dated ${date.toISOString().slice(0, 10)}.`);
}

async function createWithNumber(build) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await prisma.$transaction(async (tx) => build(tx));
    } catch (e) {
      if (e?.code === 'P2002' && String(e?.meta?.target || '').includes('voucherNo')) continue;
      throw e;
    }
  }
  throw { statusCode: 409, message: 'Could not get a voucher number; please try again' };
}

async function checkBranch(branchId) {
  if (!branchId) return null;
  if (!(await prisma.branch.count({ where: { id: branchId } }))) bad('Branch not found');
  return branchId;
}

// ── Capital journal ──────────────────────────────────────

/** Body: { date, branchId?, referenceNo?, narration?, lines: [{ accountId, debit, credit, weight?, narration? }] } */
export const createCapitalJournal = (user, b) => createJournal('CAPITAL_JOURNAL', user, b);
/** General journal voucher: same rules as the capital journal, without metal weight */
export const createJournalVoucher = (user, b) => createJournal('JOURNAL', user, { ...b, lines: (b.lines || []).map((l) => l && { ...l, weight: undefined }) });

async function createJournal(type, user, b) {
  const date = day(b.date, 'Voucher date', { required: true });
  const branchId = await checkBranch(b.branchId);
  const referenceNo = text(b.referenceNo, 40, 'Reference no');
  const narration = text(b.narration, 500, 'Narration');
  const raw = Array.isArray(b.lines) ? b.lines.filter((l) => l && (l.accountId || l.debit || l.credit)) : [];
  if (raw.length < 2) bad('A journal needs at least two lines');
  if (raw.length > 100) bad('At most 100 lines');

  const lines = raw.map((l, i) => {
    const row = `Line ${i + 1}`;
    if (!l.accountId) bad(`${row}: choose an account`);
    const debit = toPaise(l.debit, `${row} debit`);
    const credit = toPaise(l.credit, `${row} credit`);
    if (debit && credit) bad(`${row}: enter either a debit or a credit, not both`);
    if (!debit && !credit) bad(`${row}: enter a debit or a credit amount`);
    const weight = l.weight === undefined || l.weight === null || l.weight === '' ? null : toMilli(l.weight, `${row} weight`);
    return { accountId: l.accountId, debit, credit, weight, narration: text(l.narration, 200, `${row} narration`), sortOrder: i };
  });
  const dr = lines.reduce((s, l) => s + l.debit, 0);
  const cr = lines.reduce((s, l) => s + l.credit, 0);
  if (dr !== cr) bad(`Total debits (₹${paiseToString(dr)}) must equal total credits (₹${paiseToString(cr)})`);

  const ids = [...new Set(lines.map((l) => l.accountId))];
  const accounts = await prisma.financeAccount.findMany({ where: { id: { in: ids } }, select: { id: true, isActive: true, name: true } });
  if (accounts.length !== ids.length) bad('One of the accounts was not found');
  const inactive = accounts.find((a) => !a.isActive);
  if (inactive) bad(`Account "${inactive.name}" is inactive`);

  const fy = financialYear(date);
  return createWithNumber(async (tx) => {
    await assertOpenDate(tx, date);
    const voucher = await tx.voucher.create({
      data: {
        type, voucherNo: await nextVoucherNo(tx, type, fy), financialYear: fy,
        date, branchId, referenceNo, narration, total: paiseToString(dr), createdById: user.id,
        lines: { create: lines.map((l) => ({ ...l, debit: paiseToString(l.debit), credit: paiseToString(l.credit), weight: l.weight === null ? null : milliToString(l.weight) })) },
      },
    });
    return { id: voucher.id, voucherNo: voucher.voucherNo };
  });
}

// ── Contra and payment ───────────────────────────────────

const CASH_BANK = ['CASH_IN_HAND', 'BANK_ACCOUNTS'];
export const ATTACHMENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
export const ATTACHMENT_MAX = 5 * 1024 * 1024;

/** Today's date in India; contra and payment dates are locked to it */
export const todayIST = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

async function usableAccount(id, label) {
  if (!id) bad(`Select the ${label}`);
  const a = await prisma.financeAccount.findUnique({ where: { id } });
  if (!a) bad(`${label[0].toUpperCase()}${label.slice(1)} not found`);
  if (!a.isActive) bad(`Account "${a.name}" is inactive`);
  return a;
}

/** Two-line voucher: `drId` debited and `crId` credited with the same amount */
async function createTransfer(type, user, b, { dr, cr, attachment }) {
  if (b.date && b.date !== todayIST()) bad(`The voucher date is locked to today (${todayIST()})`);
  const date = day(todayIST(), 'Voucher date', { required: true });
  const branchId = await checkBranch(b.branchId || null);
  const amount = toPaise(b.amount, 'Amount');
  if (amount <= 0) bad('Enter an amount more than ₹0');
  const fy = financialYear(date);
  return createWithNumber(async (tx) => {
    await assertOpenDate(tx, date);
    const voucher = await tx.voucher.create({
      data: {
        type, voucherNo: await nextVoucherNo(tx, type, fy), financialYear: fy, date, branchId,
        referenceNo: text(b.referenceNo, 40, 'Reference no'), narration: text(b.narration, 500, 'Narration'),
        total: paiseToString(amount), createdById: user.id,
        lines: { create: [
          { accountId: dr.id, debit: paiseToString(amount), credit: '0.00', sortOrder: 0 },
          { accountId: cr.id, debit: '0.00', credit: paiseToString(amount), sortOrder: 1 },
        ] },
        ...(attachment && { attachment: { create: attachment } }),
      },
    });
    return { id: voucher.id, voucherNo: voucher.voucherNo };
  });
}

/** Contra: money moved between cash and bank ledgers. Body: { amount, fromAccountId, toAccountId, referenceNo?, narration?, branchId? } */
export async function createContra(user, b) {
  const from = await usableAccount(b.fromAccountId, 'source account');
  const to = await usableAccount(b.toAccountId, 'destination account');
  if (!CASH_BANK.includes(from.group) || !CASH_BANK.includes(to.group)) bad('Contra entries are only between cash and bank accounts');
  if (from.id === to.id) bad('Source and destination must be different accounts');
  return createTransfer('CONTRA', user, b, { dr: to, cr: from });
}

/**
 * Payment: cash / bank (credit) paid to an expense or party (debit).
 * Body: { amount, sourceAccountId, destinationAccountId, referenceNo?, narration?, branchId? }; file = optional multer file
 */
export async function createPayment(user, b, file) {
  const source = await usableAccount(b.sourceAccountId, 'payment source');
  const dest = await usableAccount(b.destinationAccountId, 'destination');
  if (!CASH_BANK.includes(source.group)) bad('The payment source must be a cash or bank account');
  if (CASH_BANK.includes(dest.group)) bad('Use a contra entry to move money between cash and bank accounts');
  if (dest.systemKey) bad('Choose an expense or party account, not a system account');
  return createTransfer('PAYMENT', user, b, { dr: dest, cr: source, attachment: readAttachment(file) });
}

function readAttachment(file) {
  if (!file) return null;
  if (!ATTACHMENT_TYPES.includes(file.mimetype)) bad('Attachment must be a PDF, JPG, PNG or WEBP file');
  if (file.size > ATTACHMENT_MAX) bad('Attachment must be 5 MB or smaller');
  return { fileName: String(file.originalname || 'attachment').slice(0, 120), mimeType: file.mimetype, size: file.size, data: file.buffer };
}

/** Receipt: money received into cash / bank (debit) from a party, income or opening ledger (credit).
 *  Body: { amount, depositAccountId, sourceAccountId, referenceNo?, narration?, branchId? } */
export async function createReceipt(user, b) {
  const source = await usableAccount(b.sourceAccountId, 'revenue source');
  const deposit = await usableAccount(b.depositAccountId, 'deposit account');
  if (!CASH_BANK.includes(deposit.group)) bad('The deposit account must be a cash or bank account');
  if (CASH_BANK.includes(source.group)) bad('Use a contra entry to move money between cash and bank accounts');
  if (source.systemKey) bad('Choose a party, income or opening ledger, not a system account');
  return createTransfer('RECEIPT', user, b, { dr: deposit, cr: source });
}

/** Petty cash: several small expenses paid out of one cash-in-hand account.
 *  Body: { cashAccountId, payee?, referenceNo?, narration?, branchId?, lines: [{ accountId, amount, narration? }] } */
export async function createPettyCash(user, b) {
  if (b.date && b.date !== todayIST()) bad(`The voucher date is locked to today (${todayIST()})`);
  const date = day(todayIST(), 'Voucher date', { required: true });
  const branchId = await checkBranch(b.branchId || null);
  const cash = await usableAccount(b.cashAccountId, 'cash account');
  if (cash.group !== 'CASH_IN_HAND') bad('Petty cash must be paid from a cash-in-hand account');
  const raw = Array.isArray(b.lines) ? b.lines.filter((l) => l && (l.accountId || l.amount)) : [];
  if (!raw.length) bad('Add at least one expense line');
  if (raw.length > 50) bad('At most 50 expense lines');
  const lines = [];
  for (const [i, l] of raw.entries()) {
    const row = `Line ${i + 1}`;
    const acc = await usableAccount(l.accountId, `${row.toLowerCase()} expense ledger`);
    if (CASH_BANK.includes(acc.group)) bad(`${row}: use a contra entry for cash or bank accounts`);
    if (acc.systemKey) bad(`${row}: choose an expense ledger, not a system account`);
    const amount = toPaise(l.amount, `${row} amount`);
    if (amount <= 0) bad(`${row}: enter an amount more than ₹0`);
    lines.push({ accountId: acc.id, amount, narration: text(l.narration, 200, `${row} note`) });
  }
  const total = lines.reduce((s, l) => s + l.amount, 0);
  const fy = financialYear(date);
  return createWithNumber(async (tx) => {
    await assertOpenDate(tx, date);
    const voucher = await tx.voucher.create({
      data: {
        type: 'PETTY_CASH', voucherNo: await nextVoucherNo(tx, 'PETTY_CASH', fy), financialYear: fy, date, branchId,
        payee: text(b.payee, 100, 'Paid to'), referenceNo: text(b.referenceNo, 40, 'Reference no'),
        narration: text(b.narration, 500, 'Narration'), total: paiseToString(total), createdById: user.id,
        lines: { create: [
          ...lines.map((l, i) => ({ accountId: l.accountId, debit: paiseToString(l.amount), credit: '0.00', narration: l.narration, sortOrder: i })),
          { accountId: cash.id, debit: '0.00', credit: paiseToString(total), narration: 'Petty cash paid', sortOrder: lines.length },
        ] },
      },
    });
    return { id: voucher.id, voucherNo: voucher.voucherNo };
  });
}

// ── Vendor invoices ──────────────────────────────────────

// TDS sections offered on bill lines (rate in %); TDS is worked out on the taxable value, before GST
export const TDS_SECTIONS = {
  '194C_1':  { label: '194C Contractor – Individual/HUF', rate: 1 },
  '194C_2':  { label: '194C Contractor – Others', rate: 2 },
  '194H':    { label: '194H Commission / Brokerage', rate: 2 },
  '194I_2':  { label: '194I Rent – Plant & Machinery', rate: 2 },
  '194I_10': { label: '194I Rent – Land & Building', rate: 10 },
  '194J_2':  { label: '194J Technical Services', rate: 2 },
  '194J_10': { label: '194J Professional Fees', rate: 10 },
  '194Q':    { label: '194Q Purchase of Goods', rate: 0.1 },
};
const NOT_POSTABLE = [...CASH_BANK, 'DUTIES_TAXES'];

/**
 * Body: { vendorAccountId, date, branchId?, originalInvoiceNo?, originalInvoiceDate?, narration?,
 *         items: [{ description, hsnSac?, qty, rate, gstRate, accountId, tdsSection? }] }
 * Posts: each ledger Dr taxable, Input GST Dr, vendor Cr (total − TDS), TDS Payable Cr.
 */
export async function createVendorInvoice(user, b) {
  const date = day(b.date, 'Posting date', { required: true });
  const branchId = await checkBranch(b.branchId);
  const vendor = await usableAccount(b.vendorAccountId, 'vendor / supplier');
  if (vendor.systemKey || NOT_POSTABLE.includes(vendor.group)) bad('Choose a vendor / supplier account');
  const originalInvoiceNo = text(b.originalInvoiceNo, 40, 'Original bill number');
  const originalInvoiceDate = day(b.originalInvoiceDate, 'Original bill date');
  if (originalInvoiceDate && originalInvoiceDate > date) bad('Original bill date cannot be after the posting date');
  if (originalInvoiceNo) {
    const dup = await prisma.voucher.findFirst({ where: { type: 'VENDOR_INVOICE', status: 'POSTED', partyAccountId: vendor.id, originalInvoiceNo: { equals: originalInvoiceNo, mode: 'insensitive' } }, select: { voucherNo: true } });
    if (dup) bad(`Bill ${originalInvoiceNo} from ${vendor.name} is already recorded (${dup.voucherNo})`);
  }

  const raw = Array.isArray(b.items) ? b.items.filter((i) => i && (i.description || Number(i.rate) || i.accountId)) : [];
  if (!raw.length) bad('Add at least one bill item');
  if (raw.length > 100) bad('At most 100 items');
  const placeOfSupply = vendor.state || COMPANY_STATE;
  const intra = placeOfSupply === COMPANY_STATE;
  let taxable = 0, cgst = 0, sgst = 0, igst = 0, tds = 0;
  const items = [];
  for (const [i, it] of raw.entries()) {
    const row = `Item ${i + 1}`;
    const description = text(it.description, 120, `${row} description`);
    if (!description) bad(`${row}: enter the item / service description`);
    const hsnSac = text(it.hsnSac, 8, `${row} HSN/SAC`);
    if (hsnSac && !/^\d{4,8}$/.test(hsnSac)) bad(`${row}: HSN/SAC must be 4 to 8 digits`);
    const qty = toMilli(it.qty, `${row} quantity`);
    if (qty <= 0) bad(`${row}: quantity must be more than 0`);
    const rate = toPaise(it.rate, `${row} rate`);
    if (rate <= 0) bad(`${row}: rate must be more than 0`);
    const gstRate = Number(it.gstRate || 0);
    if (!GST_RATES.includes(gstRate)) bad(`${row}: GST % must be one of ${GST_RATES.join(', ')}`);
    const ledger = await usableAccount(it.accountId, `${row.toLowerCase()} posting ledger`);
    if (NOT_POSTABLE.includes(ledger.group) || (ledger.systemKey && ledger.systemKey !== 'PURCHASE') || ledger.id === vendor.id) {
      bad(`${row}: choose a purchase, expense or asset ledger`);
    }
    const tdsSection = it.tdsSection && it.tdsSection !== 'NONE' ? it.tdsSection : null;
    if (tdsSection && !TDS_SECTIONS[tdsSection]) bad(`${row}: unknown TDS section`);
    const lineTaxable = mulDivRound(rate, qty, 1000);
    const lineTax = mulDivRound(lineTaxable, Math.round(gstRate * 100), 10000);
    const tdsRate = tdsSection ? TDS_SECTIONS[tdsSection].rate : 0;
    const lineTds = tdsSection ? mulDivRound(lineTaxable, Math.round(tdsRate * 100), 10000) : 0;
    if (intra) { const half = Math.floor(lineTax / 2); cgst += half; sgst += lineTax - half; } else igst += lineTax;
    taxable += lineTaxable; tds += lineTds;
    items.push({ description, hsnSac, qty, rate, gstRate, accountId: ledger.id, tdsSection, tdsRate, tdsAmount: lineTds, taxable: lineTaxable, tax: lineTax, total: lineTaxable + lineTax, sortOrder: i });
  }
  const tax = cgst + sgst + igst;
  const total = taxable + tax;
  const fy = financialYear(date);

  return createWithNumber(async (tx) => {
    await assertOpenDate(tx, date);
    const lines = items.map((it) => ({ accountId: it.accountId, debit: it.taxable, credit: 0, narration: it.description }));
    for (const [part, amt] of [['CGST', cgst], ['SGST', sgst], ['IGST', igst]]) {
      if (amt) lines.push({ accountId: (await systemAccount(tx, `GST_INPUT_${part}`)).id, debit: amt, credit: 0, narration: `Input ${part}` });
    }
    lines.push({ accountId: vendor.id, debit: 0, credit: total - tds, narration: 'Vendor payable' });
    if (tds) lines.push({ accountId: (await systemAccount(tx, 'TDS_PAYABLE')).id, debit: 0, credit: tds, narration: 'TDS deducted' });
    const dr = lines.reduce((s, l) => s + l.debit, 0);
    const cr = lines.reduce((s, l) => s + l.credit, 0);
    if (dr !== cr) throw { statusCode: 500, message: 'Vendor invoice posting did not balance' };

    const voucher = await tx.voucher.create({
      data: {
        type: 'VENDOR_INVOICE', voucherNo: await nextVoucherNo(tx, 'VENDOR_INVOICE', fy), financialYear: fy, date, branchId,
        narration: text(b.narration, 500, 'Narration'), total: paiseToString(total), createdById: user.id,
        partyAccountId: vendor.id, partyGstin: vendor.gstin, placeOfSupply, originalInvoiceNo, originalInvoiceDate,
        taxableAmount: paiseToString(taxable), cgst: paiseToString(cgst), sgst: paiseToString(sgst), igst: paiseToString(igst), tdsAmount: paiseToString(tds),
        lines: { create: lines.map((l, i) => ({ ...l, debit: paiseToString(l.debit), credit: paiseToString(l.credit), sortOrder: i })) },
        items: { create: items.map((it) => ({
          ...it, qty: milliToString(it.qty), rate: paiseToString(it.rate), gstRate: String(it.gstRate),
          tdsRate: it.tdsSection ? String(it.tdsRate) : null, tdsAmount: it.tdsSection ? paiseToString(it.tdsAmount) : null,
          taxable: paiseToString(it.taxable), tax: paiseToString(it.tax), total: paiseToString(it.total),
        })) },
      },
    });
    return { id: voucher.id, voucherNo: voucher.voucherNo };
  });
}

/** Balance of an account from posted vouchers, in rupees; positive = debit balance */
export async function accountBalance(id) {
  const a = await prisma.financeAccount.findUnique({ where: { id }, select: { id: true } });
  if (!a) notFound('Account not found');
  const s = await prisma.voucherLine.aggregate({ where: { accountId: id, voucher: { status: 'POSTED' } }, _sum: { debit: true, credit: true } });
  return { balance: (dbToPaise(s._sum.debit || 0) - dbToPaise(s._sum.credit || 0)) / 100 };
}

export async function getAttachment(voucherId) {
  const f = await prisma.voucherAttachment.findUnique({ where: { voucherId } });
  if (!f) notFound('No attachment on this voucher');
  return f;
}

// ── Debit / credit notes ─────────────────────────────────

/**
 * Body: { noteType: DEBIT|CREDIT, entryType: PURCHASE|SALES, date, branchId?, partyAccountId, partyGstin?, partyAddress?,
 *         partyPincode?, placeOfSupply, originalInvoiceNo?, originalInvoiceDate?, reverseCharge?, narration?,
 *         items: [{ description, hsnSac?, qty, rate, gstRate }] }
 */
export async function createNote(user, b) {
  const noteType = b.noteType === 'CREDIT' ? 'CREDIT' : b.noteType === 'DEBIT' ? 'DEBIT' : bad('Choose debit note or credit note');
  const entryType = ['PURCHASE', 'SALES'].includes(b.entryType) ? b.entryType : bad('Choose the entry reversal type');
  const date = day(b.date, 'Note date', { required: true });
  const branchId = await checkBranch(b.branchId);
  if (!b.partyAccountId) bad('Select the party / account');
  const party = await prisma.financeAccount.findUnique({ where: { id: b.partyAccountId } });
  if (!party) bad('Party account not found');
  if (!party.isActive) bad(`Account "${party.name}" is inactive`);
  if (party.systemKey) bad('Choose a party account, not a system account');

  const partyGstin = text(b.partyGstin, 15, 'Party GSTIN')?.toUpperCase() || null;
  if (partyGstin && !GSTIN_RE.test(partyGstin)) bad('Party GSTIN must be 15 characters, e.g. 32ABCDE1234F1Z5');
  const placeOfSupply = text(b.placeOfSupply, 60, 'Place of supply')?.toUpperCase();
  if (!placeOfSupply || !INDIAN_STATES.includes(placeOfSupply)) bad('Choose the place of supply (state)');
  const partyPincode = text(b.partyPincode, 6, 'PIN code');
  if (partyPincode && !/^[1-9]\d{5}$/.test(partyPincode)) bad('PIN code must be 6 digits');
  const originalInvoiceDate = day(b.originalInvoiceDate, 'Original invoice date');
  if (originalInvoiceDate && originalInvoiceDate > date) bad('Original invoice date cannot be after the note date');
  const reverseCharge = !!b.reverseCharge;

  const raw = Array.isArray(b.items) ? b.items.filter((i) => i && (i.description || i.rate || i.hsnSac)) : [];
  if (!raw.length) bad('Add at least one charge / service item');
  if (raw.length > 100) bad('At most 100 items');
  const intra = placeOfSupply === COMPANY_STATE;
  let taxable = 0, cgst = 0, sgst = 0, igst = 0;
  const items = raw.map((it, i) => {
    const row = `Item ${i + 1}`;
    const description = text(it.description, 120, `${row} name`);
    if (!description) bad(`${row}: enter the charge / service item`);
    const hsnSac = text(it.hsnSac, 8, `${row} HSN/SAC`);
    if (hsnSac && !/^\d{4,8}$/.test(hsnSac)) bad(`${row}: HSN/SAC must be 4 to 8 digits`);
    const qty = toMilli(it.qty, `${row} quantity`);
    if (qty <= 0) bad(`${row}: quantity must be more than 0`);
    const rate = toPaise(it.rate, `${row} rate`);
    const gstRate = Number(it.gstRate || 0);
    if (!GST_RATES.includes(gstRate)) bad(`${row}: GST % must be one of ${GST_RATES.join(', ')}`);
    const lineTaxable = mulDivRound(rate, qty, 1000);
    const lineTax = mulDivRound(lineTaxable, Math.round(gstRate * 100), 10000);
    if (intra) { const half = Math.floor(lineTax / 2); cgst += half; sgst += lineTax - half; } else igst += lineTax;
    taxable += lineTaxable;
    return { description, hsnSac, qty, rate, gstRate, taxable: lineTaxable, tax: lineTax, total: lineTaxable + lineTax, sortOrder: i };
  });
  const tax = cgst + sgst + igst;
  const total = taxable + (reverseCharge ? 0 : tax);
  if (total <= 0) bad('The note total must be more than ₹0');

  // Posting: the party is debited on a debit note and credited on a credit note; the other side mirrors it
  const partySide = noteType === 'DEBIT' ? 'debit' : 'credit';
  const otherSide = partySide === 'debit' ? 'credit' : 'debit';
  const counterKey = { DEBIT_PURCHASE: 'PURCHASE_RETURNS', DEBIT_SALES: 'SALES', CREDIT_SALES: 'SALES_RETURNS', CREDIT_PURCHASE: 'PURCHASE' }[`${noteType}_${entryType}`];
  const taxSet = entryType === 'PURCHASE' ? 'INPUT' : 'OUTPUT';
  const type = noteType === 'DEBIT' ? 'DEBIT_NOTE' : 'CREDIT_NOTE';
  const fy = financialYear(date);

  return createWithNumber(async (tx) => {
    await assertOpenDate(tx, date);
    const line = (accountId, side, amount, narration) => ({ accountId, debit: side === 'debit' ? amount : 0, credit: side === 'credit' ? amount : 0, narration });
    const lines = [line(party.id, partySide, total, 'Party'), line((await systemAccount(tx, counterKey)).id, otherSide, taxable, 'Taxable value')];
    for (const [part, amt] of [['CGST', cgst], ['SGST', sgst], ['IGST', igst]]) {
      if (amt) lines.push(line((await systemAccount(tx, `GST_${taxSet}_${part}`)).id, otherSide, amt, part));
    }
    // Reverse charge: the party is not charged GST; it is owed to the government instead
    if (reverseCharge && tax) lines.push(line((await systemAccount(tx, 'GST_RCM_PAYABLE')).id, partySide, tax, 'GST under reverse charge'));

    const dr = lines.reduce((s, l) => s + l.debit, 0);
    const cr = lines.reduce((s, l) => s + l.credit, 0);
    if (dr !== cr) throw { statusCode: 500, message: 'Note posting did not balance' }; // safety net; should never happen

    const voucher = await tx.voucher.create({
      data: {
        type, voucherNo: await nextVoucherNo(tx, type, fy), financialYear: fy, date, branchId,
        narration: text(b.narration, 500, 'Remarks'), total: paiseToString(total), createdById: user.id,
        entryType, partyAccountId: party.id, partyGstin, partyAddress: text(b.partyAddress, 300, 'Party address'), partyPincode,
        placeOfSupply, originalInvoiceNo: text(b.originalInvoiceNo, 40, 'Original invoice no'), originalInvoiceDate, reverseCharge,
        taxableAmount: paiseToString(taxable), cgst: paiseToString(cgst), sgst: paiseToString(sgst), igst: paiseToString(igst),
        lines: { create: lines.map((l, i) => ({ ...l, debit: paiseToString(l.debit), credit: paiseToString(l.credit), sortOrder: i })) },
        items: { create: items.map((it) => ({
          ...it, qty: milliToString(it.qty), rate: paiseToString(it.rate), gstRate: String(it.gstRate),
          taxable: paiseToString(it.taxable), tax: paiseToString(it.tax), total: paiseToString(it.total),
        })) },
      },
    });
    return { id: voucher.id, voucherNo: voucher.voucherNo };
  });
}

// ── History ──────────────────────────────────────────────

const TYPES = ['CAPITAL_JOURNAL', 'DEBIT_NOTE', 'CREDIT_NOTE', 'JOURNAL', 'CONTRA', 'PAYMENT', 'RECEIPT', 'PETTY_CASH', 'VENDOR_INVOICE', 'PURCHASE', 'PURCHASE_RETURN', 'SALES'];

export async function listVouchers(q = {}) {
  const types = String(q.types || '').split(',').filter((t) => TYPES.includes(t));
  if (!types.length) bad('Choose the voucher type');
  const take = Math.min(100, Math.max(1, +q.limit || 25));
  const page = Math.max(1, +q.page || 1);
  const and = [{ type: { in: types } }];
  const from = day(q.from, 'From date');
  const to = day(q.to, 'To date');
  if (from || to) and.push({ date: { ...(from && { gte: from }), ...(to && { lte: to }) } });
  if (q.branchId) and.push({ branchId: q.branchId });
  if (q.status === 'POSTED' || q.status === 'CANCELLED') and.push({ status: q.status });
  const s = (q.search || '').trim();
  if (s) {
    and.push({ OR: [
      { voucherNo: { contains: s, mode: 'insensitive' } }, { referenceNo: { contains: s, mode: 'insensitive' } }, { payee: { contains: s, mode: 'insensitive' } },
      { originalInvoiceNo: { contains: s, mode: 'insensitive' } },
      { narration: { contains: s, mode: 'insensitive' } }, { partyAccount: { name: { contains: s, mode: 'insensitive' } } },
      { lines: { some: { account: { name: { contains: s, mode: 'insensitive' } } } } },
    ] });
  }
  const where = { AND: and };
  const [rows, total, sum, all] = await Promise.all([
    prisma.voucher.findMany({
      where, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], skip: (page - 1) * take, take,
      include: { partyAccount: { select: { name: true } }, attachment: { select: { fileName: true } }, lines: { orderBy: { sortOrder: 'asc' }, include: { account: { select: { name: true } } } } },
    }),
    prisma.voucher.count({ where }),
    prisma.voucher.aggregate({ where: { AND: [...and, { status: 'POSTED' }] }, _sum: { total: true }, _count: { _all: true } }),
    prisma.voucher.count({ where: { type: { in: types } } }),
  ]);
  const branchIds = [...new Set(rows.map((r) => r.branchId).filter(Boolean))];
  const branches = branchIds.length ? await prisma.branch.findMany({ where: { id: { in: branchIds } }, select: { id: true, name: true } }) : [];
  const branchName = new Map(branches.map((b) => [b.id, b.name]));
  return {
    data: rows.map((r) => ({
      id: r.id, type: r.type, voucherNo: r.voucherNo, date: iso(r.date), status: r.status, referenceNo: r.referenceNo,
      narration: r.narration, branch: r.branchId ? branchName.get(r.branchId) || '—' : null, total: money(r.total),
      entryType: r.entryType, party: r.partyAccount?.name || null,
      particulars: r.lines.map((l) => `${l.account.name} ${dbToPaise(l.debit) ? 'Dr' : 'Cr'}`).slice(0, 4).join(', '),
      from: r.lines.find((l) => dbToPaise(l.credit))?.account.name || null, to: r.lines.filter((l) => dbToPaise(l.debit)).map((l) => l.account.name).slice(0, 3).join(', ') || null,
      attachment: r.attachment?.fileName || null, payee: r.payee, originalInvoiceNo: r.originalInvoiceNo, tdsAmount: money(r.tdsAmount),
    })),
    total, page, pages: Math.ceil(total / take),
    summary: { postedCount: sum._count._all, postedTotal: money(sum._sum.total || 0), allTime: all },
  };
}

export async function getVoucher(id) {
  const v = await prisma.voucher.findUnique({
    where: { id },
    include: {
      partyAccount: { select: { id: true, name: true } },
      lines: { orderBy: { sortOrder: 'asc' }, include: { account: { select: { id: true, name: true, group: true } } } },
      items: { orderBy: { sortOrder: 'asc' }, include: { account: { select: { name: true } } } },
      attachment: { select: { fileName: true, mimeType: true, size: true } },
    },
  });
  if (!v) notFound('Voucher not found');
  const branch = v.branchId ? await prisma.branch.findUnique({ where: { id: v.branchId }, select: { name: true } }) : null;
  return {
    ...v, date: iso(v.date), originalInvoiceDate: iso(v.originalInvoiceDate), branch: branch?.name || null,
    total: money(v.total), tdsAmount: money(v.tdsAmount), taxableAmount: money(v.taxableAmount), cgst: money(v.cgst), sgst: money(v.sgst), igst: money(v.igst),
    lines: v.lines.map((l) => ({ ...l, debit: money(l.debit), credit: money(l.credit), weight: l.weight === null ? null : Number(l.weight) })),
    items: v.items.map((i) => ({ ...i, qty: Number(i.qty), rate: money(i.rate), gstRate: Number(i.gstRate), taxable: money(i.taxable), tax: money(i.tax), total: money(i.total), tdsRate: i.tdsRate === null ? null : Number(i.tdsRate), tdsAmount: money(i.tdsAmount), ledger: i.account?.name || null, account: undefined })),
  };
}

/** Posted vouchers are never deleted; cancelling keeps them in history and takes them out of totals. */
export async function cancelVoucher(user, id, reason) {
  const v = await prisma.voucher.findUnique({ where: { id }, select: { id: true, status: true, type: true, date: true, referenceNo: true } });
  if (v?.referenceNo?.startsWith('OPENING:')) bad('This is an opening balance. Change it on the ledger in Chart of Accounts.');
  if (v) await assertOpenDate(prisma, v.date);
  if (['PURCHASE', 'PURCHASE_RETURN', 'SALES'].includes(v?.type)) bad('This voucher was posted by Inventory or Sales. Cancel the entry there instead.');
  if (v?.type === 'CREDIT_NOTE' && await prisma.salesCreditNote.count({ where: { voucherId: v.id } })) bad('This credit note was issued from Sales and cannot be cancelled here.');
  if (v && await prisma.schemePayment.count({ where: { voucherId: v.id } })) bad('This receipt was collected in Schemes. Cancel it in Schemes → Collection History.');
  if (!v) notFound('Voucher not found');
  if (v.status === 'CANCELLED') bad('This voucher is already cancelled');
  const why = text(reason, 300, 'Reason');
  if (!why || why.length < 3) bad('Enter a reason for cancelling');
  return prisma.voucher.update({ where: { id }, data: { status: 'CANCELLED', cancelReason: why, cancelledAt: new Date() }, select: { id: true, status: true } });
}

// ── Posting from other modules ───────────────────────────

/**
 * Posts a balanced voucher inside the caller's transaction (used by Inventory purchases).
 * lines: [{ accountId, debit, credit (paise), weight (milligrams or null), narration }]
 */
export async function postVoucherInTx(tx, user, { type, date, branchId, referenceNo, narration, partyAccountId, originalInvoiceNo, originalInvoiceDate, lines }) {
  if (!PREFIX[type]) bad('Unknown voucher type');
  const used = lines.filter((l) => l.debit || l.credit || l.weight);
  const dr = used.reduce((s, l) => s + l.debit, 0);
  const cr = used.reduce((s, l) => s + l.credit, 0);
  if (dr !== cr) throw { statusCode: 500, message: 'Purchase posting did not balance' }; // safety net
  if (used.length < 2) bad('Nothing to post');
  await assertOpenDate(tx, date);
  const fy = financialYear(date);
  return tx.voucher.create({
    data: {
      type, voucherNo: await nextVoucherNo(tx, type, fy), financialYear: fy, date, branchId: branchId || null,
      referenceNo: referenceNo || null, narration: narration || null, total: paiseToString(dr), createdById: user.id,
      partyAccountId: partyAccountId || null, originalInvoiceNo: originalInvoiceNo || null, originalInvoiceDate: originalInvoiceDate || null,
      lines: { create: used.map((l, i) => ({ accountId: l.accountId, debit: paiseToString(l.debit), credit: paiseToString(l.credit),
        weight: l.weight ? milliToString(l.weight) : null, narration: l.narration || null, sortOrder: i })) },
    },
  });
}
export const systemAccountInTx = (tx, key) => systemAccount(tx, key);

/**
 * Ledger for a posting role (Finance → Master → Ledger Posting Setup): an active rule for the transaction type, role and
 * product category wins, then one for all categories, then the system ledger for the role.
 */
export async function ledgerFor(tx, txnType, roleKey, categoryId = null) {
  const rules = await tx.postingRule.findMany({ where: { txnType, roleKey, isActive: true } });
  const rule = (categoryId && rules.find((r) => r.categoryId === categoryId)) || rules.find((r) => !r.categoryId);
  if (rule) {
    const acc = await tx.financeAccount.findUnique({ where: { id: rule.ledgerId } });
    if (acc?.isActive) return acc;
  }
  return systemAccount(tx, roleKey);
}

/** Debtor ledger for a customer: their Sundry Debtors account, made on first use and remembered on the customer */
export async function customerLedgerInTx(tx, customer) {
  if (customer.ledgerAccountId) {
    const a = await tx.financeAccount.findUnique({ where: { id: customer.ledgerAccountId } });
    if (a) return a;
  }
  const base = `${customer.firstName} ${customer.lastName || ''}`.trim().toUpperCase();
  const name = (customer.phone ? `${base} - ${customer.phone}` : `${base} - ${customer.id.slice(-6)}`).slice(0, 120);
  const found = await tx.financeAccount.findFirst({ where: { group: 'SUNDRY_DEBTORS', name } });
  const acc = found || await tx.financeAccount.create({ data: { name, group: 'SUNDRY_DEBTORS', gstin: customer.gstin || null, state: customer.state || null, pincode: customer.pincode || null, address: customer.address || null } });
  await tx.customer.update({ where: { id: customer.id }, data: { ledgerAccountId: acc.id } });
  return acc;
}

/** Creditor ledger for a supplier: the Sundry Creditors account with the same name, created if missing */
export async function supplierLedgerInTx(tx, name) {
  const found = await tx.financeAccount.findFirst({ where: { group: 'SUNDRY_CREDITORS', name: { equals: name, mode: 'insensitive' } } });
  if (found) return found;
  return tx.financeAccount.create({ data: { name, group: 'SUNDRY_CREDITORS' } });
}
