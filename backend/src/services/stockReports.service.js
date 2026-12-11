import prisma from '../utils/prisma.js';
import { todayIST } from './inventory/stock.service.js';
import { purityFraction } from './inventory/ownRepair.service.js';

/**
 * Reports module → Stock reports.
 * Barcoded stock is StockPiece. A piece counts from the day it was created until the day it left: the sale date for SOLD pieces,
 * the stock-activity date for RETURNED (to supplier) or REVERSED pieces. Pieces on hallmark, repair, approval or in transit are
 * still company stock. Pieces are reported at their current branch (branch transfers are not replayed), and a piece sold and later
 * returned by the customer counts as in stock throughout.
 * Non-barcode stock is the LooseStockMovement ledger (exact by date).
 */

const bad = (message) => { throw { statusCode: 400, message }; };
const mg = (d) => Math.round(Number(d || 0) * 1000);
const g = (m) => Math.round(m) / 1000;
const iso = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const istDay = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
const text = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const OUT_STATUSES = ['SOLD', 'RETURNED', 'REVERSED'];
const SHOWROOM = ['IN_STOCK', 'RESERVED'];
const CUSTODY = ['ON_HALLMARK', 'ON_REPAIR', 'ON_APPROVAL'];

async function masters(ids) {
  const u = [...new Set(ids.filter(Boolean))];
  const rows = u.length ? await prisma.productMaster.findMany({ where: { id: { in: u } }, select: { id: true, name: true } }) : [];
  return new Map(rows.map((r) => [r.id, r.name]));
}
const pureOf = (netMg, purity) => { const f = purityFraction(purity); return f === null ? netMg : Math.round(netMg * f); };

