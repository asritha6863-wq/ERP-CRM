import { describe, it, expect, vi, beforeEach } from 'vitest';

// In-memory Prisma stand-in for the sales service and Finance posting
let T, seq;
const CHILD = { sale: [['saleLine', 'saleId', 'lines'], ['salePayment', 'saleId', 'payments']], voucher: [['voucherLine', 'voucherId', 'lines']], salesReturn: [['salesReturnLine', 'returnId', 'lines']] };
const eq = (v, w) => v === w || (v instanceof Date && w instanceof Date && +v === +w) || (v != null && w != null && typeof w !== 'object' && String(v) === String(w));
function match(row, where = {}) {
  return Object.entries(where).every(([k, w]) => {
    if (k === 'AND') return w.every((x) => match(row, x));
    if (k === 'OR') return w.some((x) => match(row, x));
    if (k === 'NOT') return !match(row, w);
    const v = row[k];
    if (w === null || typeof w !== 'object' || w instanceof Date) return w === null ? v == null : eq(v, w);
    if ('in' in w) return w.in.includes(v);
    if ('not' in w) return w.not === null ? v != null : v !== w.not;
    if ('equals' in w) return String(v).toLowerCase() === String(w.equals).toLowerCase();
    if ('contains' in w) return String(v || '').toLowerCase().includes(String(w.contains).toLowerCase());
    if ('gte' in w || 'lte' in w) return (!w.gte || v >= w.gte) && (!w.lte || v <= w.lte);
    if ('gt' in w) return Number(v) > Number(w.gt);
    return true;
  });
}
const DEFAULTS = { voucher: { status: 'POSTED' } };
function table(name) {
  const kids = (r) => { if (!r || !CHILD[name]) return r; const o = { ...r }; for (const [t, fk, as] of CHILD[name]) o[as] = T[t].filter((l) => l[fk] === r.id); return o; };
  const sum = (l, k) => l.reduce((a, r) => a + Number(r[k] || 0), 0).toFixed(3);
  const apply = (r, data) => { for (const [k, v] of Object.entries(data)) r[k] = v && typeof v === 'object' && 'increment' in v ? (r[k] || 0) + v.increment : v; return r; };
  return {
    findMany: async ({ where } = {}) => T[name].filter((r) => match(r, where)).map(kids),
    findFirst: async ({ where } = {}) => kids(T[name].filter((r) => match(r, where)).at(-1) || null),
    findUnique: async ({ where }) => kids(T[name].find((r) => Object.entries(where).every(([k, v]) => r[k] === v)) || null),
    count: async ({ where } = {}) => T[name].filter((r) => match(r, where)).length,
    create: async ({ data }) => {
      const { lines, ...rest } = data?.lines?.create ? data : { ...data, lines: undefined };
      if (!data?.lines?.create && data?.lines !== undefined) rest.lines = data.lines; // JSON column, not a relation
      const r = { id: `${name}${++seq}`, createdAt: new Date(Date.now() + seq), ...DEFAULTS[name], ...rest };
      T[name].push(r);
      if (lines?.create) { const [t, fk] = CHILD[name][0]; lines.create.forEach((l) => T[t].push({ id: `l${++seq}`, [fk]: r.id, ...l })); }
      return kids(r);
    },
    createMany: async ({ data }) => { data.forEach((d) => T[name].push({ id: `${name}${++seq}`, createdAt: new Date(Date.now() + seq), ...d })); return { count: data.length }; },
    update: async ({ where, data }) => apply(T[name].find((r) => r.id === where.id), data),
    updateMany: async ({ where, data }) => { const l = T[name].filter((r) => match(r, where)); l.forEach((r) => apply(r, data)); return { count: l.length }; },
    deleteMany: async ({ where }) => { const keep = T[name].filter((r) => !match(r, where)); const n = T[name].length - keep.length; T[name].splice(0, T[name].length, ...keep); return { count: n }; },
    aggregate: async ({ where, _sum }) => { const l = T[name].filter((r) => match(r, where)); return { _sum: Object.fromEntries(Object.keys(_sum).map((k) => [k, sum(l, k)])) }; },
  };
}
const db = {};
vi.mock('../utils/prisma.js', () => ({ default: db }));
const sale = await import('../services/sales/sale.service.js');
const customers = await import('../services/sales/customer.service.js');
const returns = await import('../services/sales/return.service.js');
const challans = await import('../services/sales/challan.service.js');
const advances = await import('../services/sales/advance.service.js');
const credit = await import('../services/sales/credit.service.js');
const { financialYear } = await import('../services/finance/finance.service.js');
const { todayIST } = await import('../services/inventory/stock.service.js');
const admin = { id: 'u1', role: 'ADMIN' };
const staff = { id: 'u2', role: 'SALES' };
const FY = financialYear(new Date(`${todayIST()}T00:00:00.000Z`));
const vlines = (voucherId) => T.voucherLine.filter((l) => l.voucherId === voucherId);
const bal = (lines) => lines.reduce((s, l) => s + Math.round(Number(l.debit) * 100) - Math.round(Number(l.credit) * 100), 0);
const piece = (id, barcode, over = {}) => ({ id, barcode, branchId: 'b1', status: 'IN_STOCK', grossWeight: 10.5, netWeight: 10, stoneWeight: 0.5, hmCharge: null, stoneValue: null, modelId: 'm1', ...over });

