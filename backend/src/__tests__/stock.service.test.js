import { describe, it, expect, vi, beforeEach } from 'vitest';
import { milliToString } from '../services/finance/money.js';

// Small in-memory database with just enough of Prisma's filtering for the stock service
let T, seq;
const nid = (p) => `${p}${++seq}`;
const relations = { stockPiece: { model: 'designModel' }, stockAuditScan: { audit: 'stockAudit' } };
function match(table, row, where = {}) {
  return Object.entries(where).every(([k, w]) => {
    if (k === 'AND') return w.every((x) => match(table, row, x));
    if (k === 'OR') return w.some((x) => match(table, row, x));
    const rel = relations[table]?.[k];
    if (rel) { const target = T[rel].find((r) => r.id === row[`${k}Id`]); return !!target && match(rel, target, w); }
    const v = row[k];
    if (w === null || typeof w !== 'object' || w instanceof Date) return w === null ? v === null || v === undefined : +v === +w || v === w;
    if ('in' in w && !w.in.includes(v)) return false;
    if ('notIn' in w && w.notIn.includes(v)) return false;
    if ('has' in w && !(v || []).includes(w.has)) return false;
    if ('equals' in w && String(v).toLowerCase() !== String(w.equals).toLowerCase()) return false;
    if ('contains' in w && !String(v || '').toLowerCase().includes(String(w.contains).toLowerCase())) return false;
    if ('gte' in w && !(v >= w.gte)) return false;
    if ('lte' in w && !(v <= w.lte)) return false;
    if ('lt' in w && !(v < w.lt)) return false;
    return true;
  });
}
const withModel = (p) => ({ ...p, model: T.designModel.find((m) => m.id === p.modelId) });
function table(name, extra = {}) {
  const rows = () => T[name];
  const out = (r) => (name === 'stockPiece' ? withModel(r) : r);
  const includeLines = (r, include) => {
    if (!r || !include) return r;
    const o = { ...r };
    if (include.lines) o.lines = T[`${name}Line`].filter((l) => l[`${name.replace('stock', 's').replace(/^s/, name[0])}Id`] !== undefined);
    return o;
  };
  return {
    findMany: async ({ where, take } = {}) => rows().filter((r) => match(name, r, where)).slice(0, take || 1e9).map(out),
    findFirst: async ({ where } = {}) => { const r = rows().filter((x) => match(name, x, where)).at(-1); return r ? out(r) : null; },
    findUnique: async ({ where, include }) => {
      const [k, v] = Object.entries(where)[0];
      const r = typeof v === 'object' ? rows().find((x) => Object.entries(v).every(([a, b]) => x[a] === b)) : rows().find((x) => x[k] === v);
      return r ? includeLines(out(r), include) : null;
    },
    count: async ({ where } = {}) => rows().filter((r) => match(name, r, where)).length,
    create: async ({ data }) => {
      const { lines, ...rest } = data;
      const r = { id: nid(name), createdAt: new Date(Date.now() + seq), status: extra.status, ...rest };
      if (rest.barcode && name === 'stockPiece' && rows().some((x) => x.barcode === rest.barcode)) throw Object.assign(new Error('dup'), { code: 'P2002', meta: { target: ['barcode'] } });
      rows().push(r);
      if (lines?.create) lines.create.forEach((l) => T[extra.lineTable].push({ id: nid('l'), [extra.fk]: r.id, ...l }));
      return { ...r, lines: extra.lineTable ? T[extra.lineTable].filter((l) => l[extra.fk] === r.id) : undefined };
    },
    createMany: async ({ data }) => { data.forEach((d) => rows().push({ id: nid(name), ...d })); return { count: data.length }; },
    update: async ({ where, data }) => Object.assign(rows().find((r) => r.id === where.id), data),
    updateMany: async ({ where, data }) => { const list = rows().filter((r) => match(name, r, where)); list.forEach((r) => Object.assign(r, data)); return { count: list.length }; },
    deleteMany: async ({ where }) => { const before = rows().length; T[name] = rows().filter((r) => !match(name, r, where)); return { count: before - T[name].length }; },
    aggregate: async ({ where }) => {
      const list = rows().filter((r) => match(name, r, where));
      const s = (k) => list.reduce((a, r) => a + Number(r[k] || 0), 0);
      return { _sum: { qty: s('qty'), grossWt: s('grossWt').toFixed(3), netWt: s('netWt').toFixed(3), stoneWt: s('stoneWt').toFixed(3) } };
    },
    groupBy: async ({ where }) => {
      const m = new Map();
      rows().filter((r) => match(name, r, where)).forEach((r) => m.set(r.productId, [...(m.get(r.productId) || []), r]));
      return [...m].map(([productId, l]) => ({ productId, _sum: { qty: l.reduce((a, r) => a + r.qty, 0), grossWt: l.reduce((a, r) => a + Number(r.grossWt), 0).toFixed(3), stoneWt: '0', netWt: l.reduce((a, r) => a + Number(r.netWt), 0).toFixed(3) } }));
    },
  };
}
const db = {};
const build = () => {
  Object.assign(db, {
    branch: table('branch'), productMaster: table('productMaster'), product: table('product'), designModel: table('designModel'), user: table('user'),
    stockPiece: table('stockPiece', { status: 'IN_STOCK' }), looseStockMovement: table('looseStockMovement'),
    stockReceipt: table('stockReceipt', { status: 'DRAFT', lineTable: 'stockReceiptLine', fk: 'receiptId' }), stockReceiptLine: table('stockReceiptLine'),
    stockTransfer: table('stockTransfer', { status: 'IN_TRANSIT', lineTable: 'stockTransferLine', fk: 'transferId' }), stockTransferLine: table('stockTransferLine'),
    internalTransfer: table('internalTransfer', { lineTable: 'internalTransferLine', fk: 'transferId' }), internalTransferLine: table('internalTransferLine'),
    stockAudit: table('stockAudit', { status: 'OPEN' }), stockAuditScan: table('stockAuditScan'),
  });
  // Lines are looked up through their parent in get* calls
  for (const [parent, line, fk] of [['stockReceipt', 'stockReceiptLine', 'receiptId'], ['stockTransfer', 'stockTransferLine', 'transferId'], ['internalTransfer', 'internalTransferLine', 'transferId'], ['stockAudit', 'stockAuditScan', 'auditId']]) {
    const key = parent === 'stockAudit' ? 'scans' : 'lines';
    const attach = (r) => r && { ...r, [key]: T[line].filter((l) => l[fk] === r.id) };
    const fu = db[parent].findUnique, fm = db[parent].findMany;
    db[parent].findUnique = async (a) => attach(await fu(a));
    db[parent].findMany = async (a) => (await fm(a)).map(attach);
  }
  db.$transaction = async (fn) => fn(db);
  db.$queryRaw = async () => [{ locked: 1 }];
};
vi.mock('../utils/prisma.js', () => ({ default: db }));
const st = await import('../services/inventory/stock.service.js');

