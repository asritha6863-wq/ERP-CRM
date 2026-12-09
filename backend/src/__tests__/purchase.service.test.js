import { describe, it, expect, vi, beforeEach } from 'vitest';

let T, seq, vouchers;
const nid = (p) => `${p}${++seq}`;
const match = (row, where = {}) => Object.entries(where).every(([k, w]) => {
  if (k === 'AND') return w.every((x) => match(row, x));
  if (k === 'OR') return w.some((x) => match(row, x));
  const v = row[k];
  if (w === null || typeof w !== 'object' || w instanceof Date) return v === w || (v instanceof Date && +v === +w);
  if ('in' in w) return w.in.includes(v);
  if ('equals' in w) return String(v || '').toLowerCase() === String(w.equals).toLowerCase();
  if ('startsWith' in w) return String(v || '').startsWith(w.startsWith);
  if ('contains' in w) return String(v || '').toLowerCase().includes(String(w.contains).toLowerCase());
  return true;
});
const table = (name, defaults = {}) => ({
  findMany: async ({ where } = {}) => T[name].filter((r) => match(r, where)).map((r) => (name === 'stockPiece' ? { ...r, model: { purityId: '22k' } } : r)),
  findFirst: async ({ where } = {}) => T[name].filter((r) => match(r, where)).at(-1) || null,
  findUnique: async ({ where, include }) => {
    const r = T[name].find((x) => x.id === where.id);
    return r && include?.lines ? { ...r, lines: T.purchaseBillLine.filter((l) => l.billId === r.id) } : r || null;
  },
  count: async ({ where } = {}) => T[name].filter((r) => match(r, where)).length,
  create: async ({ data }) => {
    const { lines, ...rest } = data;
    const r = { id: nid(name), createdAt: new Date(Date.now() + seq), ...defaults, ...rest };
    T[name].push(r);
    lines?.create?.forEach((l) => T.purchaseBillLine.push({ id: nid('line'), billId: r.id, ...l }));
    return r;
  },
  update: async ({ where, data }) => Object.assign(T[name].find((r) => r.id === where.id), data),
  updateMany: async ({ where, data }) => { const l = T[name].filter((r) => match(r, where)); l.forEach((r) => Object.assign(r, data)); return { count: l.length }; },
  aggregate: async ({ where }) => {
    const l = T[name].filter((r) => match(r, where));
    const s = (k) => l.reduce((a, r) => a + Number(r[k]), 0);
    return { _sum: { qty: s('qty'), grossWt: s('grossWt').toFixed(3), netWt: s('netWt').toFixed(3) } };
  },
});
const db = {};
vi.mock('../utils/prisma.js', () => ({ default: db }));
vi.mock('../services/finance/finance.service.js', () => ({
  financialYear: () => '2026-27',
  postVoucherInTx: async (tx, user, v) => {
    const dr = v.lines.reduce((s, l) => s + l.debit, 0), cr = v.lines.reduce((s, l) => s + l.credit, 0);
    if (dr !== cr) throw new Error('unbalanced');
    const out = { id: nid('v'), status: 'POSTED', ...v }; vouchers.push(out); T.voucher.push(out); return out;
  },
  systemAccountInTx: async (tx, key) => ({ id: key }),
  supplierLedgerInTx: async (tx, name) => ({ id: `creditor:${name}` }),
}));
const pb = await import('../services/inventory/purchase.service.js');