beforeEach(() => {
  seq = 0;
  T = {
    branch: [{ id: 'b1', name: 'Calicut', code: 'CLT', gstRegistrationId: 'g1', companyId: 'c1' }, { id: 'b2', name: 'No GST', code: 'NG', gstRegistrationId: null }],
    gstRegistration: [{ id: 'g1', gstin: '32AAACA1234B1Z5', stateCode: '32', state: 'Kerala', legalName: 'Alpha Jewels', isActive: true }],
    company: [{ id: 'c1', name: 'Alpha Jewels Pvt Ltd' }],
    invoiceSeries: [{ id: 's1', gstRegistrationId: 'g1', docType: 'TAX_INVOICE', scope: 'UNIFIED', financialYear: FY, prefix: '20KLSI', padding: 6, startSeq: 1942, current: 1941, branchId: null, isDefault: true, isActive: true },
      { id: 's2', gstRegistrationId: 'g1', docType: 'CREDIT_NOTE', scope: 'UNIFIED', financialYear: FY, prefix: '20KLCN', padding: 6, startSeq: 66, current: 65, branchId: null, isDefault: true, isActive: true }],
    user: [{ id: 'u1', name: 'Admin', isActive: true }, { id: 'u2', name: 'Riya', isActive: true }],
    customer: [{ id: 'cu1', firstName: 'Anupama', lastName: '', phone: '9847000001', gstin: null, ledgerAccountId: null }],
    designModel: [], product: [{ id: 'p1', name: 'Necklace', hsnCode: '711319' }], productMaster: [{ id: 'k22', name: '22K', type: 'PURITY' }, { id: 'gold', name: 'Gold', type: 'CATEGORY' }],
    metalRate: [{ id: 'r1', branchId: 'b1', purityId: 'k22', ratePerGram: '7000.00' }],
    stockPiece: [piece('pc1', 'AJ0001'), piece('pc2', 'AJ0002', { netWeight: 5, grossWeight: 5 }), piece('pc3', 'AJ0003', { branchId: 'b2' })],
    makingChargeAgreement: [], discountLimit: [], stoneDiscountLimit: [], stockActivity: [], sale: [], saleLine: [], salePayment: [],
    paymentMethod: [{ id: 'cash', name: 'Cash', code: 'CASH', type: 'CASH', ledgerAccountId: 'acCash', isActive: true }, { id: 'upi', name: 'UPI', code: 'UPI', type: 'UPI', ledgerAccountId: null, isActive: true },
      { id: 'cr', name: 'Credit', code: 'CREDIT', type: 'CREDIT', ledgerAccountId: null, isActive: true }],
    financeAccount: [{ id: 'acCash', name: 'Cash', group: 'CASH_IN_HAND', isActive: true }], voucher: [], voucherLine: [], financialYear: [], postingRule: [],
    salesReturn: [], salesReturnLine: [], salesCreditNote: [], deliveryChallan: [], customerAdvance: [], creditSettlement: [],
    advancePlan: [{ id: 'ap30', name: 'ADVANCE PLAN 30%', type: 'NORMAL', branchIds: [], advanceFrom: '30.000', advanceTo: '100.000', days: 180, isActive: true }],
  };
  const model = { id: 'm1', name: 'Lakshmi Necklace', designCode: 'NK01', categoryId: 'gold', purityId: 'k22', productIds: ['p1'], mcMode: 'MANUAL', mcPercent: 10, mcPerGram: null, pieceRate: null, mrpRate: null, mcTouchRates: [], stones: [] };
  for (const p of T.stockPiece) p.model = model;
  for (const k of Object.keys(T)) db[k] = table(k);
  db.$transaction = async (fn) => { // rolls back on error, like Postgres
    const snap = Object.fromEntries(Object.entries(T).map(([k, rows]) => [k, rows.map((r) => ({ ...r }))]));
    try { return await fn(db); } catch (e) { for (const k of Object.keys(T)) T[k].splice(0, T[k].length, ...snap[k]); throw e; }
  };
  db.$queryRaw = async () => [{ locked: 1 }];
});

