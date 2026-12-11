import prisma from '../utils/prisma.js';
import { toMilli, milliToString } from './finance/money.js';
import { financialYear } from './finance/finance.service.js';
import { withNumber, todayIST, createReceipt } from './inventory/stock.service.js';
import { create as createCustomer } from './sales/customer.service.js';
import { createSupplier } from './inventory/supplier.service.js';
import { importLeads } from './import.service.js';

/**
 * Excel Import module: the Import Hub (leads, customers, suppliers, SKU / barcode onboarding) and Bulk Stock Import.
 * Hub uploads reuse each module's own validation, row by row, and are logged in ImportJob for the history tab.
 * SKU onboarding posts finalised OPENING stock receipts (one per branch, up to 500 pieces each).
 */

const bad = (message) => { throw { statusCode: 400, message }; };
const notFound = (message) => { throw { statusCode: 404, message }; };
const str = (v) => (v === null || v === undefined ? '' : String(v).trim());
const text = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const mg = (d) => Math.round(Number(d || 0) * 1000);
const g = (m) => Math.round(m) / 1000;
const iso = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const msg = (e) => e?.message || 'Could not import this row';
function mapRow(raw, mapping) {
  const out = {};
  for (const [field, col] of Object.entries(mapping || {})) if (col !== null && col !== undefined && col !== '') out[field] = raw[col];
  return out;
}
/** Excel dates arrive as Date, a day serial, dd/mm/yyyy or yyyy-mm-dd → yyyy-mm-dd */
function day(v) {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : iso(v);
  if (typeof v === 'number') return iso(new Date(Math.round((v - 25569) * 86400 * 1000)));
  const s = str(v), m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}
const phoneOf = (v) => str(v).replace(/\.0+$/, '').replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
async function branchMap() {
  const bs = await prisma.branch.findMany({ select: { id: true, name: true, code: true } });
  const m = new Map();
  for (const b of bs) { m.set(b.name.toLowerCase(), b.id); if (b.code) m.set(String(b.code).toLowerCase(), b.id); }
  return m;
}

export const KINDS = ['LEADS', 'CUSTOMERS', 'SUPPLIERS', 'SKU'];

async function importCustomers(user, rows) {
  const branches = await branchMap();
  const res = { imported: 0, skipped: 0, errors: [] };
  for (const [i, r] of rows.entries()) {
    const row = i + 2;
    try {
      const branchId = r.branch ? branches.get(str(r.branch).toLowerCase()) : null;
      if (r.branch && !branchId) bad(`Branch "${str(r.branch)}" not found`);
      await createCustomer(user, { title: str(r.title) || null, name: str(r.name), phone: phoneOf(r.phone), partyType: str(r.partyType).toUpperCase() || 'B2C', email: str(r.email) || null,
        gstin: str(r.gstin) || null, pan: str(r.pan) || null, address: str(r.address) || null, pincode: str(r.pincode).replace(/\.0+$/, '') || null, city: str(r.city) || null,
        district: str(r.district) || null, state: str(r.state) || null, area: str(r.area) || null, dateOfBirth: day(r.dateOfBirth), anniversary: day(r.anniversary), notes: str(r.notes) || null, branchId });
      res.imported++;
    } catch (e) {
      if (/already belongs/.test(msg(e))) res.skipped++;
      res.errors.push({ row, error: msg(e) });
    }
  }
  return res;
}

async function importSuppliers(user, rows) {
  const res = { imported: 0, skipped: 0, errors: [] };
  for (const [i, r] of rows.entries()) {
    try {
      await createSupplier(user, { name: str(r.name), contactPerson: str(r.contactPerson) || null, phone: phoneOf(r.phone) || null, email: str(r.email) || null, gstin: str(r.gstin) || null,
        pan: str(r.pan) || null, address: str(r.address) || null, city: str(r.city) || null, state: str(r.state) || null, pincode: str(r.pincode).replace(/\.0+$/, '') || null,
        creditDays: r.creditDays === '' || r.creditDays === undefined ? undefined : Number(r.creditDays), bankName: str(r.bankName) || null, bankAccountNo: str(r.bankAccountNo).replace(/\.0+$/, '') || null, bankIfsc: str(r.bankIfsc) || null });
      res.imported++;
    } catch (e) {
      if (/already exists/i.test(msg(e))) res.skipped++;
      res.errors.push({ row: i + 2, error: msg(e) });
    }
  }
  return res;
}

