import prisma from '../../utils/prisma.js';
import { dbToPaise } from './money.js';
import { financialYear } from './finance.service.js';
import { cleanCounts } from './reports.service.js';

/** Finance → Transactions: bank reconciliation, posting check, posted entries and inter-branch cash transfers */

const bad = (message) => { throw { statusCode: 400, message }; };
const notFound = (message) => { throw { statusCode: 404, message }; };
const rupees = (p) => p / 100;
const iso = (d) => (d ? d.toISOString().slice(0, 10) : null);
const todayIST = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const day = (v, label, required = false) => {
  if (!v) { if (required) bad(`${label} is required`); return null; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v))) bad(`${label} must be a date`);
  const d = new Date(`${v}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) bad(`${label} must be a date`);
  return d;
};
const period = (q, maxDays = 1100) => {
  const to = day(q.to || todayIST(), 'To date');
  const from = day(q.from || todayIST(), 'From date');
  if (from > to) bad('From date must be on or before the to date');
  if ((to - from) / 86400000 > maxDays) bad(`Choose a period of at most ${maxDays} days`);
  return { from, to };
};
const CASH_BANK = ['BANK_ACCOUNTS', 'CASH_IN_HAND'];
const VOUCHER_TYPES = ['CAPITAL_JOURNAL', 'DEBIT_NOTE', 'CREDIT_NOTE', 'JOURNAL', 'CONTRA', 'PAYMENT', 'RECEIPT', 'PETTY_CASH', 'VENDOR_INVOICE', 'PURCHASE', 'PURCHASE_RETURN', 'SALES'];

async function names(model, ids) {
  const list = [...new Set(ids.filter(Boolean))];
  if (!list.length) return new Map();
  const rows = await prisma[model].findMany({ where: { id: { in: list } }, select: { id: true, name: true } });
  return new Map(rows.map((r) => [r.id, r.name]));
}

// ── Bank reconciliation ──────────────────────────────────

/**
 * Query: { accountId, from, to, status: all|uncleared|cleared }.
 * Lists entries on a bank or cash ledger in the period, plus older entries not yet cleared by the bank.
 * As of `to`: balance as per bank = balance as per books − deposits not yet credited + payments not yet debited.
 */
export async function bankReconciliation(q = {}) {
  if (!q.accountId) bad('Choose a bank or cash account');
  const account = await prisma.financeAccount.findUnique({ where: { id: q.accountId }, select: { id: true, name: true, group: true } });
  if (!account) notFound('Account not found');
  if (!CASH_BANK.includes(account.group)) bad('Choose a bank or cash account');
  const { from, to } = period(q);
  const posted = { status: 'POSTED', date: { lte: to } };
  const unclearedWhere = { accountId: account.id, voucher: posted, OR: [{ bankDate: null }, { bankDate: { gt: to } }] };

  const [book, uncleared, lines] = await Promise.all([
    prisma.voucherLine.aggregate({ where: { accountId: account.id, voucher: posted }, _sum: { debit: true, credit: true } }),
    prisma.voucherLine.aggregate({ where: unclearedWhere, _sum: { debit: true, credit: true } }),
    prisma.voucherLine.findMany({
      where: { accountId: account.id, voucher: posted, OR: [{ voucher: { date: { gte: from } } }, { bankDate: null }, { bankDate: { gt: to } }] },
      orderBy: [{ voucher: { date: 'asc' } }, { voucher: { createdAt: 'asc' } }, { sortOrder: 'asc' }], take: 2000,
      select: { id: true, debit: true, credit: true, narration: true, bankDate: true, bankReference: true,
        voucher: { select: { id: true, date: true, voucherNo: true, type: true, referenceNo: true, narration: true,
          lines: { select: { accountId: true, debit: true, credit: true, account: { select: { name: true } } } } } } },
    }),
  ]);
  const bookBalance = dbToPaise(book._sum.debit || 0) - dbToPaise(book._sum.credit || 0);
  const pendingDeposits = dbToPaise(uncleared._sum.debit || 0);
  const pendingPayments = dbToPaise(uncleared._sum.credit || 0);
  const cleared = (l) => l.bankDate && l.bankDate <= to;
  const status = ['cleared', 'uncleared'].includes(q.status) ? q.status : 'all';
  const rows = lines.filter((l) => (status === 'all' ? true : status === 'cleared' ? cleared(l) : !cleared(l))).map((l) => {
    const dr = dbToPaise(l.debit);
    const other = l.voucher.lines.filter((x) => x.accountId !== account.id && (dr ? dbToPaise(x.credit) : dbToPaise(x.debit))).map((x) => x.account.name);
    return {
      id: l.id, date: iso(l.voucher.date), voucherId: l.voucher.id, voucherNo: l.voucher.voucherNo, type: l.voucher.type,
      reference: l.voucher.referenceNo, particulars: [...new Set(other)].join(', ') || '—', narration: l.narration || l.voucher.narration,
      deposit: rupees(dr), withdrawal: rupees(dbToPaise(l.credit)), bankDate: iso(l.bankDate), bankReference: l.bankReference, cleared: !!cleared(l),
    };
  });
  return {
    account, from: iso(from), to: iso(to), rows,
    summary: {
      bookBalance: rupees(bookBalance), pendingDeposits: rupees(pendingDeposits), pendingPayments: rupees(pendingPayments),
      bankBalance: rupees(bookBalance - pendingDeposits + pendingPayments),
      unclearedCount: lines.filter((l) => !cleared(l)).length,
    },
  };
}

/** Body: { items: [{ id, bankDate (YYYY-MM-DD or null to un-clear), bankReference? }] } */
export async function setBankDates(items) {
  if (!Array.isArray(items) || !items.length) bad('Nothing to save');
  if (items.length > 500) bad('Save at most 500 entries at a time');
  const today = todayIST();
  const lines = await prisma.voucherLine.findMany({
    where: { id: { in: items.map((i) => i.id) } },
    select: { id: true, account: { select: { group: true } }, voucher: { select: { date: true, status: true, voucherNo: true } } },
  });
  const byId = new Map(lines.map((l) => [l.id, l]));
  const updates = items.map((it) => {
    const l = byId.get(it.id);
    if (!l) bad('One of the entries was not found');
    if (l.voucher.status !== 'POSTED') bad(`${l.voucher.voucherNo} is cancelled`);
    if (!CASH_BANK.includes(l.account.group)) bad('Only bank and cash entries can be reconciled');
    const bankDate = it.bankDate ? day(it.bankDate, 'Bank date') : null;
    if (bankDate && iso(bankDate) > today) bad(`${l.voucher.voucherNo}: the bank date cannot be in the future`);
    if (bankDate && bankDate < l.voucher.date) bad(`${l.voucher.voucherNo}: the bank date cannot be before the voucher date (${iso(l.voucher.date)})`);
    const bankReference = it.bankReference ? String(it.bankReference).trim().slice(0, 60) || null : null;
    return prisma.voucherLine.update({ where: { id: l.id }, data: { bankDate, bankReference: bankDate ? bankReference : null } });
  });
  await prisma.$transaction(updates);
  return { saved: updates.length };
}

// ── Posting check (Bulk Posting Utility) ─────────────────

const PAGE = 200;

/** Checks one voucher; returns a list of problems (empty = fine) */
export function voucherProblems(v) {
  const problems = [];
  if (v.lines.length < 2) problems.push('has fewer than two ledger lines');
  let dr = 0, cr = 0;
  v.lines.forEach((l, i) => {
    const d = dbToPaise(l.debit), c = dbToPaise(l.credit);
    if (d && c) problems.push(`line ${i + 1} has both a debit and a credit`);
    if (!d && !c) problems.push(`line ${i + 1} has no amount`);
    if (d < 0 || c < 0) problems.push(`line ${i + 1} has a negative amount`);
    dr += d; cr += c;
  });
  if (dr !== cr) problems.push(`debits (₹${(dr / 100).toFixed(2)}) do not equal credits (₹${(cr / 100).toFixed(2)})`);
  if (v.financialYear !== financialYear(v.date)) problems.push(`numbered in ${v.financialYear} but dated in ${financialYear(v.date)}`);
  if (v.lines.some((l) => l.account?.isActive === false)) problems.push('uses an inactive account');
  return problems;
}

/** Body: { from, to, page }. Checks up to 200 posted vouchers per call so the screen can show progress. Read-only. */
export async function postingCheck(b = {}) {
  const { from, to } = period(b);
  const page = Math.max(1, +b.page || 1);
  const where = { status: 'POSTED', date: { gte: from, lte: to } };
  const [total, vouchers] = await Promise.all([
    prisma.voucher.count({ where }),
    prisma.voucher.findMany({
      where, orderBy: [{ date: 'asc' }, { id: 'asc' }], skip: (page - 1) * PAGE, take: PAGE,
      select: { id: true, voucherNo: true, type: true, date: true, financialYear: true,
        lines: { select: { debit: true, credit: true, account: { select: { isActive: true } } } } },
    }),
  ]);
  const issues = [];
  for (const v of vouchers) {
    const p = voucherProblems(v);
    if (p.length) issues.push({ voucherId: v.id, voucherNo: v.voucherNo, type: v.type, date: iso(v.date), problems: p });
  }
  return { total, page, pages: Math.max(1, Math.ceil(total / PAGE)), checked: vouchers.length, issues };
}

// ── Posted entries ───────────────────────────────────────

/** Query: { from, to, branchId?, type?, search?, page?, limit? }. One row per ledger line of posted vouchers. */
export async function postedEntries(q = {}) {
  const { from, to } = period(q);
  const take = Math.min(200, Math.max(1, +q.limit || 50));
  const page = Math.max(1, +q.page || 1);
  const voucher = { status: 'POSTED', date: { gte: from, lte: to }, ...(q.branchId && { branchId: q.branchId }) };
  if (q.type) { if (!VOUCHER_TYPES.includes(q.type)) bad('Unknown voucher type'); voucher.type = q.type; }
  const and = [{ voucher }];
  const s = String(q.search || '').trim();
  if (s) {
    and.push({ OR: [
      { voucher: { voucherNo: { contains: s, mode: 'insensitive' } } }, { voucher: { referenceNo: { contains: s, mode: 'insensitive' } } },
      { voucher: { originalInvoiceNo: { contains: s, mode: 'insensitive' } } },
      { account: { name: { contains: s, mode: 'insensitive' } } }, { narration: { contains: s, mode: 'insensitive' } },
    ] });
  }
  const where = { AND: and };
  const [total, sums, lines] = await Promise.all([
    prisma.voucherLine.count({ where }),
    prisma.voucherLine.aggregate({ where, _sum: { debit: true, credit: true } }),
    prisma.voucherLine.findMany({
      where, orderBy: [{ voucher: { date: 'desc' } }, { voucher: { createdAt: 'desc' } }, { sortOrder: 'asc' }], skip: (page - 1) * take, take,
      select: { id: true, debit: true, credit: true, narration: true, account: { select: { name: true } },
        voucher: { select: { id: true, date: true, voucherNo: true, type: true, referenceNo: true, originalInvoiceNo: true, branchId: true, createdById: true } } },
    }),
  ]);
  const [branches, users] = await Promise.all([names('branch', lines.map((l) => l.voucher.branchId)), names('user', lines.map((l) => l.voucher.createdById))]);
  return {
    from: iso(from), to: iso(to), total, page, pages: Math.max(1, Math.ceil(total / take)),
    totals: { debit: rupees(dbToPaise(sums._sum.debit || 0)), credit: rupees(dbToPaise(sums._sum.credit || 0)) },
    data: lines.map((l) => ({
      id: l.id, voucherId: l.voucher.id, date: iso(l.voucher.date), voucherNo: l.voucher.voucherNo, type: l.voucher.type,
      branch: branches.get(l.voucher.branchId) || null, account: l.account.name, narration: l.narration,
      reference: l.voucher.referenceNo || l.voucher.originalInvoiceNo || null,
      debit: rupees(dbToPaise(l.debit)), credit: rupees(dbToPaise(l.credit)), createdBy: users.get(l.voucher.createdById) || null,
    })),
  };
}

// ── Inter-branch cash transfers ──────────────────────────

const STATUSES = ['PENDING', 'RECEIVED', 'REJECTED', 'CANCELLED'];
const transferOut = (t, n) => ({
  id: t.id, transferNo: t.transferNo, date: iso(t.date), status: t.status, note: t.note, closeReason: t.closeReason,
  fromBranchId: t.fromBranchId, toBranchId: t.toBranchId, fromBranch: n.branch.get(t.fromBranchId) || '—', toBranch: n.branch.get(t.toBranchId) || '—',
  amount: rupees(dbToPaise(t.amount)), counts: t.counts || {},
  receivedAmount: t.receivedAmount === null ? null : rupees(dbToPaise(t.receivedAmount)), receivedCounts: t.receivedCounts,
  sentBy: n.user.get(t.sentById) || null, receivedBy: n.user.get(t.receivedById) || null, receivedAt: t.receivedAt, createdAt: t.createdAt,
});
async function withNames(rows) {
  const [branch, user] = await Promise.all([
    names('branch', rows.flatMap((t) => [t.fromBranchId, t.toBranchId])),
    names('user', rows.flatMap((t) => [t.sentById, t.receivedById])),
  ]);
  return rows.map((t) => transferOut(t, { branch, user }));
}

/** Body: { date?, fromBranchId, toBranchId, counts: { "500": n, ... }, note? } */
export async function createCashTransfer(user, b = {}) {
  const date = day(b.date || todayIST(), 'Transfer date');
  if (iso(date) > todayIST()) bad('The transfer date cannot be in the future');
  if (!b.fromBranchId) bad('Choose the branch sending the cash');
  if (!b.toBranchId) bad('Choose the branch receiving the cash');
  if (b.fromBranchId === b.toBranchId) bad('Sending and receiving branches must be different');
  const found = await prisma.branch.count({ where: { id: { in: [b.fromBranchId, b.toBranchId] } } });
  if (found !== 2) bad('Branch not found');
  const { counts, total } = cleanCounts(b.counts);
  if (total <= 0) bad('Enter the notes and coins being sent');
  const note = b.note ? String(b.note).trim().slice(0, 300) || null : null;
  const fy = financialYear(date);
  for (let attempt = 0; attempt < 5; attempt++) {
    const last = await prisma.cashTransfer.findFirst({ where: { financialYear: fy }, orderBy: { createdAt: 'desc' }, select: { transferNo: true } });
    const seq = last ? Number(last.transferNo.split('/').pop()) || 0 : 0;
    try {
      const t = await prisma.cashTransfer.create({ data: {
        transferNo: `CT/${fy}/${String(seq + 1).padStart(4, '0')}`, financialYear: fy, date, fromBranchId: b.fromBranchId, toBranchId: b.toBranchId,
        amount: (total / 100).toFixed(2), counts, note, sentById: user.id,
      } });
      return (await withNames([t]))[0];
    } catch (e) {
      if (e?.code === 'P2002') continue;
      throw e;
    }
  }
  throw { statusCode: 409, message: 'Could not get a transfer number; please try again' };
}

/**
 * Query: { branchId?, direction?: outgoing|incoming, status?, from?, to?, search?, page? }
 * Also returns the dashboard figures for the branch (or all branches).
 */
export async function listCashTransfers(q = {}) {
  const take = Math.min(100, Math.max(1, +q.limit || 25));
  const page = Math.max(1, +q.page || 1);
  const br = q.branchId || null;
  const and = [];
  if (br) {
    if (q.direction === 'outgoing') and.push({ fromBranchId: br });
    else if (q.direction === 'incoming') and.push({ toBranchId: br });
    else and.push({ OR: [{ fromBranchId: br }, { toBranchId: br }] });
  }
  if (q.status) { if (!STATUSES.includes(q.status)) bad('Unknown status'); and.push({ status: q.status }); }
  const from = day(q.from, 'From date'), to = day(q.to, 'To date');
  if (from || to) and.push({ date: { ...(from && { gte: from }), ...(to && { lte: to }) } });
  const s = String(q.search || '').trim();
  if (s) and.push({ OR: [{ transferNo: { contains: s, mode: 'insensitive' } }, { note: { contains: s, mode: 'insensitive' } }] });
  const where = and.length ? { AND: and } : {};
  const scope = br ? { OR: [{ fromBranchId: br }, { toBranchId: br }] } : {};
  const [total, rows, pendingOut, pendingIn, completed, moved] = await Promise.all([
    prisma.cashTransfer.count({ where }),
    prisma.cashTransfer.findMany({ where, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], skip: (page - 1) * take, take }),
    prisma.cashTransfer.count({ where: { status: 'PENDING', ...(br && { fromBranchId: br }) } }),
    prisma.cashTransfer.count({ where: { status: 'PENDING', ...(br && { toBranchId: br }) } }),
    prisma.cashTransfer.count({ where: { status: 'RECEIVED', ...scope } }),
    prisma.cashTransfer.aggregate({ where: { status: 'RECEIVED', ...scope }, _sum: { receivedAmount: true } }),
  ]);
  return {
    data: await withNames(rows), total, page, pages: Math.max(1, Math.ceil(total / take)),
    summary: { pendingOutgoing: pendingOut, pendingIncoming: pendingIn, completed, totalTransferred: rupees(dbToPaise(moved._sum.receivedAmount || 0)) },
  };
}

/** Changes a PENDING transfer only; the status check is part of the update, so two people cannot both act on it */
async function closePending(id, data) {
  const t = await prisma.cashTransfer.findUnique({ where: { id }, select: { id: true, status: true, amount: true } });
  if (!t) notFound('Transfer not found');
  if (t.status !== 'PENDING') bad(`This transfer is already ${t.status.toLowerCase()}`);
  const r = await prisma.cashTransfer.updateMany({ where: { id, status: 'PENDING' }, data: typeof data === 'function' ? data(t) : data });
  if (!r.count) bad('This transfer was just changed by someone else; refresh and try again');
  return (await withNames([await prisma.cashTransfer.findUnique({ where: { id } })]))[0];
}

/** Body: { counts, note? }. A note is required when the counted cash differs from what was sent. */
export async function receiveCashTransfer(user, id, b = {}) {
  const { counts, total } = cleanCounts(b.counts);
  const note = b.note ? String(b.note).trim().slice(0, 300) : '';
  return closePending(id, (t) => {
    if (total !== dbToPaise(t.amount) && note.length < 3) bad('The counted cash differs from the amount sent. Explain the difference.');
    return { status: 'RECEIVED', receivedCounts: counts, receivedAmount: (total / 100).toFixed(2), receivedById: user.id, receivedAt: new Date(), closeReason: note || null };
  });
}

/** action REJECTED (receiving branch refuses) or CANCELLED (sender withdraws). Body: { reason } */
export async function closeCashTransfer(user, id, action, reason) {
  if (!['REJECTED', 'CANCELLED'].includes(action)) bad('Unknown action');
  const why = String(reason || '').trim().slice(0, 300);
  if (why.length < 3) bad('Enter a reason');
  return closePending(id, { status: action, closeReason: why, receivedById: user.id, receivedAt: new Date() });
}