const est = (over = {}, user = admin) => sale.saveEstimate(user, { branchId: 'b1', salesmanId: 'u2', lines: [{ barcode: 'aj0001' }], ...over });

describe('pricing and estimates', () => {
  it('prices metal × net weight + making, 3% GST split CGST / SGST in the branch state, rounded to the rupee', async () => {
    const s = await est();
    // 10 g × ₹7,000 = 70,000; making 10% = 7,000; taxable 77,000; GST 2,310
    expect(s.lines[0]).toMatchObject({ barcode: 'AJ0001', name: 'Necklace', hsn: '711319', metalValue: 70000, making: 7000, taxable: 77000, gst: 2310, total: 79310 });
    expect(s).toMatchObject({ status: 'ESTIMATE', estimateNo: `EST/CLT/${FY}/0001`, customerName: 'Walk-in Customer', placeOfSupply: '32', cgst: 1155, sgst: 1155, igst: 0, total: 79310, salesman: 'Riya' });
    const q = await sale.quote(admin, { branchId: 'b1', lines: [{ barcode: 'AJ0001', discount: '0.40' }] });
    expect(q).toMatchObject({ taxable: 76999.6, total: 79310, roundOff: 0.41 });
  });
  it('a customer GSTIN from another state makes it IGST', async () => {
    const c = await customers.create(admin, { name: 'Moricap Jewels', phone: '98470 00002', partyType: 'B2B', gstin: '33GSPTN0231G1ZM' });
    expect(c).toMatchObject({ state: 'TAMIL NADU', pan: 'GSPTN0231G', gstVerified: true });
    const s = await est({ customerId: c.id });
    expect(s).toMatchObject({ placeOfSupply: '33', igst: 2310, cgst: 0, customerGstin: '33GSPTN0231G1ZM' });
  });
  it('checks branch GST, stock branch, rates and the role discount limit', async () => {
    await expect(est({ branchId: 'b2', lines: [{ barcode: 'AJ0003' }] })).rejects.toMatchObject({ message: expect.stringContaining('no GST registration') });
    await expect(est({ lines: [{ barcode: 'AJ0003' }] })).rejects.toMatchObject({ message: "AJ0003 is not in this branch's stock" });
    await expect(est({ lines: [{ barcode: 'AJ0001' }, { barcode: 'aj0001' }] })).rejects.toMatchObject({ message: 'AJ0001 is on the bill twice' });
    T.metalRate = [];
    await expect(est()).rejects.toMatchObject({ message: expect.stringContaining('No 22K rate') });
    T.metalRate = [{ id: 'r1', branchId: 'b1', purityId: 'k22', ratePerGram: '7000.00' }];
    // Staff with no rule may give nothing; a 5% rule allows ₹350 on ₹7,000 making
    await expect(est({ lines: [{ barcode: 'AJ0001', discount: 1 }] }, staff)).rejects.toMatchObject({ message: expect.stringContaining('at most ₹0.00') });
    T.discountLimit.push({ id: 'd1', role: 'SALES', branchId: null, categoryId: null, productId: null, maxPct: '5.000', isActive: true });
    await expect(est({ lines: [{ barcode: 'AJ0001', discount: 351 }] }, staff)).rejects.toMatchObject({ message: expect.stringContaining('at most ₹350.00') });
    expect((await est({ lines: [{ barcode: 'AJ0001', discount: 350 }] }, staff)).discount).toBe(350);
    await expect(est({ lines: [{ barcode: 'AJ0001', discount: 7001 }] })).rejects.toMatchObject({ message: expect.stringContaining('at most ₹7000.00') });
  });
});

