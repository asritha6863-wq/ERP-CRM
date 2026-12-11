import { describe, it, expect, vi, beforeEach } from 'vitest';
import { toPaise, toMilli, paiseToString, mulDivRound } from '../services/finance/money.js';

// Fake database for accounts and vouchers
let accounts = [];
let vouchers = [];
let branches = [{ id: 'br1', name: 'Main' }];
const db = {
  financeAccount: {
    findUnique: async ({ where }) => accounts.find((a) => (where.id ? a.id === where.id : a.systemKey === where.systemKey)) || null,
    findFirst: async ({ where }) => accounts.find((a) => (!where.group || a.group === where.group)
      && (!where.name || a.name.toLowerCase() === where.name.equals.toLowerCase())
      && (!where.code || a.code === where.code) && (!where.NOT || a.id !== where.NOT.id)) || null,
    findMany: async ({ where }) => accounts.filter((a) => where.id.in.includes(a.id)),
    create: async ({ data }) => { const a = { id: `acc${accounts.length + 1}`, isActive: true, systemKey: null, ...data }; accounts.push(a); return a; },
    update: async ({ where, data }) => Object.assign(accounts.find((a) => a.id === where.id), data),
  },
  branch: { count: async ({ where }) => branches.filter((b) => b.id === where.id).length },
  financialYear: { findFirst: async () => null },
  postingRule: { findMany: async () => [] },
  schemePayment: { count: async () => 0 },
  voucher: {
    findFirst: async ({ where }) => [...vouchers].reverse().find((v) => Object.entries(where).every(([k, w]) => (w && typeof w === 'object' ? String(v[k] || '').toLowerCase() === String(w.equals).toLowerCase() : v[k] === w))) || null,
    findUnique: async ({ where }) => vouchers.find((v) => v.id === where.id) || null,
    create: async ({ data }) => {
      if (vouchers.some((v) => v.voucherNo === data.voucherNo)) throw Object.assign(new Error('dup'), { code: 'P2002', meta: { target: ['voucherNo'] } });
      const v = { id: `v${vouchers.length + 1}`, status: 'POSTED', ...data, lines: data.lines?.create || [], items: data.items?.create || [] };
      vouchers.push(v); return v;
    },
    update: async ({ where, data }) => Object.assign(vouchers.find((v) => v.id === where.id), data),
  },
};
vi.mock('../utils/prisma.js', () => ({ default: { ...db, $transaction: async (fn) => fn(db) } }));

const fin = await import('../services/finance/finance.service.js');
const user = { id: 'u1' };

beforeEach(() => {
  accounts = [
    { id: 'cap_a', name: 'Partner A Capital', group: 'CAPITAL_ACCOUNT', isActive: true, systemKey: null },
    { id: 'cap_b', name: 'Partner B Capital', group: 'CAPITAL_ACCOUNT', isActive: true, systemKey: null },
    { id: 'bank', name: 'HDFC Current', group: 'BANK_ACCOUNTS', isActive: true, systemKey: null },
    { id: 'sup', name: 'Ariha Diamonds', group: 'SUNDRY_CREDITORS', isActive: true, systemKey: null },
    { id: 'cust', name: 'Anjali Menon', group: 'SUNDRY_DEBTORS', isActive: true, systemKey: null },
    { id: 'old', name: 'Old Partner', group: 'CAPITAL_ACCOUNT', isActive: false, systemKey: null },
  ];
  vouchers = [];
});

const sumSide = (v, side) => v.lines.reduce((s, l) => s + toPaise(l[side]), 0);
const lineFor = (v, accountName) => {
  const acc = accounts.find((a) => a.name === accountName);
  return v.lines.find((l) => l.accountId === acc?.id);
};

describe('money helpers', () => {
  it('keeps paise exact', () => {
    expect(toPaise('1234.5')).toBe(123450);
    expect(toPaise('0.105')).toBe(11);       // half up
    expect(toPaise('1.004')).toBe(100);
    expect(toPaise('')).toBe(0);
    expect(paiseToString(123450)).toBe('1234.50');
    expect(toMilli('1.2345')).toBe(1235);
    expect(mulDivRound(33333, 3, 10)).toBe(10000); // 9999.9 → 10000
  });
  it('rejects negatives and text', () => {
    expect(() => toPaise('-5')).toThrow();
    expect(() => toPaise('12abc')).toThrow();
  });
  it('works out the Indian financial year', () => {
    expect(fin.financialYear(new Date('2026-12-08'))).toBe('2026-27');
    expect(fin.financialYear(new Date('2027-03-31'))).toBe('2026-27');
    expect(fin.financialYear(new Date('2027-04-01'))).toBe('2027-28');
  });
});

