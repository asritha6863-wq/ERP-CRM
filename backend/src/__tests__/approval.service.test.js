import { describe, it, expect, vi, beforeEach } from 'vitest';

let T, seq;
const nid = (p) => `${p}${++seq}`;
const CHILD = { approvalMemo: ['approvalMemoLine', 'memoId', 'lines'], approvalReceipt: ['approvalReceiptLine', 'receiptId', 'lines'], interCompanyTransfer: ['interCompanyLine', 'transferId', 'lines'], stockTransfer: ['stockTransferLine', 'transferId', 'lines'] };
const PARENT = { approvalMemoLine: ['memo', 'approvalMemo', 'memoId'] };
const eq = (v, w) => v === w || (v instanceof Date && w instanceof Date && +v === +w) || (v !== null && w !== null && v !== undefined && w !== undefined && typeof w !== 'object' && String(v) === String(w));
function match(row, where = {}) {
  return Object.entries(where).every(([k, w]) => {
    if (k === 'AND') return w.every((x) => match(row, x));
    if (k === 'OR') return w.some((x) => match(row, x));
    const v = row[k];
    if (w === null || typeof w !== 'object' || w instanceof Date) return w === null ? v == null : eq(v, w);
    if ('in' in w) return w.in.includes(v);
    if ('not' in w) return w.not === null ? v != null : v !== w.not;
    if ('equals' in w) return String(v).toLowerCase() === String(w.equals).toLowerCase();
    return true;
  });
}
const DEFAULTS = { approvalMemo: { status: 'OPEN' }, interCompanyTransfer: { status: 'DRAFT' }, stockTransfer: { status: 'IN_TRANSIT' },
  approvalMemoLine: { returnedQty: 0, soldQty: 0, returnedGrossWt: 0, returnedNetWt: 0, soldGrossWt: 0, soldNetWt: 0 } };
function table(name) {
  const withKids = (r, include) => {
    if (!r) return r;
    const o = { ...r };
    if (CHILD[name]) { const [t, fk, key] = CHILD[name]; o[key] = T[t].filter((l) => l[fk] === r.id); }
    if (PARENT[name] && include?.memo) { const [key, t, fk] = PARENT[name]; o[key] = T[t].find((x) => x.id === r[fk]); }
    if (name === 'stockPiece') o.model = T.designModel.find((m) => m.id === r.modelId);
    return o;
  };
  const add = (cur, inc) => Math.round((Number(cur) + Number(inc)) * 1000) / 1000;
  const apply = (r, data) => { for (const [k, v] of Object.entries(data)) r[k] = v && typeof v === 'object' && 'increment' in v ? add(r[k], v.increment) : v; return r; };
  return {
    findMany: async ({ where, include } = {}) => T[name].filter((r) => match(r, where)).map((r) => withKids(r, include)),
    findFirst: async ({ where } = {}) => withKids(T[name].filter((r) => match(r, where)).at(-1) || null),
    findUnique: async ({ where, include }) => withKids(T[name].find((r) => Object.entries(where).every(([k, v]) => r[k] === v)) || null, include),
    count: async ({ where } = {}) => T[name].filter((r) => match(r, where)).length,
    create: async ({ data }) => {
      const { lines, ...rest } = data;
      const r = { id: nid(name), createdAt: new Date(Date.now() + seq), ...DEFAULTS[name], ...rest };
      T[name].push(r);
      if (lines?.create) { const [t, fk] = CHILD[name]; lines.create.forEach((l) => T[t].push({ id: nid('l'), [fk]: r.id, ...DEFAULTS[t], ...l })); }
      return withKids(r);
    },
    update: async ({ where, data }) => apply(T[name].find((r) => r.id === where.id), data),
    updateMany: async ({ where, data }) => { const l = T[name].filter((r) => match(r, where)); l.forEach((r) => apply(r, data)); return { count: l.length }; },
    aggregate: async ({ where }) => {
      const l = T[name].filter((r) => match(r, where));
      const s = (k) => l.reduce((a, r) => a + Number(r[k] || 0), 0);
      return { _sum: { qty: s('qty'), grossWt: s('grossWt').toFixed(3), netWt: s('netWt').toFixed(3) } };
    },
  };
}
const db = {};
vi.mock('../utils/prisma.js', () => ({ default: db }));
const ap = await import('../services/inventory/approval.service.js');
const ic = await import('../services/inventory/interCompany.service.js');
const st = await import('../services/inventory/stock.service.js');