describe('cash counter', () => {
  it('push reserves the pieces once; cancel releases them', async () => {
    const a = await est(), b = await est();
    expect((await sale.push(admin, a.id)).status).toBe('PENDING');
    expect(T.stockPiece.find((p) => p.id === 'pc1').status).toBe('RESERVED');
    await expect(sale.push(admin, b.id)).rejects.toMatchObject({ statusCode: 409 });
    expect(T.sale.find((s) => s.id === b.id).status).toBe('ESTIMATE'); // rolled back
    await expect(sale.cancel(admin, a.id, '')).rejects.toMatchObject({ message: 'Enter the reason for cancelling' });
    await sale.cancel(admin, a.id, 'Customer left');
    expect(T.stockPiece.find((p) => p.id === 'pc1').status).toBe('IN_STOCK');
  });
  it('settling issues the GST invoice number, sells the pieces and posts a balanced SALES voucher', async () => {
    const s = await est({ lines: [{ barcode: 'AJ0001' }, { barcode: 'AJ0002' }] });
    await sale.push(admin, s.id);
    const total = s.total; // 79,310 + 39,655 = 118,965
    expect(total).toBe(118965);
    await expect(sale.settle(admin, s.id, { payments: [{ methodId: 'cash', amount: 1000 }] })).rejects.toMatchObject({ message: expect.stringContaining('add up to ₹1000.00') });
    await expect(sale.settle(admin, s.id, { payments: [{ methodId: 'upi', amount: total }] })).rejects.toMatchObject({ message: expect.stringContaining('UPI has no ledger') });
    await expect(sale.settle(admin, s.id, { payments: [{ methodId: 'cr', amount: total }] })).rejects.toMatchObject({ message: 'Credit needs a saved customer on the bill' });
    const done = await sale.settle(admin, s.id, { payments: [{ methodId: 'cash', amount: total }] });
    expect(done).toMatchObject({ status: 'INVOICED', invoiceNo: '20KLSI2627001942'.replace('2627', `${FY.slice(2, 4)}${FY.slice(5, 7)}`), paid: total, balance: 0 });
    expect(T.stockPiece.filter((p) => ['pc1', 'pc2'].includes(p.id)).map((p) => p.status)).toEqual(['SOLD', 'SOLD']);
    const v = T.voucher.find((x) => x.id === T.sale[0].voucherId);
    expect(v).toMatchObject({ type: 'SALES', referenceNo: done.invoiceNo, entryType: 'SALES' });
    expect(bal(vlines(v.id))).toBe(0);
    expect(T.invoiceSeries[0].current).toBe(1942);
    await expect(sale.settle(admin, s.id, { payments: [{ methodId: 'cash', amount: total }] })).rejects.toMatchObject({ message: 'This bill is already paid' });
  });
  it('credit goes to the customer debtor ledger; a missing series stops the bill without side effects', async () => {
    const s = await est({ customerId: 'cu1' });
    await sale.push(admin, s.id);
    const series = T.invoiceSeries.splice(0);
    await expect(sale.settle(admin, s.id, { payments: [{ methodId: 'cash', amount: s.total }] })).rejects.toMatchObject({ message: expect.stringContaining('No active tax invoice series') });
    expect(T.stockPiece.find((p) => p.id === 'pc1').status).toBe('RESERVED');
    T.invoiceSeries.push(...series);
    const done = await sale.settle(admin, s.id, { payments: [{ methodId: 'cash', amount: 30000 }, { methodId: 'cr', amount: s.total - 30000 }] });
    expect(done).toMatchObject({ paid: 30000, balance: s.total - 30000 });
    const debtor = T.financeAccount.find((a) => a.group === 'SUNDRY_DEBTORS');
    expect(debtor.name).toBe('ANUPAMA - 9847000001');
    expect(T.customer[0].ledgerAccountId).toBe(debtor.id);
    expect(bal(vlines(T.sale[0].voucherId))).toBe(0);
  });
});