describe('capital journal', () => {
  const base = { date: '2026-12-08', branchId: 'br1', lines: [
    { accountId: 'bank', debit: '500000', credit: '' },
    { accountId: 'cap_a', debit: '', credit: '300000', weight: '12.5' },
    { accountId: 'cap_b', debit: '', credit: '200000' },
  ] };

  it('posts a balanced journal with numbered vouchers per financial year', async () => {
    const a = await fin.createCapitalJournal(user, base);
    const b = await fin.createCapitalJournal(user, base);
    expect([a.voucherNo, b.voucherNo]).toEqual(['CJV/2026-27/0001', 'CJV/2026-27/0002']);
    const v = vouchers[0];
    expect(v.total).toBe('500000.00');
    expect(v.lines[1]).toMatchObject({ credit: '300000.00', debit: '0.00', weight: '12.500' });
  });

  it('refuses an unbalanced journal', async () => {
    const lines = [{ accountId: 'bank', debit: '100' }, { accountId: 'cap_a', credit: '99.99' }];
    await expect(fin.createCapitalJournal(user, { ...base, lines })).rejects.toMatchObject({ message: expect.stringContaining('must equal total credits') });
  });

  it('checks each line', async () => {
    const bad = (lines, msg) => expect(fin.createCapitalJournal(user, { ...base, lines })).rejects.toMatchObject({ message: expect.stringContaining(msg) });
    await bad([{ accountId: 'bank', debit: '10' }], 'at least two lines');
    await bad([{ accountId: 'bank', debit: '10', credit: '10' }, { accountId: 'cap_a', credit: '10' }], 'not both');
    await bad([{ accountId: 'bank', debit: '10' }, { credit: '10' }], 'choose an account');
    await bad([{ accountId: 'bank', debit: '10' }, { accountId: 'old', credit: '10' }], 'inactive');
    await bad([{ accountId: 'bank', debit: '10' }, { accountId: 'cap_a', credit: '-10' }], '0 or more');
  });

  it('needs a date and a real branch', async () => {
    await expect(fin.createCapitalJournal(user, { ...base, date: '' })).rejects.toMatchObject({ message: 'Voucher date is required' });
    await expect(fin.createCapitalJournal(user, { ...base, branchId: 'nope' })).rejects.toMatchObject({ message: 'Branch not found' });
  });
});