/** Barcoded pieces with their model, names and the day they left stock (null = still company stock). Filters: branchId, categoryId, purityId, productId, search */
async function loadPieces(q = {}) {
  const s = text(q.search, 60)?.toUpperCase();
  const where = {
    ...(q.branchId && { branchId: q.branchId }),
    ...((q.categoryId || q.purityId || q.productId) && { model: { ...(q.categoryId && { categoryId: q.categoryId }), ...(q.purityId && { purityId: q.purityId }), ...(q.productId && { productIds: { has: q.productId } }) } }),
    ...(s && { OR: [{ barcode: { contains: s } }, { model: { name: { contains: s, mode: 'insensitive' } } }, { model: { designCode: { contains: s } } }] }),
  };
  const pieces = await prisma.stockPiece.findMany({ where, take: 50000, select: {
    id: true, barcode: true, branchId: true, status: true, grossWeight: true, netWeight: true, stoneWeight: true, tagWeight: true, cost: true, huid: true, createdAt: true, createdById: true, receiptId: true, sourceBillLineId: true,
    model: { select: { name: true, designCode: true, categoryId: true, purityId: true, productIds: true, stones: true } } } });
  const outIds = pieces.filter((p) => OUT_STATUSES.includes(p.status)).map((p) => p.id);
  const [sold, acts] = outIds.length ? await Promise.all([
    prisma.saleLine.findMany({ where: { pieceId: { in: outIds }, sale: { status: 'INVOICED' } }, select: { pieceId: true, sale: { select: { date: true, invoiceNo: true, customerName: true } } } }),
    prisma.stockActivity.findMany({ where: { pieceId: { in: outIds }, toStatus: { in: ['RETURNED', 'REVERSED'] } }, select: { pieceId: true, createdAt: true, action: true } }),
  ]) : [[], []];
  const soldBy = new Map(), actBy = new Map();
  for (const l of sold) { const d = iso(l.sale.date); if (!soldBy.has(l.pieceId) || soldBy.get(l.pieceId).date < d) soldBy.set(l.pieceId, { date: d, ref: l.sale.invoiceNo, party: l.sale.customerName }); }
  for (const a of acts) { const d = istDay(a.createdAt); if (!actBy.has(a.pieceId) || actBy.get(a.pieceId).date < d) actBy.set(a.pieceId, { date: d, ref: a.action }); }
  const productIds = [...new Set(pieces.flatMap((p) => p.model?.productIds || []))];
  const [mn, products, branches, receipts] = await Promise.all([
    masters(pieces.flatMap((p) => [p.model?.categoryId, p.model?.purityId])),
    productIds.length ? prisma.product.findMany({ where: { id: { in: productIds } }, select: { id: true, name: true } }) : [],
    prisma.branch.findMany({ select: { id: true, name: true } }),
    prisma.stockReceipt.findMany({ where: { id: { in: [...new Set(pieces.map((p) => p.receiptId).filter(Boolean))] } }, select: { id: true, receiptNo: true, type: true } }),
  ]);
  const pn = new Map(products.map((p) => [p.id, p.name])), bn = new Map(branches.map((b) => [b.id, b.name])), rn = new Map(receipts.map((r) => [r.id, r]));
  return pieces.map((p) => {
    const m = p.model || {};
    const left = p.status === 'SOLD' ? soldBy.get(p.id) || { date: istDay(p.createdAt), ref: 'SOLD' } : OUT_STATUSES.includes(p.status) ? actBy.get(p.id) || { date: istDay(p.createdAt), ref: p.status } : null;
    const rc = rn.get(p.receiptId);
    const purity = mn.get(m.purityId) || null;
    const net = mg(p.netWeight ?? p.grossWeight);
    return {
      id: p.id, barcode: p.barcode, kind: 'BARCODE', status: p.status, branchId: p.branchId, branch: bn.get(p.branchId) || '—', huid: p.huid,
      product: pn.get((m.productIds || [])[0]) || m.name || '—', productId: (m.productIds || [])[0] || null, model: m.name || '—', designCode: m.designCode || null,
      categoryId: m.categoryId || null, category: mn.get(m.categoryId) || '—', purityId: m.purityId || null, purity: purity || '—', stones: Array.isArray(m.stones) ? m.stones : [],
      qty: 1, gross: mg(p.grossWeight), net, stone: mg(p.stoneWeight ?? (p.grossWeight !== null && p.netWeight !== null ? p.grossWeight - p.netWeight : 0)), tag: mg(p.tagWeight), pure: pureOf(net, purity),
      cost: Math.round(Number(p.cost || 0) * 100), inDate: istDay(p.createdAt), createdById: p.createdById,
      inType: p.sourceBillLineId || rc?.type === 'PURCHASE' ? 'PURCHASE' : 'RECEIPT', inRef: rc?.receiptNo || 'SKU generation',
      outDate: left?.date || null, outType: left ? (p.status === 'SOLD' ? 'SALE' : 'OTHER_OUT') : null, outRef: left?.ref || null, outParty: left?.party || null,
    };
  });
}
/** Non-barcode movements as dated rows. Filters as loadPieces (search matches the product name). */
async function loadLoose(q = {}) {
  const s = text(q.search, 60);
  const products = await prisma.product.findMany({ where: { nonBarcode: true, ...(q.categoryId && { categoryId: q.categoryId }), ...(q.purityId && { purityId: q.purityId }), ...(q.productId && { id: q.productId }),
    ...(s && { name: { contains: s, mode: 'insensitive' } }) }, select: { id: true, name: true, categoryId: true, purityId: true } });
  if (!products.length) return [];
  const mv = await prisma.looseStockMovement.findMany({ where: { productId: { in: products.map((p) => p.id) }, ...(q.branchId && { branchId: q.branchId }) }, orderBy: { createdAt: 'asc' }, take: 100000 });
  const [mn, branches] = await Promise.all([masters(products.flatMap((p) => [p.categoryId, p.purityId])), prisma.branch.findMany({ select: { id: true, name: true } })]);
  const pm = new Map(products.map((p) => [p.id, p])), bn = new Map(branches.map((b) => [b.id, b.name]));
  return mv.map((m) => {
    const p = pm.get(m.productId), purity = mn.get(p.purityId) || null, net = mg(m.netWt);
    return { id: m.id, kind: 'NON_BARCODE', productId: p.id, product: p.name, categoryId: p.categoryId, category: mn.get(p.categoryId) || '—', purityId: p.purityId, purity: purity || '—',
      branchId: m.branchId, branch: bn.get(m.branchId) || '—', date: istDay(m.createdAt), sourceType: m.sourceType, sourceId: m.sourceId,
      qty: m.qty, gross: mg(m.grossWt), net, stone: mg(m.stoneWt), tag: 0, pure: pureOf(net, purity), cost: 0 };
  });
}