describe('B2B and wholesale invoices', () => {
  it('B2B needs a party with a GSTIN and is invoiced on its account at once', async () => {
    await expect(sale.invoice(admin, { kind: 'B2B', branchId: 'b1', lines: [{ barcode: 'AJ0001' }] })).rejects.toMatchObject({ message: 'Choose the B2B party' });
    await expect(sale.invoice(admin, { kind: 'B2B', branchId: 'b1', customerId: 'cu1', lines: [{ barcode: 'AJ0001' }] })).rejects.toMatchObject({ message: expect.stringContaining('has no GSTIN') });
    const c = await customers.create(admin, { name: 'Moricap Jewels', phone: '9847000002', partyType: 'B2B', gstin: '33GSPTN0231G1ZM' });
    const s = await sale.invoice(admin, { kind: 'B2B', branchId: 'b1', customerId: c.id, lines: [{ barcode: 'AJ0001' }] });
    expect(s).toMatchObject({ kind: 'B2B', status: 'INVOICED', estimateNo: `B2B/CLT/${FY}/0001`, igst: 2310, total: 79310, paid: 0, balance: 79310 });
    expect(s.invoiceNo).toMatch(/^20KLSI\d{4}001942$/);
    expect(T.stockPiece.find((p) => p.id === 'pc1').status).toBe('SOLD');
    const v = vlines(T.sale[0].voucherId);
    expect(bal(v)).toBe(0);
    expect(v.find((l) => Number(l.debit) > 0).accountId).toBe(T.financeAccount.find((a) => a.group === 'SUNDRY_DEBTORS').id);
    await expect(sale.invoice(admin, { kind: 'B2B', branchId: 'b1', customerId: c.id, lines: [{ barcode: 'AJ0001' }] })).rejects.toMatchObject({ message: 'AJ0001 is sold, not in stock' });
  });
  it('wholesale prices by touch against the reference purity, with the header GST %', async () => {
    const base = { kind: 'WHOLESALE', branchId: 'b1', customerId: 'cu1', rate: 7500, refPurity: 99.5, gstRate: 3 };
    await expect(sale.quote(admin, { ...base, lines: [{ barcode: 'AJ0001' }] })).rejects.toMatchObject({ message: expect.stringContaining('Enter the touch %') });
    await expect(sale.quote(admin, { ...base, rate: 0, lines: [{ barcode: 'AJ0001', touch: 92 }] })).rejects.toMatchObject({ message: 'Enter the gold rate' });
    await expect(sale.quote(admin, { ...base, gstRate: 4, lines: [{ barcode: 'AJ0001', touch: 92 }] })).rejects.toMatchObject({ message: expect.stringContaining('GST % must be') });
    // 10 g × 92 ÷ 99.5 × ₹7,500 = ₹69,346.73; GST 3% = ₹2,080.40
    const q = await sale.quote(admin, { ...base, lines: [{ barcode: 'AJ0001', touch: 92 }] });
    expect(q.lines[0]).toMatchObject({ metalValue: 69346.73, making: 0, taxable: 69346.73, gst: 2080.4, gstRate: 3, touch: 92 });
    const s = await sale.invoice(admin, { ...base, lines: [{ barcode: 'AJ0001', touch: 92 }] });
    expect(s).toMatchObject({ kind: 'WHOLESALE', total: 71427, balance: 71427, cgst: 1040.2, sgst: 1040.2 });
    expect(s.lines[0]).toMatchObject({ gstRate: 3, priceSpec: 'Touch 92% @ 99.5' });
    expect(bal(vlines(T.sale[0].voucherId))).toBe(0);
  });
});