describe('debit and credit notes', () => {
  const note = (o = {}) => ({
    noteType: 'DEBIT', entryType: 'PURCHASE', date: '2026-12-08', partyAccountId: 'sup', placeOfSupply: 'KERALA',
    items: [{ description: 'Making charge correction', hsnSac: '9988', qty: '2', rate: '1000.50', gstRate: 18 }], ...o,
  });

  it('debit note on a purchase in Kerala: CGST + SGST, party debited, returns and input GST credited', async () => {
    const r = await fin.createNote(user, note());
    expect(r.voucherNo).toBe('DN/2026-27/0001');
    const v = vouchers[0];
    // 2 × 1000.50 = 2001.00 taxable; 18% = 360.18 → CGST 180.09 + SGST 180.09
    expect(v).toMatchObject({ taxableAmount: '2001.00', cgst: '180.09', sgst: '180.09', igst: '0.00', total: '2361.18' });
    expect(lineFor(v, 'Ariha Diamonds')).toMatchObject({ debit: '2361.18', credit: '0.00' });
    expect(lineFor(v, 'Purchase Returns')).toMatchObject({ credit: '2001.00' });
    expect(lineFor(v, 'Input CGST')).toMatchObject({ credit: '180.09' });
    expect(sumSide(v, 'debit')).toBe(sumSide(v, 'credit'));
  });

  it('credit note on a sale outside Kerala: IGST, party credited, sales returns and output GST debited', async () => {
    await fin.createNote(user, note({ noteType: 'CREDIT', entryType: 'SALES', partyAccountId: 'cust', placeOfSupply: 'TAMIL NADU',
      items: [{ description: 'Return', qty: '1', rate: '10000', gstRate: 3 }] }));
    const v = vouchers[0];
    expect(v.voucherNo).toBe('CN/2026-27/0001');
    expect(v).toMatchObject({ taxableAmount: '10000.00', igst: '300.00', total: '10300.00' });
    expect(lineFor(v, 'Anjali Menon')).toMatchObject({ credit: '10300.00' });
    expect(lineFor(v, 'Sales Returns')).toMatchObject({ debit: '10000.00' });
    expect(lineFor(v, 'Output IGST')).toMatchObject({ debit: '300.00' });
    expect(sumSide(v, 'debit')).toBe(sumSide(v, 'credit'));
  });

  it('splits an odd paisa of GST so CGST + SGST still equals the tax', async () => {
    await fin.createNote(user, note({ items: [{ description: 'X', qty: '1', rate: '0.10', gstRate: 5 }] })); // 5% of 0.10 = 0.005 → 0.01
    expect(vouchers[0]).toMatchObject({ cgst: '0.00', sgst: '0.01', total: '0.11' });
  });

  it('reverse charge: party pays only the taxable value; GST goes to reverse charge payable and stays balanced', async () => {
    await fin.createNote(user, note({ reverseCharge: true }));
    const v = vouchers[0];
    expect(v.total).toBe('2001.00');
    expect(lineFor(v, 'Ariha Diamonds')).toMatchObject({ debit: '2001.00' });
    expect(lineFor(v, 'GST Payable (Reverse Charge)')).toMatchObject({ debit: '360.18' });
    expect(sumSide(v, 'debit')).toBe(sumSide(v, 'credit'));
  });

  it('reuses the system accounts it created', async () => {
    await fin.createNote(user, note());
    const n = accounts.length;
    await fin.createNote(user, note());
    expect(accounts.length).toBe(n);
  });

  it('validates the note', async () => {
    const bad = (o, msg) => expect(fin.createNote(user, note(o))).rejects.toMatchObject({ message: expect.stringContaining(msg) });
    await bad({ noteType: 'X' }, 'debit note or credit note');
    await bad({ partyAccountId: '' }, 'Select the party');
    await bad({ placeOfSupply: 'MARS' }, 'place of supply');
    await bad({ partyGstin: '12345' }, 'GSTIN');
    await bad({ partyPincode: '0123' }, 'PIN code');
    await bad({ originalInvoiceDate: '2026-12-31' }, 'cannot be after');
    await bad({ items: [] }, 'at least one');
    await bad({ items: [{ description: 'A', qty: '0', rate: '10', gstRate: 18 }] }, 'quantity must be more than 0');
    await bad({ items: [{ description: 'A', qty: '1', rate: '10', gstRate: 7 }] }, 'GST %');
    await bad({ items: [{ description: 'A', qty: '1', rate: '0', gstRate: 0 }] }, 'more than ₹0');
  });
});

describe('cancelling', () => {
  it('needs a reason and only cancels once', async () => {
    const { id } = await fin.createCapitalJournal(user, { date: '2026-12-08', lines: [{ accountId: 'bank', debit: '1' }, { accountId: 'cap_a', credit: '1' }] });
    await expect(fin.cancelVoucher(user, id, '')).rejects.toMatchObject({ message: 'Enter a reason for cancelling' });
    await fin.cancelVoucher(user, id, 'Entered twice');
    expect(vouchers[0]).toMatchObject({ status: 'CANCELLED', cancelReason: 'Entered twice' });
    await expect(fin.cancelVoucher(user, id, 'again')).rejects.toMatchObject({ message: 'This voucher is already cancelled' });
  });
});