const zero = () => ({ qty: 0, gross: 0, net: 0, stone: 0, pure: 0, cost: 0 });
const add = (a, r, sign = 1) => { a.qty += sign * r.qty; a.gross += sign * r.gross; a.net += sign * r.net; a.stone += sign * r.stone; a.pure += sign * r.pure; a.cost += sign * (r.cost || 0); };
const outBucket = (b) => ({ qty: b.qty, gross: g(b.gross), net: g(b.net), stone: g(b.stone), pure: g(b.pure), cost: b.cost / 100 });
const COLS = ['opening', 'barcodedIn', 'looseIn', 'sales', 'otherOut', 'closing'];
const keyOf = (r, by) => (by === 'category' ? [r.categoryId || '-', r.category] : by === 'purity' ? [r.purityId || '-', r.purity] : by === 'branch' ? [r.branchId, r.branch] : [`${r.kind}:${r.productId || r.product}:${r.purityId || ''}`, r.product]);
function range(q) {
  const to = isDay(q.to) ? q.to : todayIST(), from = isDay(q.from) ? q.from : to;
  if (to < from) bad('The To date is before the From date');
  return { from, to };
}

/** Opening / inward / outward / closing for the period, grouped by product (default), category, purity or branch */
export async function summary(q = {}) {
  const { from, to } = range(q);
  const by = ['category', 'purity', 'branch'].includes(q.groupBy) ? q.groupBy : 'product';
  const [pieces, loose] = await Promise.all([q.stockType === 'NON_BARCODE' ? [] : loadPieces(q), q.stockType === 'BARCODE' ? [] : loadLoose(q)]);
  const rows = new Map();
  const row = (r) => {
    const [k, label] = keyOf(r, by);
    if (!rows.has(k)) rows.set(k, { key: k, label, category: r.category, purity: r.purity, kind: by === 'product' ? r.kind : null, ...Object.fromEntries(COLS.map((c) => [c, zero()])) });
    return rows.get(k);
  };
  for (const p of pieces) {
    if (p.inDate > to) continue;
    if (p.outDate && p.outDate < from) continue;
    const x = row(p);
    if (p.inDate < from) add(x.opening, p); else add(x.barcodedIn, p);
    if (p.outDate && p.outDate <= to) add(p.outType === 'SALE' ? x.sales : x.otherOut, p); else add(x.closing, p);
  }
  for (const m of loose) {
    if (m.date > to) continue;
    const x = row(m);
    if (m.date < from) { add(x.opening, m); add(x.closing, m); continue; }
    if (m.qty >= 0 && m.gross >= 0) add(x.looseIn, m); else add(x.otherOut, m, -1);
    add(x.closing, m);
  }
  const list = [...rows.values()].filter((r) => COLS.some((c) => r[c].qty || r[c].gross)).sort((a, b) => String(a.label).localeCompare(String(b.label)));
  const totals = Object.fromEntries(COLS.map((c) => { const t = zero(); list.forEach((r) => add(t, r[c])); return [c, t]; }));
  const days = Math.round((new Date(`${to}T00:00:00Z`) - new Date(`${from}T00:00:00Z`)) / 86400000) + 1;
  const shape = (r) => ({ ...r, ...Object.fromEntries(COLS.map((c) => [c, outBucket(r[c])])),
    average: { qty: Math.round(((r.opening.qty + r.closing.qty) / 2) * 100) / 100, net: g((r.opening.net + r.closing.net) / 2), gross: g((r.opening.gross + r.closing.gross) / 2) } });
  return { from, to, days, groupBy: by, rows: list.map(shape), totals: shape({ ...totals, key: 'total', label: 'Total' }) };
}