describe('customer directory', () => {
  it('needs a 10-digit unique phone; B2B needs a GSTIN', async () => {
    await expect(customers.create(admin, { name: 'X', phone: '123' })).rejects.toMatchObject({ message: 'Phone must be a 10-digit number' });
    await expect(customers.create(admin, { name: 'X', phone: '+91 98470 00001' })).rejects.toMatchObject({ message: expect.stringContaining('already belongs to Anupama') });
    await expect(customers.create(admin, { name: 'X', phone: '9847000009', partyType: 'B2B' })).rejects.toMatchObject({ message: 'A B2B customer needs a GSTIN' });
    const c = await customers.create(admin, { title: 'Mrs', name: 'Haseena  Beevi', phone: '09847000009', pincode: '673001' });
    expect(c).toMatchObject({ firstName: 'Haseena', lastName: 'Beevi', phone: '9847000009', partyType: 'B2C', gstVerified: false });
  });
});

describe('sales returns and credit notes', () => {
  // A ₹1,18,965 bill for two pieces: ₹30,000 cash, the rest on the customer's account
  const billed = async () => {
    const s = await est({ customerId: 'cu1', lines: [{ barcode: 'AJ0001' }, { barcode: 'AJ0002' }] });
    await sale.push(admin, s.id);
    return sale.settle(admin, s.id, { payments: [{ methodId: 'cash', amount: 30000 }, { methodId: 'cr', amount: s.total - 30000 }] });
  };
  it('a manager approves a return: items back in stock, credit note numbered from its series, balance reduced', async () => {
    const inv = await billed();
    const st = await returns.validateInvoice(inv.invoiceNo.toLowerCase());
    expect(st.lines.map((l) => l.creditable)).toEqual([77000, 38500]);
    const line = st.lines.find((l) => l.barcode === 'AJ0002');
    await expect(returns.requestReturn(staff, { invoiceNo: inv.invoiceNo, lines: [line.id] })).rejects.toMatchObject({ message: 'Enter the reason for the return' });
    const r = await returns.requestReturn(staff, { invoiceNo: inv.invoiceNo, lines: [line.id], reason: 'Size issue' });
    expect(r).toMatchObject({ status: 'PENDING', returnNo: `SR/CLT/${FY}/0001`, taxable: 38500, gst: 1155, total: 39655, invoiceNo: inv.invoiceNo });
    await expect(returns.requestReturn(staff, { invoiceNo: inv.invoiceNo, lines: [line.id], reason: 'again' })).rejects.toMatchObject({ message: expect.stringContaining('already on return') });
    await expect(returns.approveReturn(staff, r.id, { settlement: 'ACCOUNT' })).rejects.toMatchObject({ statusCode: 403 });
    const done = await returns.approveReturn(admin, r.id, { settlement: 'ACCOUNT' });
    expect(done).toMatchObject({ status: 'APPROVED', creditNoteNo: expect.stringMatching(/^20KLCN\d{4}000066$/) });
    expect(T.stockPiece.find((p) => p.id === 'pc2').status).toBe('IN_STOCK');
    const note = T.salesCreditNote[0];
    expect(note).toMatchObject({ kind: 'RETURN', settlement: 'ACCOUNT', originalInvoiceNo: inv.invoiceNo, total: '39655.00' });
    expect(bal(vlines(note.voucherId))).toBe(0);
    // ₹88,965 was due; the ₹39,655 credit pays part of it
    expect(Number(T.sale[0].balance)).toBe(88965 - 39655);
    expect((await returns.validateInvoice(inv.invoiceNo)).lines.find((l) => l.barcode === 'AJ0002').creditable).toBe(0);
  });
  it('a value credit note is capped by what is left on the line; refunds need the invoice paid up', async () => {
    const inv = await billed();
    const [l1] = (await returns.validateInvoice(inv.invoiceNo)).lines;
    const base = { saleId: inv.id, kind: 'DISCOUNT', reason: 'Loyalty discount', settlement: 'ACCOUNT' };
    await expect(returns.createCreditNote(admin, { ...base, lines: [{ saleLineId: l1.id, taxable: 77001 }] })).rejects.toMatchObject({ message: expect.stringContaining('at most ₹77000.00') });
    await expect(returns.createCreditNote(admin, { ...base, settlement: 'REFUND', refundMethodId: 'cash', lines: [{ saleLineId: l1.id, taxable: 1000 }] })).rejects.toMatchObject({ message: expect.stringContaining('still has ₹88965.00 due') });
    const n = await returns.createCreditNote(admin, { ...base, lines: [{ saleLineId: l1.id, taxable: 1000 }] });
    expect(n).toMatchObject({ kind: 'DISCOUNT', taxable: 1000, cgst: 15, sgst: 15, total: 1030 });
    expect((await returns.validateInvoice(inv.invoiceNo)).lines[0]).toMatchObject({ credited: 1000, creditable: 76000 });
    expect((await returns.listNotes({})).summary).toMatchObject({ count: 1, value: 1030, taxReversed: 30 });
  });
});