describe('journal, contra and payment vouchers', () => {
  const addCash = () => accounts.push(
    { id: 'cash', name: 'Cash', group: 'CASH_IN_HAND', isActive: true, systemKey: null },
    { id: 'rent', name: 'Shop Rent', group: 'INDIRECT_EXPENSES', isActive: true, systemKey: null },
  );
  it('journal voucher uses JV numbers and drops weight', async () => {
    const r = await fin.createJournalVoucher(user, { date: '2026-12-08', lines: [
      { accountId: 'sup', debit: '250', weight: '3' }, { accountId: 'bank', credit: '250' },
    ] });
    expect(r.voucherNo).toBe('JV/2026-27/0001');
    expect(vouchers[0].type).toBe('JOURNAL');
    expect(vouchers[0].lines[0].weight).toBeNull();
  });
  it('contra moves money from source (Cr) to destination (Dr), dated today', async () => {
    addCash();
    const r = await fin.createContra(user, { amount: '5000', fromAccountId: 'cash', toAccountId: 'bank', date: fin.todayIST() });
    expect(r.voucherNo).toMatch(/^CTR\//);
    const v = vouchers[0];
    expect(v.lines).toEqual([
      expect.objectContaining({ accountId: 'bank', debit: '5000.00', credit: '0.00' }),
      expect.objectContaining({ accountId: 'cash', debit: '0.00', credit: '5000.00' }),
    ]);
    expect(v.total).toBe('5000.00');
  });
  it('contra only between different cash / bank accounts, and the date is locked', async () => {
    addCash();
    const bad = (b, msg) => expect(fin.createContra(user, { amount: '10', ...b })).rejects.toMatchObject({ message: expect.stringContaining(msg) });
    await bad({ fromAccountId: 'cash', toAccountId: 'sup' }, 'only between cash and bank');
    await bad({ fromAccountId: 'bank', toAccountId: 'bank' }, 'must be different');
    await bad({ fromAccountId: 'cash', toAccountId: 'bank', amount: '0' }, 'more than');
    await bad({ fromAccountId: 'cash', toAccountId: 'bank', date: '2020-01-01' }, 'locked to today');
  });
  it('payment credits cash / bank, debits the expense, and keeps the attachment', async () => {
    addCash();
    const file = { mimetype: 'application/pdf', size: 1200, originalname: 'rent-bill.pdf', buffer: Buffer.from('%PDF') };
    const r = await fin.createPayment(user, { amount: '15000.50', sourceAccountId: 'bank', destinationAccountId: 'rent' }, file);
    expect(r.voucherNo).toMatch(/^PV\//);
    const v = vouchers[0];
    expect(v.lines[0]).toMatchObject({ accountId: 'rent', debit: '15000.50' });
    expect(v.lines[1]).toMatchObject({ accountId: 'bank', credit: '15000.50' });
    expect(v.attachment.create).toMatchObject({ fileName: 'rent-bill.pdf', mimeType: 'application/pdf', size: 1200 });
  });
  it('payment rules', async () => {
    addCash();
    const bad = (b, msg, file) => expect(fin.createPayment(user, { amount: '10', ...b }, file)).rejects.toMatchObject({ message: expect.stringContaining(msg) });
    await bad({ sourceAccountId: 'sup', destinationAccountId: 'rent' }, 'cash or bank');
    await bad({ sourceAccountId: 'cash', destinationAccountId: 'bank' }, 'contra entry');
    await bad({ sourceAccountId: 'cash', destinationAccountId: 'rent' }, 'PDF, JPG', { mimetype: 'text/html', size: 10, buffer: Buffer.from('x') });
    await bad({ sourceAccountId: 'cash', destinationAccountId: 'rent' }, '5 MB', { mimetype: 'image/png', size: 6 * 1024 * 1024, buffer: Buffer.from('x') });
    await bad({ sourceAccountId: 'cash' }, 'Select the destination');
  });
});

describe('receipt, petty cash and vendor invoice', () => {
  beforeEach(() => accounts.push(
    { id: 'cash', name: 'Cash', group: 'CASH_IN_HAND', isActive: true, systemKey: null },
    { id: 'tea', name: 'Staff Refreshments', group: 'INDIRECT_EXPENSES', isActive: true, systemKey: null },
    { id: 'travel', name: 'Travel', group: 'INDIRECT_EXPENSES', isActive: true, systemKey: null },
    { id: 'hall', name: 'Hallmarking Charges', group: 'DIRECT_EXPENSES', isActive: true, systemKey: null },
    { id: 'tn', name: 'Chennai Polishers', group: 'SUNDRY_CREDITORS', state: 'TAMIL NADU', gstin: '33PQRSX5678K1Z2', isActive: true, systemKey: null },
  ));
  it('receipt debits the deposit account and credits the source', async () => {
    const r = await fin.createReceipt(user, { amount: '1200', sourceAccountId: 'cust', depositAccountId: 'bank' });
    expect(r.voucherNo).toMatch(/^RV\//);
    expect(vouchers[0].lines[0]).toMatchObject({ accountId: 'bank', debit: '1200.00' });
    expect(vouchers[0].lines[1]).toMatchObject({ accountId: 'cust', credit: '1200.00' });
    await expect(fin.createReceipt(user, { amount: '1', sourceAccountId: 'cust', depositAccountId: 'sup' })).rejects.toMatchObject({ message: expect.stringContaining('cash or bank') });
    await expect(fin.createReceipt(user, { amount: '1', sourceAccountId: 'cash', depositAccountId: 'bank' })).rejects.toMatchObject({ message: expect.stringContaining('contra') });
  });
  it('petty cash: many expense debits, one cash credit, cash-in-hand only', async () => {
    const r = await fin.createPettyCash(user, { cashAccountId: 'cash', payee: 'Ravi (Office boy)', lines: [
      { accountId: 'tea', amount: '180.50' }, { accountId: 'travel', amount: '420', narration: 'Auto to bank' },
    ] });
    expect(r.voucherNo).toMatch(/^PCE\//);
    const v = vouchers[0];
    expect(v.total).toBe('600.50');
    expect(v.payee).toBe('Ravi (Office boy)');
    expect(v.lines.at(-1)).toMatchObject({ accountId: 'cash', credit: '600.50' });
    await expect(fin.createPettyCash(user, { cashAccountId: 'bank', lines: [{ accountId: 'tea', amount: '1' }] })).rejects.toMatchObject({ message: expect.stringContaining('cash-in-hand') });
    await expect(fin.createPettyCash(user, { cashAccountId: 'cash', lines: [] })).rejects.toMatchObject({ message: expect.stringContaining('at least one') });
    await expect(fin.createPettyCash(user, { cashAccountId: 'cash', lines: [{ accountId: 'tea', amount: '0' }] })).rejects.toMatchObject({ message: expect.stringContaining('more than') });
  });
  it('vendor invoice in Kerala: ledger + CGST/SGST debited, vendor credited net of TDS', async () => {
    accounts.find((a) => a.id === 'sup').state = 'KERALA';
    const r = await fin.createVendorInvoice(user, { vendorAccountId: 'sup', date: '2026-12-08', originalInvoiceNo: 'BILL-77', items: [
      { description: 'Hallmarking', hsnSac: '9988', qty: '10', rate: '45', gstRate: 18, accountId: 'hall', tdsSection: '194C_2' },
    ] });
    expect(r.voucherNo).toBe('VI/2026-27/0001');
    const v = vouchers[0];
    // 450.00 taxable, 81.00 GST (40.50 + 40.50), TDS 2% of 450 = 9.00
    expect(v).toMatchObject({ total: '531.00', taxableAmount: '450.00', cgst: '40.50', sgst: '40.50', igst: '0.00', tdsAmount: '9.00' });
    expect(lineFor(v, 'Hallmarking Charges')).toMatchObject({ debit: '450.00' });
    expect(lineFor(v, 'Input CGST')).toMatchObject({ debit: '40.50' });
    expect(lineFor(v, 'Ariha Diamonds')).toMatchObject({ credit: '522.00' });
    expect(lineFor(v, 'TDS Payable')).toMatchObject({ credit: '9.00' });
    expect(sumSide(v, 'debit')).toBe(sumSide(v, 'credit'));
    await expect(fin.createVendorInvoice(user, { vendorAccountId: 'sup', date: '2026-12-08', originalInvoiceNo: 'bill-77', items: [
      { description: 'x', qty: '1', rate: '1', gstRate: 0, accountId: 'hall' },
    ] })).rejects.toMatchObject({ message: expect.stringContaining('already recorded') });
  });
  it('vendor invoice from another state uses IGST; ledger and TDS are checked', async () => {
    await fin.createVendorInvoice(user, { vendorAccountId: 'tn', date: '2026-12-08', items: [
      { description: 'Polishing', qty: '1', rate: '1000', gstRate: 5, accountId: 'hall' },
    ] });
    const v = vouchers[0];
    expect(v).toMatchObject({ igst: '50.00', cgst: '0.00', total: '1050.00', tdsAmount: '0.00', placeOfSupply: 'TAMIL NADU' });
    expect(lineFor(v, 'Chennai Polishers')).toMatchObject({ credit: '1050.00' });
    const bad = (item, msg) => expect(fin.createVendorInvoice(user, { vendorAccountId: 'tn', date: '2026-12-08', items: [{ description: 'x', qty: '1', rate: '10', gstRate: 5, accountId: 'hall', ...item }] }))
      .rejects.toMatchObject({ message: expect.stringContaining(msg) });
    await bad({ accountId: 'bank' }, 'purchase, expense or asset');
    await bad({ tdsSection: '999Z' }, 'unknown TDS');
    await bad({ rate: '0' }, 'more than 0');
    await bad({ gstRate: 7 }, 'GST %');
  });
});