/** SKU / barcode onboarding: { barcode?, designCode, branch, grossWt, netWt?, stoneWt?, cost? } → opening stock receipts */
async function importSku(user, rows) {
  const res = { imported: 0, skipped: 0, errors: [] };
  const branches = await branchMap();
  const codes = [...new Set(rows.map((r) => str(r.designCode).toUpperCase()).filter(Boolean))];
  const models = codes.length ? await prisma.designModel.findMany({ where: { designCode: { in: codes } }, select: { id: true, designCode: true, isActive: true } }) : [];
  const mm = new Map(models.map((m) => [m.designCode.toUpperCase(), m]));
  const barcodes = [...new Set(rows.map((r) => str(r.barcode).toUpperCase()).filter(Boolean))];
  const taken = new Set(barcodes.length ? (await prisma.stockPiece.findMany({ where: { barcode: { in: barcodes } }, select: { barcode: true } })).map((p) => p.barcode) : []);
  const seen = new Set();
  const byBranch = new Map();
  for (const [i, r] of rows.entries()) {
    const row = i + 2;
    try {
      const code = str(r.designCode).toUpperCase();
      if (!code) bad('Design code is required');
      const m = mm.get(code);
      if (!m) bad(`Design code ${code} not found in Model Master`);
      if (!m.isActive) bad(`Model ${code} is inactive`);
      const branchId = branches.get(str(r.branch).toLowerCase());
      if (!branchId) bad(r.branch ? `Branch "${str(r.branch)}" not found` : 'Branch is required');
      const barcode = str(r.barcode).toUpperCase() || null;
      if (barcode) {
        if (!/^[A-Z0-9][A-Z0-9_-]{2,39}$/.test(barcode)) bad(`Barcode ${barcode}: use letters, numbers, - and _ (3–40 characters)`);
        if (taken.has(barcode)) { res.skipped++; bad(`Barcode ${barcode} is already in stock`); }
        if (seen.has(barcode)) bad(`Barcode ${barcode} is in the file twice`);
        seen.add(barcode);
      }
      const gross = toMilli(r.grossWt, 'Gross weight');
      if (gross <= 0) bad('Gross weight is required');
      const stone = r.stoneWt === '' || r.stoneWt === undefined || r.stoneWt === null ? null : toMilli(r.stoneWt, 'Stone weight');
      const net = r.netWt === '' || r.netWt === undefined || r.netWt === null ? gross - (stone || 0) : toMilli(r.netWt, 'Net weight');
      if (net <= 0 || net > gross) bad('Net weight must be more than 0 and not more than gross');
      const line = { modelId: m.id, barcode, grossWt: g(gross), netWt: g(net), stoneWt: stone === null ? undefined : g(stone), cost: r.cost === '' || r.cost === undefined ? 0 : Number(r.cost), _row: row };
      if (!byBranch.has(branchId)) byBranch.set(branchId, []);
      byBranch.get(branchId).push(line);
    } catch (e) { res.errors.push({ row, error: msg(e) }); }
  }
  for (const [branchId, lines] of byBranch) {
    for (let i = 0; i < lines.length; i += 500) {
      const chunk = lines.slice(i, i + 500);
      try {
        await createReceipt(user, { type: 'OPENING', branchId, date: todayIST(), reference: 'Excel import', remarks: 'SKU / barcode onboarding from the Import Hub', finalize: true,
          lines: chunk.map(({ _row, ...l }) => l) });
        res.imported += chunk.length;
      } catch (e) { for (const l of chunk) res.errors.push({ row: l._row, error: `Not imported: ${msg(e)}` }); }
    }
  }
  res.errors.sort((a, b) => a.row - b.row);
  return res;
}

/** Hub upload: rows from the first sheet, mapping { field: column } chosen in the dialog */
export async function runImport(user, kind, rawRows, mapping, fileName) {
  if (!KINDS.includes(kind)) bad('Unknown import');
  if (rawRows.length > 20000) bad('At most 20,000 rows per file');
  let res;
  if (kind === 'LEADS') res = await importLeads(user, rawRows, mapping);
  else {
    const rows = rawRows.map((r) => mapRow(r, mapping));
    res = kind === 'CUSTOMERS' ? await importCustomers(user, rows) : kind === 'SUPPLIERS' ? await importSuppliers(user, rows) : await importSku(user, rows);
  }
  const errors = res.errors || [];
  await prisma.importJob.create({ data: { kind, fileName: text(fileName, 200), rows: rawRows.length, imported: res.imported || 0, skipped: res.skipped || 0,
    failed: Math.max(0, errors.length - (kind === 'LEADS' ? 0 : res.skipped || 0)), errors: errors.slice(0, 200), userId: user.id } });
  return { imported: res.imported || 0, skipped: res.skipped || 0, errors };
}
export async function listJobs(q = {}) {
  const take = Math.min(100, Math.max(1, +q.limit || 25)), page = Math.max(1, +q.page || 1);
  const where = KINDS.includes(q.kind) ? { kind: q.kind } : {};
  const [total, rows] = await Promise.all([prisma.importJob.count({ where }), prisma.importJob.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * take, take })]);
  const users = await prisma.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.userId).filter(Boolean))] } }, select: { id: true, name: true } });
  const un = new Map(users.map((u) => [u.id, u.name]));
  return { data: rows.map((r) => ({ ...r, user: un.get(r.userId) || null })), total, page, pages: Math.max(1, Math.ceil(total / take)) };
}