const user = { id: 'u1' };
beforeEach(() => {
  seq = 0;
  T = {
    branch: [{ id: 'b1', name: 'Kochi' }, { id: 'b2', name: 'Thrissur' }], user: [{ id: 'u1', name: 'Admin' }],
    productMaster: [{ id: 'sup', name: 'Malabar', type: 'SUPPLIER' }, { id: 'gold', name: 'GOLD', type: 'CATEGORY' }, { id: 'silver', name: 'SILVER', type: 'CATEGORY' }, { id: '22k', name: '22K', type: 'PURITY' }],
    designModel: [{ id: 'm1', name: 'Bangle', designCode: 'BNG', isActive: true, categoryId: 'gold', purityId: '22k', productIds: ['pBangle'] }, { id: 'm2', name: 'Silver Anklet', designCode: 'ANK', isActive: true, categoryId: 'silver', purityId: null, productIds: [] }],
    product: [{ id: 'loose1', name: 'Gold Scrap', code: 'GS', nonBarcode: true, categoryId: 'gold' }, { id: 'loose2', name: 'Gold Bar', code: 'GB', nonBarcode: true, categoryId: 'gold' },
      { id: 'loose3', name: 'Silver Scrap', code: 'SS', nonBarcode: true, categoryId: 'silver' }, { id: 'pBangle', name: 'Bangle', code: 'PB', nonBarcode: false, categoryId: 'gold' }],
    stockPiece: [{ id: 'old', modelId: 'm1', barcode: 'BNG-001', branchId: 'b1', status: 'IN_STOCK', grossWeight: 10, netWeight: 9.5, stoneWeight: 0.5, cost: 60000 }],
    looseStockMovement: [], stockReceipt: [], stockReceiptLine: [], stockTransfer: [], stockTransferLine: [], internalTransfer: [], internalTransferLine: [], stockAudit: [], stockAuditScan: [],
  };
  build();
});