/** Daily closing: the summary for one day plus where company stock is now (showroom, custody, transit) and customer items held */
export async function dailyClosing(q = {}) {
  const asOf = isDay(q.asOf) ? q.asOf : todayIST();
  const s = await summary({ ...q, from: asOf, to: asOf, groupBy: 'branch' });
  const pieces = await loadPieces(q);
  const now = (list) => { const t = zero(); list.forEach((p) => add(t, p)); return outBucket(t); };
  const [repairs] = await Promise.all([prisma.repairJob.aggregate({ where: { status: { in: ['RECEIVED', 'IN_PROGRESS', 'READY'] }, ...(q.branchId && { branchId: q.branchId }) }, _sum: { qty: true, grossWt: true, netWt: true } })]);
  return { asOf, summary: s, current: {
    showroom: now(pieces.filter((p) => SHOWROOM.includes(p.status))), custody: now(pieces.filter((p) => CUSTODY.includes(p.status))),
    transit: now(pieces.filter((p) => p.status === 'IN_TRANSIT')), owned: now(pieces.filter((p) => !OUT_STATUSES.includes(p.status))),
    customerItems: { qty: repairs._sum.qty || 0, gross: g(mg(repairs._sum.grossWt)), net: g(mg(repairs._sum.netWt)) },
  } };
}

/** Stock ledger: every movement of one product (or category) with a running balance. Query: { productId | categoryId, from, to, branchId?, search? } */
export async function ledger(q = {}) {
  if (!q.productId && !q.categoryId) bad('Select a product');
  const { from, to } = range(q);
  const [pieces, loose] = await Promise.all([loadPieces(q), loadLoose(q)]);
  const events = [];
  for (const p of pieces) {
    events.push({ date: p.inDate, ref: p.inRef, type: p.inType === 'PURCHASE' ? 'Barcoded purchase' : 'Receipt', party: null, barcode: p.barcode, inQty: 1, inWt: p.net, outQty: 0, outWt: 0 });
    if (p.outDate) events.push({ date: p.outDate, ref: p.outRef, type: p.outType === 'SALE' ? 'Sale' : 'Return / reversal', party: p.outParty, barcode: p.barcode, inQty: 0, inWt: 0, outQty: 1, outWt: p.net });
  }
  for (const m of loose) {
    const inward = m.qty >= 0 && m.gross >= 0;
    events.push({ date: m.date, ref: m.sourceType.replace(/_/g, ' '), type: inward ? 'Non-barcode in' : 'Non-barcode out', party: null, barcode: null,
      inQty: inward ? m.qty : 0, inWt: inward ? m.net : 0, outQty: inward ? 0 : -m.qty, outWt: inward ? 0 : -m.net });
  }
  events.sort((a, b) => a.date.localeCompare(b.date) || b.inQty - a.inQty);
  let qty = 0, wt = 0;
  const opening = { qty: 0, wt: 0 }, rows = [];
  for (const e of events) {
    if (e.date > to) break;
    qty += e.inQty - e.outQty; wt += e.inWt - e.outWt;
    if (e.date < from) { opening.qty = qty; opening.wt = wt; continue; }
    rows.push({ ...e, inWt: g(e.inWt), outWt: g(e.outWt), balanceQty: qty, balanceWt: g(wt) });
  }
  const s = text(q.filter, 60)?.toLowerCase();
  const shown = s ? rows.filter((r) => [r.ref, r.type, r.party, r.barcode].some((x) => x && String(x).toLowerCase().includes(s))) : rows;
  return { from, to, opening: { qty: opening.qty, wt: g(opening.wt) }, closing: { qty, wt: g(wt) },
    inward: { qty: rows.reduce((t, r) => t + r.inQty, 0), wt: g(rows.reduce((t, r) => t + mg(r.inWt), 0)) }, outward: { qty: rows.reduce((t, r) => t + r.outQty, 0), wt: g(rows.reduce((t, r) => t + mg(r.outWt), 0)) }, rows: shown };
}