// ── Bulk Stock Import ────────────────────────────────────

/** Body: { date?, branchId, remarks?, lines: [{ productId, label?, qty, touch, grossWt, stoneWt? }] } */
export async function createBulk(user, b = {}) {
  const date = day(b.date) || todayIST();
  if (date > todayIST()) bad('The import date cannot be in the future');
  if (!b.branchId || !(await prisma.branch.count({ where: { id: b.branchId } }))) bad('Choose the branch');
  const raw = (Array.isArray(b.lines) ? b.lines : []).filter(Boolean);
  if (!raw.length) bad('Add at least one item');
  if (raw.length > 200) bad('At most 200 items per import');
  const products = await prisma.product.findMany({ where: { id: { in: raw.map((l) => l.productId).filter(Boolean) } }, select: { id: true, name: true, nonBarcode: true } });
  const pm = new Map(products.map((p) => [p.id, p]));
  const lines = raw.map((l, i) => {
    const row = `Row ${i + 1}`;
    const p = pm.get(l.productId);
    if (!p) bad(`${row}: choose the product / item`);
    if (!p.nonBarcode) bad(`${row}: ${p.name} is a barcoded product; use SKU / barcode onboarding instead`);
    const qty = Number(l.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > 100000) bad(`${row}: quantity must be a whole number of 1 or more`);
    const touch = Number(l.touch);
    if (!Number.isFinite(touch) || touch <= 0 || touch > 100) bad(`${row}: base touch must be more than 0 and at most 100`);
    const gross = toMilli(l.grossWt, `${row} gross weight`);
    if (gross <= 0) bad(`${row}: enter the gross weight`);
    const stone = l.stoneWt === '' || l.stoneWt === undefined || l.stoneWt === null ? 0 : toMilli(l.stoneWt, `${row} stone weight`);
    if (stone >= gross) bad(`${row}: stone weight must be less than gross`);
    const net = gross - stone, pure = Math.round((net * Math.round(touch * 100)) / 10000);
    return { productId: p.id, product: p.name, label: text(l.label, 80), qty, touch: Math.round(touch * 100) / 100, gross, stone, net, pure };
  });
  const sum = (k) => lines.reduce((s, l) => s + l[k], 0);
  const fy = financialYear(new Date(`${date}T00:00:00.000Z`));
  const imp = await withNumber('bulkStockImport', 'importNo', 'BSI', fy, async (tx, importNo) => {
    const r = await tx.bulkStockImport.create({ data: { importNo, financialYear: fy, date: new Date(`${date}T00:00:00.000Z`), branchId: b.branchId, remarks: text(b.remarks, 500),
      lines: lines.map((l) => ({ productId: l.productId, product: l.product, label: l.label, qty: l.qty, touch: l.touch, grossWt: g(l.gross), stoneWt: g(l.stone), netWt: g(l.net), pureWt: g(l.pure) })),
      qty: sum('qty'), grossWt: milliToString(sum('gross')), stoneWt: milliToString(sum('stone')), netWt: milliToString(sum('net')), pureWt: milliToString(sum('pure')), createdById: user.id } });
    for (const l of lines) await tx.looseStockMovement.create({ data: { productId: l.productId, branchId: b.branchId, qty: l.qty, grossWt: milliToString(l.gross), stoneWt: milliToString(l.stone), netWt: milliToString(l.net), sourceType: 'BULK_IMPORT', sourceId: r.id } });
    return r;
  });
  return getBulk(imp.id);
}
/** Cancel: reverse the stock, if each product still has at least that much at the branch */
export async function cancelBulk(user, id, reason) {
  const why = text(reason, 300);
  if (!why || why.length < 3) bad('Enter a reason');
  const imp = await prisma.bulkStockImport.findUnique({ where: { id } });
  if (!imp) notFound('Import not found');
  if (imp.status !== 'ACTIVE') bad('This import is already cancelled');
  await prisma.$transaction(async (tx) => {
    const need = new Map();
    for (const l of imp.lines) { const x = need.get(l.productId) || { qty: 0, gross: 0, name: l.product }; x.qty += l.qty; x.gross += mg(l.grossWt); need.set(l.productId, x); }
    for (const [productId, x] of need) {
      const s = await tx.looseStockMovement.aggregate({ where: { productId, branchId: imp.branchId }, _sum: { qty: true, grossWt: true } });
      if ((s._sum.qty || 0) < x.qty || mg(s._sum.grossWt) < x.gross) bad(`${x.name}: part of this stock has already been used or moved, so the import cannot be cancelled`);
    }
    const upd = await tx.bulkStockImport.updateMany({ where: { id, status: 'ACTIVE' }, data: { status: 'CANCELLED', cancelReason: why } });
    if (!upd.count) bad('This import was just cancelled by someone else');
    for (const l of imp.lines) await tx.looseStockMovement.create({ data: { productId: l.productId, branchId: imp.branchId, qty: -l.qty, grossWt: milliToString(-mg(l.grossWt)),
      stoneWt: milliToString(-mg(l.stoneWt)), netWt: milliToString(-mg(l.netWt)), sourceType: 'BULK_IMPORT_CANCEL', sourceId: imp.id } });
  });
  return getBulk(id);
}
async function bulkOut(rows) {
  const ids = (a) => [...new Set(a.filter(Boolean))];
  const [branches, users] = await Promise.all([
    prisma.branch.findMany({ where: { id: { in: ids(rows.map((r) => r.branchId)) } }, select: { id: true, name: true } }),
    prisma.user.findMany({ where: { id: { in: ids(rows.map((r) => r.createdById)) } }, select: { id: true, name: true } }),
  ]);
  const bn = new Map(branches.map((b) => [b.id, b.name])), un = new Map(users.map((u) => [u.id, u.name]));
  return rows.map((r) => ({ id: r.id, importNo: r.importNo, date: iso(r.date), branchId: r.branchId, branch: bn.get(r.branchId) || '—', remarks: r.remarks, lines: r.lines, qty: r.qty,
    grossWt: g(mg(r.grossWt)), stoneWt: g(mg(r.stoneWt)), netWt: g(mg(r.netWt)), pureWt: g(mg(r.pureWt)), status: r.status, cancelReason: r.cancelReason, createdBy: un.get(r.createdById) || null, createdAt: r.createdAt }));
}
export async function getBulk(id) {
  const r = await prisma.bulkStockImport.findUnique({ where: { id } });
  if (!r) notFound('Import not found');
  return (await bulkOut([r]))[0];
}
/** Query: { status? (ACTIVE | ALL), from?, to?, branchId?, search?, page? } → with gross / pure totals of active imports */
export async function listBulk(q = {}) {
  const take = Math.min(100, Math.max(1, +q.limit || 25)), page = Math.max(1, +q.page || 1);
  const s = text(q.search, 60);
  const from = day(q.from), to = day(q.to);
  const base = { ...(q.branchId && { branchId: q.branchId }), ...((from || to) && { date: { ...(from && { gte: new Date(`${from}T00:00:00.000Z`) }), ...(to && { lte: new Date(`${to}T00:00:00.000Z`) }) } }),
    ...(s && { OR: [{ importNo: { contains: s, mode: 'insensitive' } }, { remarks: { contains: s, mode: 'insensitive' } }] }) };
  const where = { ...base, ...(q.status !== 'ALL' && { status: 'ACTIVE' }) };
  const [total, rows, sums, counts] = await Promise.all([
    prisma.bulkStockImport.count({ where }),
    prisma.bulkStockImport.findMany({ where, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], skip: (page - 1) * take, take }),
    prisma.bulkStockImport.aggregate({ where: { ...base, status: 'ACTIVE' }, _sum: { grossWt: true, pureWt: true } }),
    Promise.all([prisma.bulkStockImport.count({ where: { ...base, status: 'ACTIVE' } }), prisma.bulkStockImport.count({ where: base })]),
  ]);
  return { data: await bulkOut(rows), total, page, pages: Math.max(1, Math.ceil(total / take)),
    totals: { grossWt: g(mg(sums._sum.grossWt)), pureWt: g(mg(sums._sum.pureWt)), active: counts[0], all: counts[1] } };
}
/** Next number preview for the form header */
export async function nextBulkNo() {
  const fy = financialYear(new Date(`${todayIST()}T00:00:00.000Z`));
  const last = await prisma.bulkStockImport.findFirst({ where: { financialYear: fy }, orderBy: { createdAt: 'desc' }, select: { importNo: true } });
  const seq = last ? Number(last.importNo.split('/').pop()) || 0 : 0;
  return { importNo: `BSI/${fy}/${String(seq + 1).padStart(4, '0')}` };
}