const user = { id: 'u1' };
beforeEach(() => {
  seq = 0;
  T = {
    company: [{ id: 'c1', name: 'Momentous' }, { id: 'c2', name: 'Moricap' }],
    branch: [{ id: 'b1', name: 'Kochi', companyId: 'c1' }, { id: 'b2', name: 'Thrissur', companyId: 'c1' }, { id: 'b3', name: 'Calicut', companyId: 'c2' }],
    user: [{ id: 'u1', name: 'Admin' }], productMaster: [{ id: 'sup', name: 'Marina', type: 'SUPPLIER', isActive: true }],
    customer: [{ id: 'cust', firstName: 'Anjali', lastName: 'Menon' }],
    designModel: [{ id: 'm1', name: 'Bangle', designCode: 'BNG', categoryId: null, purityId: null }],
    product: [{ id: 'chain', name: 'Loose Chain', nonBarcode: true }],
    stockPiece: [
      { id: 'p1', barcode: 'BNG-001', modelId: 'm1', branchId: 'b1', status: 'IN_STOCK', grossWeight: 10, netWeight: 9.5, stoneWeight: 0.5, cost: 60000 },
      { id: 'p2', barcode: 'BNG-002', modelId: 'm1', branchId: 'b1', status: 'IN_STOCK', grossWeight: 12, netWeight: 12, stoneWeight: 0, cost: 70000 },
    ],
    looseStockMovement: [{ productId: 'chain', branchId: 'b1', qty: 5, grossWt: '50.000', netWt: '50.000', stoneWt: '0', sourceType: 'RECEIPT' }],
    approvalMemo: [], approvalMemoLine: [], approvalReceipt: [], approvalReceiptLine: [], interCompanyTransfer: [], interCompanyLine: [], stockTransfer: [], stockTransferLine: [],
  };
  for (const k of Object.keys(T)) db[k] = table(k);
  db.$transaction = async (fn) => fn(db);
  db.$queryRaw = async () => [{ locked: 1 }];
});