describe('delivery challans', () => {
  it('needs a reason and items; numbered per branch; cancel needs a reason', async () => {
    await expect(challans.create(admin, { branchId: 'b1', items: [{ productId: 'p1', qty: 1 }] })).rejects.toMatchObject({ message: 'Choose the reason for movement' });
    await expect(challans.create(admin, { branchId: 'b1', reason: 'EXHIBITION', items: [] })).rejects.toMatchObject({ message: 'Add at least one item' });
    await expect(challans.create(admin, { branchId: 'b1', reason: 'EXHIBITION', items: [{ productId: 'p1', qty: 0 }] })).rejects.toMatchObject({ message: expect.stringContaining('quantity') });
    const c = await challans.create(admin, { branchId: 'b1', reason: 'EXHIBITION', vehicleNo: 'kl11ab1234', items: [{ productId: 'p1', qty: 3, description: 'Bridal set' }] });
    expect(c).toMatchObject({ challanNo: expect.stringMatching(/^DC\/CLT\/\d{4}-\d{2}\/0001$/), vehicleNo: 'KL11AB1234', itemCount: 3, status: 'ISSUED' });
    expect(c.items[0]).toMatchObject({ name: 'Necklace', hsn: '711319' });
    await expect(challans.cancel(admin, c.id, '')).rejects.toMatchObject({ message: 'Enter the reason for cancelling' });
    expect((await challans.cancel(admin, c.id, 'Exhibition postponed')).status).toBe('CANCELLED');
  });
});