describe('weights', () => {
  it('formats negative grams exactly', () => {
    expect(milliToString(-1500)).toBe('-1.500');
    expect(milliToString(1250)).toBe('1.250');
  });
});

describe('stock receipts', () => {
  const receipt = (o = {}) => ({ type: 'PURCHASE', supplierId: 'sup', branchId: 'b1', date: '2026-12-01', lines: [
    { modelId: 'm1', grossWt: '12.5', netWt: '12', cost: '70000' }, { modelId: 'm1', barcode: 'bng-x9', grossWt: '8', netWt: '8' },
    { productId: 'loose1', qty: 3, grossWt: '25.250', netWt: '25' },
  ], ...o });
  it('saves a draft, then finalising creates pieces and loose stock', async () => {
    const d = await st.createReceipt(user, receipt());
    expect(d).toMatchObject({ receiptNo: 'SR/2026-27/0001', status: 'DRAFT', items: 3, pieces: 5 });
    expect(T.stockPiece).toHaveLength(1);
    const f = await st.updateReceipt(user, d.id, { ...receipt(), finalize: true });
    expect(f.status).toBe('FINALIZED');
    const created = T.stockPiece.filter((p) => p.receiptId === d.id).map((p) => p.barcode);
    expect(created).toEqual(['BNG-002', 'BNG-X9']); // continues the model's numbering
    expect(T.stockPiece.find((p) => p.barcode === 'BNG-002')).toMatchObject({ branchId: 'b1', status: 'IN_STOCK', grossWeight: 12.5, stoneWeight: 0.5, cost: 70000 });
    expect(T.looseStockMovement).toEqual([expect.objectContaining({ productId: 'loose1', qty: 3, grossWt: '25.250', sourceType: 'RECEIPT' })]);
    await expect(st.updateReceipt(user, d.id, receipt())).rejects.toMatchObject({ message: 'Only draft receipts can be edited' });
  });
  it('checks barcodes, products and weights', async () => {
    const bad = (o, msg) => expect(st.createReceipt(user, receipt(o))).rejects.toMatchObject({ message: expect.stringContaining(msg) });
    await bad({ lines: [{ modelId: 'm1', barcode: 'BNG-001', grossWt: '1', netWt: '1' }] }, 'already in stock');
    await bad({ lines: [{ modelId: 'm1', barcode: 'A1', grossWt: '1', netWt: '1' }, { modelId: 'm1', barcode: 'a1', grossWt: '1', netWt: '1' }] }, 'entered twice');
    await bad({ lines: [{ productId: 'pBangle', qty: 1, grossWt: '1', netWt: '1' }] }, 'barcoded product');
    await bad({ lines: [{ modelId: 'm1', grossWt: '5', netWt: '6' }] }, 'net weight cannot be more');
    await bad({ supplierId: null }, 'supplier');
    await bad({ date: '2999-01-01' }, 'future');
  });
});