/** Bulk (non-barcode) stock ledger with running weight per product and branch. Query: { from, to, productId?, categoryId?, branchId?, type? (IN|OUT), search? } */
export async function bulkLedger(q = {}) {
  const { from, to } = range(q);
  const loose = await loadLoose(q);
  const run = new Map();
  const rows = [];
  for (const m of loose) {
    const k = `${m.productId}:${m.branchId}`;
    const bal = (run.get(k) || 0) + m.net;
    run.set(k, bal);
    if (m.date < from || m.date > to) continue;
    const inward = m.qty >= 0 && m.gross >= 0;
    if (q.type === 'IN' && !inward) continue;
    if (q.type === 'OUT' && inward) continue;
    rows.push({ id: m.id, date: m.date, ref: m.sourceType.replace(/_/g, ' '), product: m.product, category: m.category, purity: m.purity, branch: m.branch, type: inward ? 'IN' : 'OUT',
      inQty: inward ? m.qty : 0, inWt: inward ? g(m.net) : 0, outQty: inward ? 0 : -m.qty, outWt: inward ? 0 : g(-m.net), gross: g(m.gross), balanceWt: g(bal) });
  }
  rows.reverse();
  const sum = (k) => rows.reduce((t, r) => t + (k.endsWith('Wt') ? mg(r[k]) : r[k]), 0);
  return { from, to, rows, totals: { inQty: sum('inQty'), inWt: g(sum('inWt')), outQty: sum('outQty'), outWt: g(sum('outWt')), net: g(sum('inWt') - sum('outWt')), records: rows.length } };
}

/** Stock now, grouped by product: barcoded pieces in the showroom plus the non-barcode balance. Query: { branchId?, categoryId?, search? } */
export async function current(q = {}) {
  const [pieces, loose] = await Promise.all([loadPieces(q), loadLoose(q)]);
  const rows = new Map();
  const put = (r, sign = 1) => {
    const k = `${r.kind}:${r.productId || r.product}`;
    if (!rows.has(k)) rows.set(k, { key: k, product: r.product, category: r.category, purity: r.purity, kind: r.kind, barcodes: [], ...zero() });
    const x = rows.get(k); add(x, r, sign); if (r.barcode && x.barcodes.length < 5) x.barcodes.push(r.barcode);
  };
  pieces.filter((p) => SHOWROOM.includes(p.status)).forEach((p) => put(p));
  loose.forEach((m) => put(m));
  const list = [...rows.values()].filter((r) => r.qty || r.gross).map((r) => ({ ...r, gross: g(r.gross), net: g(r.net), stone: g(r.stone), pure: g(r.pure), cost: r.cost / 100, status: r.qty <= 0 ? 'OUT' : r.qty < 3 ? 'LOW' : 'OK' }))
    .sort((a, b) => a.product.localeCompare(b.product));
  return { rows: list, totals: { products: list.length, qty: list.reduce((t, r) => t + r.qty, 0), low: list.filter((r) => r.status !== 'OK').length } };
}

/** Stock counting / balance: company stock now with gross, stone, tag, total, net and pure weight. Query: { branchId?, categoryId?, purityId?, productId?, stockType? (BARCODE | NON_BARCODE) } */
export async function counting(q = {}) {
  const [pieces, loose] = await Promise.all([q.stockType === 'NON_BARCODE' ? [] : loadPieces(q), q.stockType === 'BARCODE' ? [] : loadLoose(q)]);
  const rows = new Map();
  const put = (r) => {
    const k = `${r.kind}:${r.branchId}:${r.categoryId}:${r.productId || r.product}:${r.purityId}`;
    if (!rows.has(k)) rows.set(k, { key: k, stockType: r.kind, branch: r.branch, category: r.category, product: r.product, purity: r.purity, tag: 0, ...zero() });
    const x = rows.get(k); add(x, r); x.tag += r.tag;
  };
  pieces.filter((p) => !OUT_STATUSES.includes(p.status)).forEach(put);
  loose.forEach(put);
  const list = [...rows.values()].filter((r) => r.qty || r.gross).map((r) => ({ ...r, gross: g(r.gross), stone: g(r.stone), tag: g(r.tag), total: g(r.gross + r.tag), net: g(r.net), pure: g(r.pure), cost: r.cost / 100 }))
    .sort((a, b) => a.stockType.localeCompare(b.stockType) || a.branch.localeCompare(b.branch) || a.category.localeCompare(b.category) || a.product.localeCompare(b.product));
  const sum = (k) => list.reduce((t, r) => t + (k === 'qty' ? r[k] : mg(r[k])), 0);
  return { rows: list, totals: { qty: sum('qty'), gross: g(sum('gross')), stone: g(sum('stone')), tag: g(sum('tag')), total: g(sum('total')), net: g(sum('net')), pure: g(sum('pure')) } };
}