describe('customer advances', () => {
  it('books a weight within the plan %, is paid at the counter, used on a bill and the rest refunded', async () => {
    // 10 g of 22K at ₹7,000 = ₹70,000; a 30% plan needs at least ₹21,000
    const base = { branchId: 'b1', customerId: 'cu1', planId: 'ap30', purityId: 'k22', bookedWt: 10 };
    await expect(advances.create(admin, { ...base, amount: 20000 })).rejects.toMatchObject({ message: expect.stringContaining('between ₹21000.00 and ₹70000.00') });
    const a = await advances.create(admin, { ...base, amount: 50000 });
    expect(a).toMatchObject({ status: 'PENDING', advanceNo: `ADV/CLT/${FY}/0001`, boardRate: 7000, bookedWt: 10, plan: 'ADVANCE PLAN 30%', balance: 50000 });
    await expect(advances.pay(admin, a.id, { payments: [{ methodId: 'cash', amount: 40000 }] })).rejects.toMatchObject({ message: expect.stringContaining('add up to ₹40000.00') });
    await expect(advances.pay(admin, a.id, { payments: [{ methodId: 'cr', amount: 50000 }] })).rejects.toMatchObject({ message: 'Credit cannot be used here' });
    expect((await advances.pay(admin, a.id, { payments: [{ methodId: 'cash', amount: 50000 }] })).status).toBe('OPEN');
    expect(bal(vlines(T.customerAdvance[0].voucherId))).toBe(0);
    await expect(advances.cancel(admin, a.id, 'x')).rejects.toMatchObject({ message: expect.stringContaining('Only an unpaid advance') });
    // A ₹79,310 bill: more than the advance holds is refused; ₹45,000 from it and cash for the rest works
    const s = await est({ customerId: 'cu1' });
    await sale.push(admin, s.id);
    await expect(sale.settle(admin, s.id, { payments: [{ advanceId: a.id, amount: 50001 }, { methodId: 'cash', amount: s.total - 50001 }] })).rejects.toMatchObject({ message: expect.stringContaining('Only ₹50000.00 is left') });
    const done = await sale.settle(admin, s.id, { payments: [{ advanceId: a.id, amount: 45000 }, { methodId: 'cash', amount: s.total - 45000 }] });
    expect(done.payments.map((p) => p.label)).toEqual(['Cash', `Advance ${a.advanceNo}`]);
    expect(bal(vlines(T.sale[0].voucherId))).toBe(0);
    expect((await advances.get(a.id))).toMatchObject({ used: 45000, balance: 5000, status: 'OPEN' });
    await expect(advances.refund(admin, a.id, { payments: [{ methodId: 'cash', amount: 6000 }] })).rejects.toMatchObject({ message: 'Only ₹5000.00 is left on this advance' });
    expect(await advances.refund(admin, a.id, { payments: [{ methodId: 'cash', amount: 5000 }] })).toMatchObject({ balance: 0, status: 'CLOSED', settled: 50000 });
  });
  it('a general deposit needs no plan; another customer cannot use it', async () => {
    const a = await advances.create(admin, { branchId: 'b1', customerId: 'cu1', amount: 1000 });
    await advances.pay(admin, a.id, { payments: [{ methodId: 'cash', amount: 1000 }] });
    const c = await customers.create(admin, { name: 'Other', phone: '9847000077' });
    const s = await est({ customerId: c.id });
    await sale.push(admin, s.id);
    await expect(sale.settle(admin, s.id, { payments: [{ advanceId: a.id, amount: 1000 }, { methodId: 'cash', amount: s.total - 1000 }] })).rejects.toMatchObject({ message: 'That advance does not belong to this customer' });
  });
});

describe('credit management', () => {
  it('lists debtors and settles the oldest invoices first with a balanced receipt', async () => {
    for (const code of ['AJ0001', 'AJ0002']) {
      const s = await est({ customerId: 'cu1', lines: [{ barcode: code }] });
      await sale.push(admin, s.id);
      await sale.settle(admin, s.id, { payments: [{ methodId: 'cr', amount: s.total }], dueDate: '2099-01-01' });
    }
    const d = await credit.debtors({});
    expect(d.summary).toMatchObject({ outstanding: 79310 + 39655, debtors: 1 });
    expect(d.data[0]).toMatchObject({ customerName: 'Anupama', invoices: 2, outstanding: 118965, careOf: ['Riya'] });
    await expect(credit.settle(admin, { customerId: 'cu1', methodId: 'cash', amount: 200000 })).rejects.toMatchObject({ message: expect.stringContaining('Only ₹118965.00 is due') });
    const st = await credit.settle(admin, { customerId: 'cu1', methodId: 'cash', amount: 90000, reference: 'Paid at counter' });
    expect(st.allocations.map((a) => a.amount)).toEqual([79310, 10690]);
    expect((await credit.dues('cu1')).map((x) => x.balance)).toEqual([28965]);
    expect(bal(vlines(T.creditSettlement[0].voucherId))).toBe(0);
    expect((await credit.settlements({})).data[0]).toMatchObject({ method: 'Cash', amount: 90000 });
  });
});