const user = { id: 'u1' };
beforeEach(() => {
  seq = 0; vouchers = [];
  T = {
    branch: [{ id: 'b1', name: 'Kochi' }],
    productMaster: [{ id: 'sup', name: 'Marina Bullion', type: 'SUPPLIER', isActive: true }, { id: '22k', name: '22K', type: 'PURITY' }],
    product: [{ id: 'bar', name: 'Gold Bar', nonBarcode: true, purityId: '22k', hsnCode: '7108' }, { id: 'ring', name: 'Ring', nonBarcode: false, purityId: '22k', hsnCode: '7113' }],
    stockPiece: [{ id: 'pc1', barcode: 'RNG-001', status: 'IN_STOCK', branchId: 'b1', modelId: 'm1' }],
    financeAccount: [{ id: 'cash', group: 'CASH_IN_HAND', isActive: true }],
    looseStockMovement: [], purchaseBill: [], purchaseBillLine: [], purchaseReceipt: [{ id: 'prn1', receiptNo: 'PRN/2026-27/0001', status: 'PENDING', supplierId: 'sup' }],
    voucher: [], designModel: [],
  };
  for (const k of Object.keys(T)) db[k] = table(k, k === 'purchaseBill' ? { status: 'POSTED' } : {});
  db.$transaction = async (fn) => fn(db);
  db.$queryRaw = async () => [{ locked: 1 }];
});

describe('line valuation', () => {
  const opts = { touchwise: false, purchaseType: 'FIX', taxFree: false };
  it('net, pure, metal, making, GST', () => {
    const l = pb.calcLine({ qty: 1, grossWt: '10.5', stoneWt: '0.5', touch: '92', rate: '6500', mkPct: '10', mkPerG: '100', pcRate: '50', stoneValue: '1000', gstRate: 3 }, opts);
    expect(l).toMatchObject({ net: 10000, pure: 9200, metal: 6500000, making: 650000 + 100000 + 5000, taxable: 6500000 + 755000 + 100000 });
    expect(l.tax).toBe(Math.round(l.taxable * 0.03));
  });
  it('touchwise values the pure weight; unfix has no metal value', () => {
    expect(pb.calcLine({ grossWt: '10', touch: '91.6', rate: '7000' }, { ...opts, touchwise: true })).toMatchObject({ pure: 9160, metal: 6412000 });
    expect(pb.calcLine({ grossWt: '10', touch: '91.6', mkPerG: '200' }, { ...opts, purchaseType: 'UNFIX' })).toMatchObject({ metal: 0, making: 200000 });
    expect(pb.calcLine({ grossWt: '10', touch: '92', rate: '100' }, { ...opts, taxFree: true }).tax).toBe(0);
  });
  it('rejects bad lines', () => {
    expect(() => pb.calcLine({ grossWt: '5', stoneWt: '6', touch: '92', rate: '1' }, opts)).toThrow(/weigh more than the gross/);
    expect(() => pb.calcLine({ grossWt: '5', touch: '120', rate: '1' }, opts)).toThrow(/touch/);
    expect(() => pb.calcLine({ grossWt: '5', touch: '92' }, opts)).toThrow(/rate/);
  });
  it('bill totals add charges at 3% and split GST', () => {
    const l = pb.calcLine({ grossWt: '10', touch: '92', rate: '1000' }, opts); // 10,000.00 taxable, 300.00 GST
    const t = pb.calcTotals([l], [{ label: 'Courier', amount: 50000 }], false);
    expect(t).toMatchObject({ taxable: 1050000, tax: 31500, cgst: 15750, sgst: 15750, total: 1081500 });
  });
});