describe('approval memos', () => {
  const memo = () => ap.createMemo(user, { branchId: 'b1', partyType: 'CUSTOMER', partyId: 'cust', lines: [
    { pieceId: 'p1', rate: '7000' }, { pieceId: 'p2', rate: '7000' }, { productId: 'chain', qty: 2, grossWt: '20', netWt: '20', rate: '6800' },
  ] });
  it('issue takes pieces and loose stock out, valued at net × rate + 3% GST', async () => {
    const m = await memo();
    expect(m).toMatchObject({ memoNo: expect.stringMatching(/^AI\//), status: 'OPEN', partyName: 'Anjali Menon', items: 3 });
    expect(m.lines[0]).toMatchObject({ taxable: 66500, tax: 1995, total: 68495, pendingQty: 1 });
    expect(T.stockPiece.map((p) => p.status)).toEqual(['ON_APPROVAL', 'ON_APPROVAL']);
    expect(T.looseStockMovement.at(-1)).toMatchObject({ qty: -2, grossWt: '-20.000', sourceType: 'APPROVAL_ISSUE' });
  });
  it('receipt: return one piece, mark one sold, part of the loose chain back; then close', async () => {
    const m = await memo();
    const [l1, l2, l3] = m.lines;
    const r = await ap.createReceipt(user, { branchId: 'b1', partyType: 'CUSTOMER', partyId: 'cust', lines: [
      { memoLineId: l1.id, action: 'RETURN' }, { memoLineId: l2.id, action: 'SOLD' }, { memoLineId: l3.id, action: 'RETURN', qty: 1, grossWt: '10', netWt: '10' },
    ] });
    expect(r).toMatchObject({ receiptNo: expect.stringMatching(/^AR\//), returned: 2, sold: 1 });
    expect(T.stockPiece.map((p) => p.status)).toEqual(['IN_STOCK', 'SOLD']);
    expect(T.approvalMemo[0].status).toBe('PARTIAL');
    await expect(ap.createReceipt(user, { branchId: 'b1', partyType: 'CUSTOMER', partyId: 'cust', lines: [{ memoLineId: l3.id, action: 'RETURN', qty: 1, grossWt: '11' }] }))
      .rejects.toMatchObject({ message: expect.stringContaining('only 10.000 g gross') });
    await ap.createReceipt(user, { branchId: 'b1', partyType: 'CUSTOMER', partyId: 'cust', lines: [{ memoLineId: l3.id, action: 'SOLD' }] });
    expect(T.approvalMemo[0].status).toBe('CLOSED');
    await expect(ap.createReceipt(user, { branchId: 'b1', partyType: 'CUSTOMER', partyId: 'cust', lines: [{ memoLineId: l1.id, action: 'RETURN' }] }))
      .rejects.toMatchObject({ message: expect.stringContaining('closed') });
  });
  it('checks stock and the party', async () => {
    await expect(ap.createMemo(user, { branchId: 'b1', partyType: 'CUSTOMER', partyId: 'cust', lines: [{ productId: 'chain', qty: 9, grossWt: '1', netWt: '1', rate: '1' }] }))
      .rejects.toMatchObject({ message: expect.stringContaining('only 50.000 g gross / 5 pcs') });
    await expect(ap.createMemo(user, { branchId: 'b1', partyType: 'CUSTOMER', partyId: 'nobody', lines: [{ pieceId: 'p1' }] })).rejects.toMatchObject({ message: 'Customer not found' });
    const m = await memo();
    await expect(ap.createReceipt(user, { branchId: 'b1', partyType: 'SUPPLIER', partyId: 'sup', lines: [{ memoLineId: m.lines[0].id, action: 'RETURN' }] }))
      .rejects.toMatchObject({ message: expect.stringContaining('different party') });
    await ap.cancelMemo(user, m.id, 'Customer did not come');
    expect(T.stockPiece[0].status).toBe('IN_STOCK');
  });
});

describe('online sale & B2B transfer', () => {
  it('values each piece at net × metal rate plus making, stone and margin', async () => {
    const t = await st.createTransfer(user, { channel: 'ONLINE', fromBranchId: 'b1', toBranchId: 'b2', metalRate: '7000', pieceIds: ['p1'], values: { p1: { hsn: '7113', making: '3500', margin: '1000' } } });
    expect(t).toMatchObject({ transferNo: expect.stringMatching(/^OS\//), channel: 'ONLINE', metalRate: 7000, invoiceTotal: 71000 });
    expect(t.lines[0]).toMatchObject({ metalValue: 66500, making: 3500, margin: 1000, total: 71000, hsn: '7113' });
    await expect(st.createTransfer(user, { channel: 'ONLINE', fromBranchId: 'b1', toBranchId: 'b2', pieceIds: ['p2'] })).rejects.toMatchObject({ message: expect.stringContaining('metal rate') });
  });
});

describe('inter-company transactions', () => {
  it('draft, dispatch with an invoice number, receive into the buyer branch', async () => {
    await expect(ic.createTransfer(user, { sourceBranchId: 'b1', destBranchId: 'b2', lines: [{ pieceId: 'p1', ratePerG: '7000' }] })).rejects.toMatchObject({ message: expect.stringContaining('same company') });
    await expect(ic.createTransfer(user, { sourceBranchId: 'b1', destBranchId: 'b3', ewayBillNo: '123', lines: [{ pieceId: 'p1', ratePerG: '7000' }] })).rejects.toMatchObject({ message: expect.stringContaining('12 digits') });
    const d = await ic.createTransfer(user, { sourceBranchId: 'b1', destBranchId: 'b3', lines: [{ pieceId: 'p1', ratePerG: '7000', making: '500' }] });
    expect(d).toMatchObject({ status: 'DRAFT', invoiceNo: null, taxable: 67000, gst: 2010, total: 69010, sourceCompany: 'Momentous', destCompany: 'Moricap' });
    expect(T.stockPiece[0].status).toBe('IN_STOCK');
    const s = await ic.dispatchTransfer(user, d.id);
    expect(s).toMatchObject({ status: 'DISPATCHED', invoiceNo: expect.stringMatching(/^ICI\/.+\/0001$/) });
    expect(T.stockPiece[0].status).toBe('IN_TRANSIT');
    const r = await ic.receiveTransfer(user, d.id);
    expect(r.status).toBe('RECEIVED');
    expect(T.stockPiece[0]).toMatchObject({ status: 'IN_STOCK', branchId: 'b3' });
  });
});