/** Carat-wise: pieces (in stock, or sold in a date range) exploded by their model's stones. Query: { mode STOCK|SALES, from?, to?, branchId?, categoryId?, purityId?, productId?, search? } */
export async function caratWise(q = {}) {
  const sales = q.mode === 'SALES';
  const { from, to } = sales ? range({ from: q.from || '2000-01-01', to: q.to }) : { from: null, to: null };
  let pieces = await loadPieces(q);
  pieces = sales ? pieces.filter((p) => p.outType === 'SALE' && p.outDate >= from && p.outDate <= to) : pieces.filter((p) => SHOWROOM.includes(p.status) && (!isDay(q.from) || p.inDate >= q.from) && (!isDay(q.to) || p.inDate <= q.to));
  const rows = new Map();
  let stonePcs = 0, carat = 0;
  for (const p of pieces) {
    const stones = p.stones.length ? p.stones : [{ stone: '—', shape: null, pieces: 0, weight: 0 }];
    stones.forEach((st, i) => {
      const k = `${p.category}|${p.purity}|${p.product}|${st.stone}|${st.shape || ''}`;
      if (!rows.has(k)) rows.set(k, { key: k, category: p.category, purity: p.purity, product: p.product, stone: st.stone, shape: st.shape || '—', qty: 0, stonePcs: 0, carat: 0, gross: 0, net: 0, barcodes: [] });
      const x = rows.get(k);
      x.stonePcs += Number(st.pieces || 0); x.carat += Number(st.weight || 0);
      stonePcs += Number(st.pieces || 0); carat += Number(st.weight || 0);
      if (i === 0) { x.qty += 1; x.gross += p.gross; x.net += p.net; if (x.barcodes.length < 200) x.barcodes.push(p.barcode); }
    });
  }
  const list = [...rows.values()].map((r) => ({ ...r, carat: Math.round(r.carat * 1000) / 1000, gross: g(r.gross), net: g(r.net) }))
    .sort((a, b) => a.category.localeCompare(b.category) || a.purity.localeCompare(b.purity) || a.product.localeCompare(b.product) || String(a.stone).localeCompare(String(b.stone)));
  return { rows: list, totals: { items: pieces.length, stonePcs, carat: Math.round(carat * 1000) / 1000, gross: g(pieces.reduce((t, p) => t + p.gross, 0)), net: g(pieces.reduce((t, p) => t + p.net, 0)) } };
}

/** Touch-wise balance now, by stock type and purity (with the products under each). Query: { branchId?, categoryId?, purityId?, productId?, stockType? } */
export async function touchWise(q = {}) {
  const c = await counting(q);
  const groups = new Map();
  for (const r of c.rows) {
    const k = `${r.stockType}|${r.purity}`;
    if (!groups.has(k)) groups.set(k, { key: k, stockType: r.stockType, purity: r.purity, touch: Math.round((purityFraction(r.purity) ?? 1) * 10000) / 100, qty: 0, gross: 0, stone: 0, net: 0, tag: 0, total: 0, pure: 0, items: [] });
    const x = groups.get(k);
    for (const f of ['qty', 'gross', 'stone', 'net', 'tag', 'total', 'pure']) x[f] = f === 'qty' ? x[f] + r[f] : g(mg(x[f]) + mg(r[f]));
    x.items.push(r);
  }
  return { rows: [...groups.values()].sort((a, b) => a.stockType.localeCompare(b.stockType) || b.touch - a.touch), totals: c.totals };
}