describe('purchase entry', () => {
  const entry = (o = {}) => ({ branchId: 'b1', supplierId: 'sup', date: '2026-12-08', invoiceNo: 'INV-9', lines: [{ productId: 'bar', qty: 1, grossWt: '100', touch: '99.5', rate: '7000' }], ...o });
  it('posts a balanced voucher, adds loose stock and converts the PRN', async () => {
    const b = await pb.createBill(user, 'RETAIL', 'PURCHASE', entry({ prnId: 'prn1' }));
    expect(b).toMatchObject({ billNo: 'RP/2026-27/0001', taxable: 700000, cgst: 10500, sgst: 10500, total: 721000, prnNo: 'PRN/2026-27/0001' });
    const v = vouchers[0];
    expect(v.type).toBe('PURCHASE');
    expect(v.lines.find((l) => l.accountId === 'creditor:Marina Bullion')).toMatchObject({ credit: 72100000 });
    expect(v.lines.find((l) => l.accountId === 'PURCHASE')).toMatchObject({ debit: 70000000 });
    expect(T.looseStockMovement).toEqual([expect.objectContaining({ productId: 'bar', qty: 1, grossWt: '100.000', sourceType: 'PURCHASE' })]);
    expect(T.purchaseReceipt[0].status).toBe('CONVERTED');
    await expect(pb.createBill(user, 'RETAIL', 'PURCHASE', entry())).rejects.toMatchObject({ message: expect.stringContaining('already entered') });
  });
  it('unfix: metal weight owed to the supplier, credit only', async () => {
    await pb.createBill(user, 'WHOLESALE', 'PURCHASE', entry({ purchaseType: 'UNFIX', lines: [{ productId: 'bar', grossWt: '100', touch: '91.6', mkPerG: '150' }] }));
    const party = vouchers[0].lines.find((l) => l.accountId.startsWith('creditor'));
    expect(party).toMatchObject({ weight: 91600, credit: 1545000 }); // making 15,000 + 3% GST
    await expect(pb.createBill(user, 'WHOLESALE', 'PURCHASE', entry({ invoiceNo: 'X2', purchaseType: 'UNFIX', paymentMethod: 'CASH', paymentAccountId: 'cash', lines: [{ productId: 'bar', grossWt: '1', touch: '91.6' }] })))
      .rejects.toMatchObject({ message: expect.stringContaining('must be on credit') });
  });
  it('cancelling takes the stock back out and reopens the PRN', async () => {
    const b = await pb.createBill(user, 'RETAIL', 'PURCHASE', entry({ prnId: 'prn1' }));
    const c = await pb.cancelBill(user, b.id, 'Wrong invoice');
    expect(c.status).toBe('CANCELLED');
    expect(T.looseStockMovement.reduce((s, m) => s + Number(m.grossWt), 0)).toBe(0);
    expect(T.purchaseReceipt[0].status).toBe('PENDING');
  });
});

describe('purchase return', () => {
  it('returns a barcoded piece and loose stock; checks the loose balance', async () => {
    T.looseStockMovement.push({ productId: 'bar', branchId: 'b1', qty: 1, grossWt: '50.000', netWt: '50.000', stoneWt: '0', sourceType: 'PURCHASE' });
    const r = await pb.createBill(user, 'WHOLESALE', 'RETURN', { branchId: 'b1', supplierId: 'sup', lines: [
      { pieceId: 'pc1', grossWt: '4', touch: '91.6', rate: '7000' }, { productId: 'bar', qty: 1, grossWt: '20', touch: '99.5', rate: '7000' },
    ] });
    expect(r.billNo).toBe('WPR/2026-27/0001');
    expect(T.stockPiece[0].status).toBe('RETURNED');
    expect(vouchers[0]).toMatchObject({ type: 'PURCHASE_RETURN' });
    expect(vouchers[0].lines.find((l) => l.accountId.startsWith('creditor')).debit).toBeGreaterThan(0);
    await expect(pb.createBill(user, 'WHOLESALE', 'RETURN', { branchId: 'b1', supplierId: 'sup', lines: [{ productId: 'bar', qty: 1, grossWt: '40', touch: '99.5', rate: '1' }] }))
      .rejects.toMatchObject({ message: expect.stringContaining('only 30.000 g gross') });
    await expect(pb.createBill(user, 'WHOLESALE', 'RETURN', { branchId: 'b1', supplierId: 'sup', lines: [{ productId: 'ring', grossWt: '4', touch: '91.6', rate: '1' }] }))
      .rejects.toMatchObject({ message: expect.stringContaining('Scan the barcode') });
    await pb.cancelBill(user, r.id, 'Supplier refused');
    expect(T.stockPiece[0].status).toBe('IN_STOCK');
  });
});
