import prisma from '../../utils/prisma.js';
import { toPaise, toMilli, paiseToString, dbToPaise } from './money.js';
import { GROUP_LABELS, createAccount, updateAccount, postVoucherInTx, systemAccountInTx, assertOpenDate, financialYear, todayIST } from './finance.service.js';
import { NATURES, profitLoss } from './reports.service.js';

/**
 * Finance → Master: Finance Groups (tree), Chart of Accounts (ledgers with openings and balances),
 * Ledger Posting Setup (rules) and Financial Year Settings (close / reopen).
 * Opening balances are posted as JOURNAL vouchers (reference OPENING:<account>:<branch>) dated the first day of the books,
 * balanced against "Difference in Opening Balances", so every report includes them without special handling.
 */

const bad = (message) => { throw { statusCode: 400, message }; };
const notFound = (message) => { throw { statusCode: 404, message }; };
const text = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const P = (d) => (d === null || d === undefined ? 0 : dbToPaise(d));
const R = (p) => p / 100;
const iso = (d) => (d ? d.toISOString().slice(0, 10) : null);
const day = (v, label) => {
  const s = String(v || '').slice(0, 10);
  const d = new Date(`${s}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(d.getTime())) bad(`Enter the ${label}`);
  return d;
};

// ── Finance Groups ───────────────────────────────────────

const NATURE_LABEL = Object.fromEntries(NATURES.map((n) => [n.id, n.label]));
const natureOfGroup = (g) => NATURES.find((n) => n.groups.includes(g))?.id;
// Standard groups that sit under another standard group (Tally's layout)
const SUB_OF = { SUNDRY_DEBTORS: 'CURRENT_ASSETS', BANK_ACCOUNTS: 'CURRENT_ASSETS', CASH_IN_HAND: 'CURRENT_ASSETS', STOCK_IN_HAND: 'CURRENT_ASSETS', LOANS_ADVANCES_ASSET: 'CURRENT_ASSETS',
  SUNDRY_CREDITORS: 'CURRENT_LIABILITIES', DUTIES_TAXES: 'CURRENT_LIABILITIES', PROVISIONS: 'CURRENT_LIABILITIES' };

/** Creates the five nature roots and the 21 standard groups once (idempotent) */
export async function ensureSystemGroups(db = prisma) {
  const have = new Set((await db.accountGroup.findMany({ where: { systemKey: { not: null } }, select: { systemKey: true } })).map((g) => g.systemKey));
  if (have.size >= NATURES.length + Object.keys(GROUP_LABELS).length) return;
  const byKey = new Map((await db.accountGroup.findMany({ where: { systemKey: { not: null } } })).map((g) => [g.systemKey, g]));
  for (const n of NATURES) if (!byKey.has(`NATURE:${n.id}`)) byKey.set(`NATURE:${n.id}`, await db.accountGroup.create({ data: { name: n.label, nature: n.id, systemKey: `NATURE:${n.id}` } }));
  const order = Object.keys(GROUP_LABELS).sort((a, b) => (SUB_OF[a] ? 1 : 0) - (SUB_OF[b] ? 1 : 0)); // parents first
  for (const g of order) {
    if (byKey.has(g)) continue;
    const parent = SUB_OF[g] ? byKey.get(SUB_OF[g]) : byKey.get(`NATURE:${natureOfGroup(g)}`);
    byKey.set(g, await db.accountGroup.create({ data: { name: GROUP_LABELS[g], nature: natureOfGroup(g), parentId: parent.id, baseGroup: g, systemKey: g } }));
  }
}

async function allGroups() {
  await ensureSystemGroups();
  return prisma.accountGroup.findMany({ orderBy: [{ createdAt: 'asc' }] });
}
/** The group an account sits in: its custom group, else the system group of its standard group */
const groupOfAccount = (a, byId, bySys) => (a.subGroupId && byId.get(a.subGroupId)) || bySys.get(a.group);
const pathOf = (g, byId) => { const out = []; let x = g; while (x && !x.systemKey?.startsWith('NATURE:')) { out.unshift(x.name); x = byId.get(x.parentId); } return out.join(' > '); };

export async function groups(q = {}) {
  const rows = await allGroups();
  const byId = new Map(rows.map((g) => [g.id, g]));
  const bySys = new Map(rows.filter((g) => g.baseGroup && g.systemKey).map((g) => [g.systemKey, g]));
  const accounts = await prisma.financeAccount.findMany({ select: { group: true, subGroupId: true } });
  const count = new Map();
  for (const a of accounts) { const g = groupOfAccount(a, byId, bySys); if (g) count.set(g.id, (count.get(g.id) || 0) + 1); }
  const s = text(q.search, 60)?.toLowerCase();
  const data = rows.filter((g) => (!q.nature || g.nature === q.nature) && (!s || g.name.toLowerCase().includes(s))).map((g) => ({
    id: g.id, name: g.name, nature: g.nature, natureLabel: NATURE_LABEL[g.nature], parentId: g.parentId, parent: byId.get(g.parentId)?.name || null, baseGroup: g.baseGroup,
    isSystem: !!g.systemKey, isNature: !!g.systemKey?.startsWith('NATURE:'), description: g.description, isActive: g.isActive, ledgers: count.get(g.id) || 0, path: pathOf(g, byId) || g.name,
  }));
  return { data, total: rows.length };
}

async function cleanGroup(b, id) {
  const name = text(b.name, 80);
  if (!name) bad('Enter the group name');
  if (!NATURE_LABEL[b.nature]) bad('Choose the nature');
  const parent = b.parentId ? await prisma.accountGroup.findUnique({ where: { id: b.parentId } }) : await prisma.accountGroup.findUnique({ where: { systemKey: `NATURE:${b.nature}` } });
  if (!parent) bad('Parent group not found');
  if (parent.nature !== b.nature) bad(`${parent.name} is under ${NATURE_LABEL[parent.nature]}; choose a parent of the same nature`);
  if (id) {
    // A group cannot move under itself or one of its own children
    const rows = await prisma.accountGroup.findMany({ select: { id: true, parentId: true } });
    const byId = new Map(rows.map((g) => [g.id, g]));
    for (let x = parent; x; x = byId.get(x.parentId)) if (x.id === id) bad('A group cannot be placed under itself');
  }
  // Under a nature root, a custom group rolls up into that nature's general group
  const DEFAULT_BASE = { ASSETS: 'CURRENT_ASSETS', LIABILITIES: 'CURRENT_LIABILITIES', EQUITY: 'CAPITAL_ACCOUNT', INCOME: 'INDIRECT_INCOMES', EXPENSES: 'INDIRECT_EXPENSES' };
  const baseGroup = parent.baseGroup || DEFAULT_BASE[b.nature];
  const dup = await prisma.accountGroup.findFirst({ where: { name: { equals: name, mode: 'insensitive' }, ...(id && { NOT: { id } }) } });
  if (dup) bad(`A group named "${dup.name}" already exists`);
  return { name, nature: b.nature, parentId: parent.id, baseGroup, description: text(b.description, 300), isActive: b.isActive !== false };
}
export async function createGroup(b = {}) {
  await ensureSystemGroups();
  const g = await prisma.accountGroup.create({ data: await cleanGroup(b) });
  return g;
}
export async function updateGroup(id, b = {}) {
  const g = await prisma.accountGroup.findUnique({ where: { id } });
  if (!g) notFound('Group not found');
  if (g.systemKey) {
    // System groups keep their place; only the description and active flag can change
    return prisma.accountGroup.update({ where: { id }, data: { description: text(b.description, 300), isActive: b.isActive !== false } });
  }
  const data = await cleanGroup(b, id);
  if (data.baseGroup !== g.baseGroup && (await prisma.financeAccount.count({ where: { subGroupId: id } }))) bad('This group has ledgers; it cannot move to a different standard group');
  return prisma.accountGroup.update({ where: { id }, data });
}
export async function deleteGroup(id) {
  const g = await prisma.accountGroup.findUnique({ where: { id } });
  if (!g) notFound('Group not found');
  if (g.systemKey) bad('System groups cannot be deleted');
  if (await prisma.accountGroup.count({ where: { parentId: id } })) bad('Move or delete the groups under it first');
  if (await prisma.financeAccount.count({ where: { subGroupId: id } })) bad('This group has ledgers; move them first');
  await prisma.accountGroup.delete({ where: { id } });
  return { deleted: true };
}

// ── Chart of Accounts ────────────────────────────────────

/** First day of the books: the earliest financial year set up, else 1 April of the current year */
async function booksStart(db) {
  const fy = await db.financialYear.findFirst({ orderBy: { startDate: 'asc' } });
  if (fy) return fy.startDate;
  return new Date(`${financialYear(new Date(`${todayIST()}T00:00:00.000Z`)).slice(0, 4)}-04-01T00:00:00.000Z`);
}
const OPENING = (accountId) => `OPENING:${accountId}:`;

/**
 * openings: [{ branchId (null = all), amount (rupees) }], side 'DR' | 'CR', weight (grams, optional, on the first line).
 * Replaces the account's opening vouchers (old ones are cancelled).
 */
async function setOpenings(tx, user, account, { openings = [], side = 'DR', weight }) {
  if (!['DR', 'CR'].includes(side)) bad('Choose debit or credit for the opening balance');
  const rows = openings.map((o) => ({ branchId: o.branchId || null, amount: toPaise(o.amount || 0, 'Opening balance') })).filter((o) => o.amount);
  if (rows.some((o) => o.amount < 0)) bad('Opening balance cannot be negative; choose debit or credit instead');
  if (new Set(rows.map((o) => o.branchId)).size !== rows.length) bad('A branch is listed twice in the opening balances');
  const wt = weight === '' || weight === null || weight === undefined ? 0 : toMilli(weight, 'Opening metal weight');
  if (wt < 0) bad('Opening metal weight cannot be negative');
  if (wt && !rows.length) rows.push({ branchId: null, amount: 0 });
  const date = await booksStart(tx);
  await assertOpenDate(tx, date);
  const old = await tx.voucher.findMany({ where: { referenceNo: { startsWith: OPENING(account.id) }, status: 'POSTED' }, select: { id: true } });
  if (old.length) await tx.voucher.updateMany({ where: { id: { in: old.map((v) => v.id) } }, data: { status: 'CANCELLED', cancelReason: 'Opening balance changed', cancelledAt: new Date() } });
  if (!rows.length) return;
  const diff = await systemAccountInTx(tx, 'OPENING_DIFF');
  for (const [i, o] of rows.entries()) {
    const w = i === 0 ? wt : 0;
    await postVoucherInTx(tx, user, { type: 'JOURNAL', date, branchId: o.branchId, referenceNo: `${OPENING(account.id)}${o.branchId || 'ALL'}`, narration: `Opening balance · ${account.name}`, lines: [
      { accountId: account.id, debit: side === 'DR' ? o.amount : 0, credit: side === 'CR' ? o.amount : 0, weight: w || null, narration: 'Opening balance' },
      { accountId: diff.id, debit: side === 'CR' ? o.amount : 0, credit: side === 'DR' ? o.amount : 0, weight: w || null, narration: account.name },
    ] });
  }
}

async function resolveGroup(groupId) {
  await ensureSystemGroups();
  const g = groupId ? await prisma.accountGroup.findUnique({ where: { id: groupId } }) : null;
  if (!g || !g.baseGroup) bad('Choose the account group (not a nature heading)');
  if (!g.isActive) bad(`${g.name} is inactive`);
  return g;
}

/** b: { name, code, groupId, description, gstin, state, pincode, address, openingSide, openings, openingWeight } */
export async function saveAccount(user, b = {}, id) {
  const g = await resolveGroup(b.groupId);
  const body = { name: b.name, code: b.code, group: g.baseGroup, gstin: b.gstin, state: b.state, pincode: b.pincode, address: b.address, isActive: b.isActive };
  const acc = id ? await updateAccount(id, body) : await createAccount(body);
  try {
    await prisma.$transaction(async (tx) => {
      await tx.financeAccount.update({ where: { id: acc.id }, data: { subGroupId: g.systemKey ? null : g.id, description: text(b.description, 500) } });
      if (b.openings !== undefined || b.openingWeight !== undefined) await setOpenings(tx, user, acc, { openings: b.openings || [], side: b.openingSide || 'DR', weight: b.openingWeight });
    });
  } catch (e) {
    // A new ledger whose opening failed is removed again, so a retry does not hit "already exists"
    if (!id) await prisma.financeAccount.delete({ where: { id: acc.id } }).catch(() => {});
    throw e;
  }
  return getAccount(acc.id);
}

async function balances(ids) {
  if (!ids.length) return { cur: new Map(), open: new Map() };
  const [all, opening] = await Promise.all([
    prisma.voucherLine.groupBy({ by: ['accountId'], where: { accountId: { in: ids }, voucher: { status: 'POSTED' } }, _sum: { debit: true, credit: true } }),
    prisma.voucherLine.findMany({ where: { accountId: { in: ids }, voucher: { status: 'POSTED', referenceNo: { startsWith: 'OPENING:' } } }, select: { accountId: true, debit: true, credit: true, weight: true, voucher: { select: { branchId: true } } } }),
  ]);
  const cur = new Map(all.map((r) => [r.accountId, P(r._sum.debit) - P(r._sum.credit)]));
  const open = new Map();
  for (const l of opening) {
    const o = open.get(l.accountId) || { net: 0, weight: 0, branches: [] };
    const amt = P(l.debit) - P(l.credit);
    o.net += amt; o.weight += l.weight ? Number(l.weight) : 0;
    o.branches.push({ branchId: l.voucher.branchId, amount: R(Math.abs(amt)) });
    open.set(l.accountId, o);
  }
  return { cur, open };
}
async function accountsOut(rows) {
  const gs = await allGroups();
  const byId = new Map(gs.map((g) => [g.id, g]));
  const bySys = new Map(gs.filter((g) => g.baseGroup && g.systemKey).map((g) => [g.systemKey, g]));
  const { cur, open } = await balances(rows.map((r) => r.id));
  return rows.map((a) => {
    const g = groupOfAccount(a, byId, bySys);
    const o = open.get(a.id);
    const bal = cur.get(a.id) || 0;
    return { id: a.id, name: a.name, code: a.code, group: a.group, groupId: g?.id || null, groupPath: g ? pathOf(g, byId) : GROUP_LABELS[a.group], nature: natureOfGroup(a.group), natureLabel: NATURE_LABEL[natureOfGroup(a.group)],
      gstin: a.gstin, state: a.state, pincode: a.pincode, address: a.address, description: a.description, isActive: a.isActive, isSystem: !!a.systemKey,
      opening: R(Math.abs(o?.net || 0)), openingSide: (o?.net || 0) < 0 ? 'CR' : 'DR', openingWeight: o?.weight || null, openings: o?.branches || [],
      balance: R(Math.abs(bal)), side: bal < 0 ? 'CR' : 'DR' };
  });
}
export async function getAccount(id) {
  const a = await prisma.financeAccount.findUnique({ where: { id } });
  if (!a) notFound('Ledger not found');
  return (await accountsOut([a]))[0];
}
/** q: { search, groupId, nature, page, limit, export } */
export async function accounts(q = {}) {
  const take = Math.min(q.export === 'true' ? 10000 : 200, Math.max(1, +q.limit || 50));
  const page = Math.max(1, +q.page || 1);
  const and = [];
  const s = text(q.search, 60);
  if (s) {
    const gs = (await allGroups()).filter((g) => g.name.toLowerCase().includes(s.toLowerCase()));
    and.push({ OR: [{ name: { contains: s, mode: 'insensitive' } }, { code: { contains: s, mode: 'insensitive' } }, { subGroupId: { in: gs.map((g) => g.id) } }, { group: { in: gs.filter((g) => g.systemKey && g.baseGroup).map((g) => g.baseGroup) } }] });
  }
  if (q.nature) and.push({ group: { in: NATURES.find((n) => n.id === q.nature)?.groups || [] } });
  if (q.groupId) {
    const g = await prisma.accountGroup.findUnique({ where: { id: q.groupId } });
    if (g) and.push(g.systemKey ? (g.baseGroup ? { group: g.baseGroup } : { group: { in: NATURES.find((n) => n.id === g.nature)?.groups || [] } }) : { subGroupId: g.id });
  }
  const where = and.length ? { AND: and } : {};
  const [total, rows] = await Promise.all([prisma.financeAccount.count({ where }), prisma.financeAccount.findMany({ where, orderBy: [{ name: 'asc' }], skip: (page - 1) * take, take })]);
  return { data: await accountsOut(rows), total, page, pages: Math.max(1, Math.ceil(total / take)) };
}

/**
 * CSV import rows: { name, code, group (group name), opening, side (Dr / Cr) }. commit=false only checks.
 * Existing ledgers (same name in the same standard group) are skipped.
 */
export async function importAccounts(user, rows, commit) {
  if (!Array.isArray(rows) || !rows.length) bad('The file has no rows');
  if (rows.length > 2000) bad('At most 2,000 rows at a time');
  const gs = await allGroups();
  const results = []; let created = 0;
  for (const [i, r] of rows.entries()) {
    const row = i + 2;
    try {
      const g = gs.find((x) => x.baseGroup && x.name.toLowerCase() === String(r.group || '').trim().toLowerCase());
      if (!g) bad(`Group "${r.group || ''}" not found`);
      const name = text(r.name, 100);
      if (!name) bad('Ledger name is missing');
      if (await prisma.financeAccount.findFirst({ where: { group: g.baseGroup, name: { equals: name, mode: 'insensitive' } } })) { results.push({ row, name, status: 'SKIPPED', message: 'Already exists' }); continue; }
      const side = /^cr/i.test(String(r.side || '')) ? 'CR' : 'DR';
      const amt = Number(r.opening || 0);
      if (!Number.isFinite(amt) || amt < 0) bad('Opening must be a number of 0 or more');
      if (commit) { await saveAccount(user, { name, code: r.code, groupId: g.id, openingSide: side, openings: amt ? [{ branchId: null, amount: amt }] : [] }); created++; }
      results.push({ row, name, status: commit ? 'CREATED' : 'OK' });
    } catch (e) { results.push({ row, name: r.name || '', status: 'ERROR', message: e.message || 'Error' }); }
  }
  return { created, results, errors: results.filter((x) => x.status === 'ERROR').length };
}

// ── Ledger Posting Setup ─────────────────────────────────

export const POSTING_ROLES = {
  SALES: [['SALES', 'CREDIT', 'Sales value (taxable)'], ['GST_OUTPUT_CGST', 'CREDIT', 'Output CGST'], ['GST_OUTPUT_SGST', 'CREDIT', 'Output SGST'], ['GST_OUTPUT_IGST', 'CREDIT', 'Output IGST'], ['ROUND_OFF', 'CREDIT', 'Round off']],
  SALES_RETURN: [['SALES_RETURNS', 'DEBIT', 'Sales returns (taxable)'], ['GST_OUTPUT_CGST', 'DEBIT', 'Output CGST reversed'], ['GST_OUTPUT_SGST', 'DEBIT', 'Output SGST reversed'], ['GST_OUTPUT_IGST', 'DEBIT', 'Output IGST reversed']],
};
async function cleanRule(b, id) {
  const roles = POSTING_ROLES[b.txnType];
  if (!roles) bad('Choose the transaction type');
  const role = roles.find((r) => r[0] === b.roleKey);
  if (!role) bad('Choose the posting role');
  const categoryId = b.categoryId || null;
  if (categoryId && !(await prisma.productMaster.count({ where: { id: categoryId, type: 'CATEGORY' } }))) bad('Category not found');
  // Only the sales value can be split by product category
  if (categoryId && !['SALES', 'SALES_RETURNS'].includes(b.roleKey)) bad('Only the sales / sales returns value can have a category-wise ledger');
  const acc = b.ledgerId ? await prisma.financeAccount.findUnique({ where: { id: b.ledgerId } }) : null;
  if (!acc || !acc.isActive) bad('Choose an active ledger');
  const dup = await prisma.postingRule.findFirst({ where: { txnType: b.txnType, roleKey: b.roleKey, categoryId, ...(id && { NOT: { id } }) } });
  if (dup) bad('A rule for this transaction type, role and category already exists; edit it instead');
  return { label: text(b.label, 80) || role[2], txnType: b.txnType, roleKey: b.roleKey, categoryId, side: role[1], ledgerId: acc.id, isActive: b.isActive !== false };
}
async function rulesOut(rows) {
  const [accs, cats] = await Promise.all([
    prisma.financeAccount.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.ledgerId))] } }, select: { id: true, name: true } }),
    prisma.productMaster.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.categoryId).filter(Boolean))] } }, select: { id: true, name: true } }),
  ]);
  const a = new Map(accs.map((x) => [x.id, x.name])), c = new Map(cats.map((x) => [x.id, x.name]));
  return rows.map((r) => ({ ...r, ledger: a.get(r.ledgerId) || '—', category: r.categoryId ? c.get(r.categoryId) || '—' : null, roleLabel: POSTING_ROLES[r.txnType]?.find((x) => x[0] === r.roleKey)?.[2] || r.roleKey }));
}
export async function rules(q = {}) {
  const s = text(q.search, 60);
  const where = s ? { OR: [{ label: { contains: s, mode: 'insensitive' } }, { roleKey: { contains: s.toUpperCase() } }, { txnType: { contains: s.toUpperCase() } }] } : {};
  const rows = await prisma.postingRule.findMany({ where, orderBy: [{ txnType: 'asc' }, { roleKey: 'asc' }, { createdAt: 'asc' }] });
  return { data: await rulesOut(rows), total: rows.length, roles: POSTING_ROLES };
}
export async function createRule(b = {}) { const r = await prisma.postingRule.create({ data: await cleanRule(b) }); return (await rulesOut([r]))[0]; }
export async function updateRule(id, b = {}) {
  if (!(await prisma.postingRule.findUnique({ where: { id } }))) notFound('Rule not found');
  const r = await prisma.postingRule.update({ where: { id }, data: await cleanRule(b, id) });
  return (await rulesOut([r]))[0];
}
export async function deleteRule(id) {
  if (!(await prisma.postingRule.findUnique({ where: { id } }))) notFound('Rule not found');
  await prisma.postingRule.delete({ where: { id } });
  return { deleted: true };
}

// ── Financial Year Settings ──────────────────────────────

export async function years() {
  const rows = await prisma.financialYear.findMany({ orderBy: { startDate: 'desc' } });
  const users = new Map((await prisma.user.findMany({ where: { id: { in: rows.map((r) => r.closedById).filter(Boolean) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  return { data: rows.map((r) => ({ id: r.id, name: r.name, startDate: iso(r.startDate), endDate: iso(r.endDate), status: r.status, netProfit: r.netProfit === null ? null : R(P(r.netProfit)), closedAt: r.closedAt, closedBy: users.get(r.closedById) || null })), total: rows.length };
}
export async function createYear(b = {}) {
  const name = text(b.name, 30);
  if (!name) bad('Enter the financial year name');
  const startDate = day(b.startDate, 'start date'), endDate = day(b.endDate, 'end date');
  if (endDate <= startDate) bad('End date must be after the start date');
  if ((endDate - startDate) / 86400000 > 400) bad('A financial year can be at most about 13 months');
  if (await prisma.financialYear.findFirst({ where: { name: { equals: name, mode: 'insensitive' } } })) bad(`${name} already exists`);
  const clash = await prisma.financialYear.findFirst({ where: { startDate: { lte: endDate }, endDate: { gte: startDate } } });
  if (clash) bad(`These dates overlap ${clash.name}`);
  await prisma.financialYear.create({ data: { name, startDate, endDate, status: 'OPEN' } });
  return years();
}
/** Closes a year: records its net profit and locks every voucher dated inside it */
export async function closeYear(user, id) {
  const y = await prisma.financialYear.findUnique({ where: { id } });
  if (!y) notFound('Financial year not found');
  if (y.status === 'CLOSED') bad(`${y.name} is already closed`);
  const earlier = await prisma.financialYear.findFirst({ where: { status: 'OPEN', endDate: { lt: y.startDate } } });
  if (earlier) bad(`Close ${earlier.name} first; years are closed in order`);
  const pl = await profitLoss({ from: iso(y.startDate), to: iso(y.endDate) });
  await prisma.financialYear.update({ where: { id }, data: { status: 'CLOSED', netProfit: paiseToString(Math.round(Number(pl.totals.netProfit) * 100)), closedAt: new Date(), closedById: user.id } });
  return years();
}
export async function reopenYear(user, id) {
  if (user?.role !== 'ADMIN') throw { statusCode: 403, message: 'Only an admin can reopen a closed year' };
  const y = await prisma.financialYear.findUnique({ where: { id } });
  if (!y) notFound('Financial year not found');
  if (y.status !== 'CLOSED') bad(`${y.name} is not closed`);
  const after = await prisma.financialYear.findFirst({ where: { status: 'CLOSED', startDate: { gt: y.endDate } } });
  if (after) bad(`Reopen ${after.name} first; years are reopened from the latest`);
  await prisma.financialYear.update({ where: { id }, data: { status: 'OPEN', closedAt: null, closedById: null } });
  return years();
}