/** Date-wise barcoding: pieces tagged in the range. Query: { from, to, branchId?, categoryId?, purityId?, productId?, status?, userId?, search? } */
export async function barcoding(q = {}) {
  const { from, to } = range(q);
  let pieces = (await loadPieces(q)).filter((p) => p.inDate >= from && p.inDate <= to && (!q.status || p.status === q.status) && (!q.userId || p.createdById === q.userId));
  const users = await prisma.user.findMany({ where: { id: { in: [...new Set(pieces.map((p) => p.createdById).filter(Boolean))] } }, select: { id: true, name: true } });
  const un = new Map(users.map((u) => [u.id, u.name]));
  pieces = pieces.sort((a, b) => b.inDate.localeCompare(a.inDate) || a.barcode.localeCompare(b.barcode));
  const rows = pieces.map((p) => ({ id: p.id, barcode: p.barcode, huid: p.huid, date: p.inDate, branch: p.branch, category: p.category, product: p.product, purity: p.purity, status: p.status, qty: 1,
    gross: g(p.gross), stone: g(p.stone), net: g(p.net), tag: g(p.tag), total: g(p.gross + p.tag), pure: g(p.pure), user: un.get(p.createdById) || '—' }));
  const sum = (k) => g(rows.reduce((t, r) => t + mg(r[k]), 0));
  return { from, to, rows, totals: { qty: rows.length, gross: sum('gross'), stone: sum('stone'), net: sum('net'), tag: sum('tag'), total: sum('total'), pure: sum('pure') } };
}

/**
 * Old gold register from the metal pools (Inventory → old gold purchase, sale, job work and melting).
 * Columns per pool (old gold, fine gold): opening, each movement type in the period, closing. Weights gross / net / pure.
 */
const MOVE_LABEL = { OG_PURCHASE: 'Purchase', MELT_RECEIPT: 'Melting receipt', OG_SALE: 'Metal sale', JOB_ISSUE: 'Job work issue', MELT_ISSUE: 'Melting issue' };
export async function oldGold(q = {}) {
  const { from, to } = range(q);
  const end = new Date(new Date(`${to}T00:00:00+05:30`).getTime() + 86400000);
  const start = new Date(`${from}T00:00:00+05:30`);
  const mv = await prisma.metalMovement.findMany({ where: { createdAt: { lt: end }, ...(q.branchId && { branchId: q.branchId }) }, take: 100000 });
  const pools = new Map();
  const b0 = () => ({ gross: 0, net: 0, pure: 0 });
  const addW = (x, m, sign = 1) => { x.gross += sign * mg(m.grossWt); x.net += sign * mg(m.netWt); x.pure += sign * mg(m.pureWt); };
  for (const m of mv) {
    if (!pools.has(m.metal)) pools.set(m.metal, { metal: m.metal, opening: b0(), moves: {}, closing: b0() });
    const p = pools.get(m.metal);
    addW(p.closing, m);
    if (m.createdAt < start) { addW(p.opening, m); continue; }
    const type = m.sourceType.replace(/_CANCEL$/, '');
    if (!p.moves[type]) p.moves[type] = b0();
    addW(p.moves[type], m); // cancellations net off against their type
  }
  const W = (x) => ({ gross: g(x.gross), net: g(x.net), pure: g(x.pure) });
  const types = [...new Set([...pools.values()].flatMap((p) => Object.keys(p.moves)))];
  return { from, to, types: types.map((t) => ({ type: t, label: MOVE_LABEL[t] || t.replace(/_/g, ' ').toLowerCase() })),
    rows: [...pools.values()].map((p) => ({ metal: p.metal, label: p.metal === 'OLD_GOLD' ? 'Old gold' : p.metal === 'FINE_GOLD' ? 'Fine gold' : p.metal, opening: W(p.opening), closing: W(p.closing),
      moves: Object.fromEntries(types.map((t) => [t, W(p.moves[t] || b0())])) })) };
}