describe('branch stock transfers', () => {
  it('pieces are in transit, then move branch when received', async () => {
    const t = await st.createTransfer(user, { fromBranchId: 'b1', toBranchId: 'b2', pieceIds: ['old'] });
    expect(t).toMatchObject({ transferNo: expect.stringMatching(/^ST\//), status: 'IN_TRANSIT', items: 1, grossWt: 10, value: 60000, fromBranch: 'Kochi', toBranch: 'Thrissur' });
    expect(T.stockPiece[0].status).toBe('IN_TRANSIT');
    await expect(st.createTransfer(user, { fromBranchId: 'b1', toBranchId: 'b2', pieceIds: ['old'] })).rejects.toMatchObject({ message: expect.stringContaining('Not in stock') });
    const r = await st.receiveTransfer(user, t.id);
    expect(r.status).toBe('RECEIVED');
    expect(T.stockPiece[0]).toMatchObject({ status: 'IN_STOCK', branchId: 'b2' });
    await expect(st.receiveTransfer(user, t.id)).rejects.toMatchObject({ message: expect.stringContaining('already received') });
  });
  it('cancelling puts the pieces back at the sending branch', async () => {
    const t = await st.createTransfer(user, { fromBranchId: 'b1', toBranchId: 'b2', pieceIds: ['old'] });
    await expect(st.cancelTransfer(user, t.id, '')).rejects.toMatchObject({ message: 'Enter a reason' });
    await st.cancelTransfer(user, t.id, 'Wrong branch');
    expect(T.stockPiece[0]).toMatchObject({ status: 'IN_STOCK', branchId: 'b1' });
  });
  it('same branch is refused', async () => {
    await expect(st.createTransfer(user, { fromBranchId: 'b1', toBranchId: 'b1', pieceIds: ['old'] })).rejects.toMatchObject({ message: expect.stringContaining('different') });
  });
});

describe('internal stock transfers', () => {
  beforeEach(() => { T.looseStockMovement.push({ id: 'mv', productId: 'loose1', branchId: 'b1', qty: 3, grossWt: '25.250', stoneWt: '0.250', netWt: '25.000', sourceType: 'RECEIPT', sourceId: 'x' }); });
  it('moves weight between products of one category', async () => {
    const t = await st.createInternalTransfer(user, { branchId: 'b1', remarks: 'Melted scrap into bar', lines: [{ fromProductId: 'loose1', toProductId: 'loose2', qty: 0, grossWt: '20', netWt: '20' }] });
    expect(t).toMatchObject({ transferNo: expect.stringMatching(/^IST\//), category: 'GOLD', grossWt: 20 });
    const bal = await st.looseBalances({ branchId: 'b1', categoryId: 'gold' });
    expect(bal.find((b) => b.productId === 'loose1')).toMatchObject({ grossWt: 5.25, netWt: 5, qty: 3 });
    expect(bal.find((b) => b.productId === 'loose2')).toMatchObject({ grossWt: 20, netWt: 20 });
  });
  it('refuses more than is available, mixed categories and a missing reason', async () => {
    const bad = (o, msg) => expect(st.createInternalTransfer(user, { branchId: 'b1', remarks: 'Reason', ...o })).rejects.toMatchObject({ message: expect.stringContaining(msg) });
    await bad({ lines: [{ fromProductId: 'loose1', toProductId: 'loose2', grossWt: '30', netWt: '30' }] }, 'only 25.250 g gross');
    await bad({ lines: [{ fromProductId: 'loose1', toProductId: 'loose3', grossWt: '1', netWt: '1' }] }, 'same category');
    await bad({ remarks: '', lines: [{ fromProductId: 'loose1', toProductId: 'loose2', grossWt: '1', netWt: '1' }] }, 'reason');
  });
});

describe('stock verification', () => {
  beforeEach(() => {
    T.stockPiece.push(
      { id: 'p2', modelId: 'm1', barcode: 'BNG-002', branchId: 'b1', status: 'IN_STOCK', grossWeight: 5, netWeight: 5 },
      { id: 'p3', modelId: 'm1', barcode: 'BNG-003', branchId: 'b2', status: 'IN_STOCK', grossWeight: 5, netWeight: 5 },
      { id: 'p4', modelId: 'm1', barcode: 'BNG-004', branchId: 'b1', status: 'SOLD', grossWeight: 5, netWeight: 5 },
      { id: 'p5', modelId: 'm2', barcode: 'ANK-001', branchId: 'b1', status: 'IN_STOCK', grossWeight: 30, netWeight: 30 },
    );
  });
  it('classifies scans and closes with a summary', async () => {
    const a = await st.startAudit(user, { branchId: 'b1', categoryId: 'gold' });
    expect(a).toMatchObject({ auditNo: expect.stringMatching(/^SA\//), status: 'OPEN', expected: 2, pendingCount: 2 });
    await expect(st.startAudit(user, { branchId: 'b1' })).rejects.toMatchObject({ message: expect.stringContaining('already open') });
    const res = async (code) => (await st.scanAudit(user, a.id, { code })).result;
    expect(await res('bng-001')).toBe('VERIFIED');
    expect(await res('BNG-003')).toBe('OTHER_BRANCH');
    expect(await res('BNG-004')).toBe('NOT_IN_STOCK');
    expect(await res('ANK-001')).toBe('NOT_IN_FILTER');
    expect(await res('ZZZ')).toBe('UNKNOWN');
    expect((await st.scanAudit(user, a.id, { code: 'BNG-001' })).duplicate).toBe(true);
    const view = await st.getAudit(a.id);
    expect(view).toMatchObject({ pendingCount: 1, totals: { count: 1, grossWt: 10, netWt: 9.5 } });
    expect(view.pending.map((p) => p.barcode)).toEqual(['BNG-002']);
    expect(view.issues).toHaveLength(4);
    const closed = await st.closeAudit(user, a.id);
    expect(closed.summary).toEqual({ expected: 2, verified: 1, missing: 1, extra: 4 });
    await expect(st.scanAudit(user, a.id, { code: 'BNG-002' })).rejects.toMatchObject({ message: 'This audit is closed' });
  });
});
