import prisma from '../../utils/prisma.js';
import { dbToPaise } from './money.js';
import { GROUP_LABELS } from './finance.service.js';

/**
 * Finance reports built from posted voucher lines. Cancelled vouchers are always left out.
 * Amounts are worked out in paise and returned in rupees.
 */

const bad = (message) => { throw { statusCode: 400, message }; };
const rupees = (p) => p / 100;
const iso = (d) => (d ? d.toISOString().slice(0, 10) : null);
const day = (v, label, required = false) => {
  if (!v) { if (required) bad(`${label} is required`); return null; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v))) bad(`${label} must be a date`);
  const d = new Date(`${v}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) bad(`${label} must be a date`);
  return d;
};
const todayIST = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

// Balance sheet sides, in the usual order
export const ASSET_GROUPS = ['FIXED_ASSETS', 'INVESTMENTS', 'CURRENT_ASSETS', 'STOCK_IN_HAND', 'SUNDRY_DEBTORS', 'LOANS_ADVANCES_ASSET', 'BANK_ACCOUNTS', 'CASH_IN_HAND'];
export const LIABILITY_GROUPS = ['LOANS_LIABILITY', 'CURRENT_LIABILITIES', 'SUNDRY_CREDITORS', 'DUTIES_TAXES', 'PROVISIONS'];
export const EQUITY_GROUPS = ['CAPITAL_ACCOUNT', 'RESERVES_SURPLUS'];
export const PROFIT_GROUPS = ['SALES_ACCOUNTS', 'PURCHASE_ACCOUNTS', 'DIRECT_INCOMES', 'INDIRECT_INCOMES', 'DIRECT_EXPENSES', 'INDIRECT_EXPENSES'];

const voucherFilter = ({ from, to, branchId }) => ({
  status: 'POSTED',
  ...((from || to) && { date: { ...(from && { gte: from }), ...(to && { lte: to }) } }),
  ...(branchId && { branchId }),
});

/** Debit minus credit per account, in paise */
async function balances(filter) {
  const g = await prisma.voucherLine.groupBy({ by: ['accountId'], where: { voucher: voucherFilter(filter) }, _sum: { debit: true, credit: true } });
  return new Map(g.map((r) => [r.accountId, dbToPaise(r._sum.debit || 0) - dbToPaise(r._sum.credit || 0)]));
}

// ── Balance sheet ────────────────────────────────────────

/** Query: { asOf?, branchId? }. Assets show debit balances; liabilities and equity show credit balances. */
export async function balanceSheet(q = {}) {
  const asOf = day(q.asOf || todayIST(), 'As-of date');
  const bal = await balances({ to: asOf, branchId: q.branchId || null });
  const accounts = bal.size ? await prisma.financeAccount.findMany({ where: { id: { in: [...bal.keys()] } }, select: { id: true, name: true, group: true } }) : [];

  const side = (groups, sign) => groups.map((g) => {
    const items = accounts.filter((a) => a.group === g && bal.get(a.id))
      .map((a) => ({ id: a.id, name: a.name, amount: sign * bal.get(a.id) }))
      .sort((x, y) => x.name.localeCompare(y.name));
    return { group: g, label: GROUP_LABELS[g], amount: items.reduce((s, i) => s + i.amount, 0), accounts: items };
  }).filter((g) => g.accounts.length);

  const assets = side(ASSET_GROUPS, 1);
  const liabilities = side(LIABILITY_GROUPS, -1);
  const equity = side(EQUITY_GROUPS, -1);
  // Profit to date: incomes (credit) less expenses (debit) on the profit & loss groups
  const profitAccounts = side(PROFIT_GROUPS, -1);
  const netProfit = profitAccounts.reduce((s, g) => s + g.amount, 0);
  if (profitAccounts.length) {
    equity.push({ group: 'NET_PROFIT', label: 'Retained Earnings / Net Profit', amount: netProfit,
      accounts: profitAccounts.map((g) => ({ id: g.group, name: g.label, amount: g.amount })) });
  }

  const sum = (list) => list.reduce((s, g) => s + g.amount, 0);
  const totalAssets = sum(assets);
  const totalLiabilities = sum(liabilities);
  const totalEquity = sum(equity);
  const out = (list) => list.map((g) => ({ ...g, amount: rupees(g.amount), accounts: g.accounts.map((a) => ({ ...a, amount: rupees(a.amount) })) }));
  return {
    asOf: iso(asOf),
    assets: out(assets), liabilities: out(liabilities), equity: out(equity),
    totals: {
      assets: rupees(totalAssets), liabilities: rupees(totalLiabilities), equity: rupees(totalEquity),
      liabilitiesAndEquity: rupees(totalLiabilities + totalEquity), variance: rupees(totalAssets - totalLiabilities - totalEquity),
    },
  };
}

// ── Cash book ────────────────────────────────────────────

/**
 * Query: { from, to, branchId?, accountId? (one cash / bank account; default all cash-in-hand accounts), merge? ('daily') }
 * Receipts are debits to cash, payments are credits; balance is running debit balance.
 */
export async function cashBook(q = {}) {
  const from = day(q.from || todayIST(), 'From date');
  const to = day(q.to || todayIST(), 'To date');
  if (from > to) bad('From date must be on or before the to date');
  if ((to - from) / 86400000 > 366) bad('Choose a period of at most one year');

  let cashIds;
  if (q.accountId) {
    const a = await prisma.financeAccount.findUnique({ where: { id: q.accountId }, select: { id: true, group: true } });
    if (!a || !['CASH_IN_HAND', 'BANK_ACCOUNTS'].includes(a.group)) bad('Choose a cash or bank account');
    cashIds = [a.id];
  } else {
    cashIds = (await prisma.financeAccount.findMany({ where: { group: 'CASH_IN_HAND' }, select: { id: true } })).map((a) => a.id);
  }
  const branchId = q.branchId || null;
  const empty = { from: iso(from), to: iso(to), opening: 0, receipts: 0, payments: 0, closing: 0, rows: [] };
  if (!cashIds.length) return empty;

  const before = new Date(from.getTime() - 86400000);
  const [openAgg, lines] = await Promise.all([
    prisma.voucherLine.aggregate({ where: { accountId: { in: cashIds }, voucher: voucherFilter({ to: before, branchId }) }, _sum: { debit: true, credit: true } }),
    prisma.voucherLine.findMany({
      where: { accountId: { in: cashIds }, voucher: voucherFilter({ from, to, branchId }) },
      include: { voucher: { select: { id: true, date: true, voucherNo: true, type: true, narration: true, payee: true, createdAt: true,
        partyAccount: { select: { name: true } },
        lines: { select: { accountId: true, debit: true, credit: true, account: { select: { name: true } } } } } } },
      take: 5000,
    }),
  ]);
  const opening = dbToPaise(openAgg._sum.debit || 0) - dbToPaise(openAgg._sum.credit || 0);
  lines.sort((a, b) => a.voucher.date - b.voucher.date || a.voucher.createdAt - b.voucher.createdAt || a.sortOrder - b.sortOrder);

  let rows = lines.map((l) => {
    const v = l.voucher;
    const receipt = dbToPaise(l.debit), payment = dbToPaise(l.credit);
    // The other side of the voucher: accounts on the opposite side to this cash line
    const others = v.lines.filter((x) => !cashIds.includes(x.accountId) && (receipt ? dbToPaise(x.credit) : dbToPaise(x.debit)))
      .map((x) => x.account.name);
    return {
      date: iso(v.date), voucherId: v.id, voucherNo: v.voucherNo, type: v.type,
      particulars: [...new Set(others)].join(', ') || v.partyAccount?.name || '—',
      narration: [v.payee && `Paid to ${v.payee}`, v.narration].filter(Boolean).join(' · ') || null,
      receipt, payment,
    };
  });
  if (q.merge === 'daily') {
    const byDay = new Map();
    for (const r of rows) {
      const d = byDay.get(r.date) || { date: r.date, voucherNo: null, type: null, particulars: '', narration: null, receipt: 0, payment: 0, count: 0 };
      d.receipt += r.receipt; d.payment += r.payment; d.count += 1;
      byDay.set(r.date, d);
    }
    rows = [...byDay.values()].map((d) => ({ ...d, particulars: `${d.count} entr${d.count === 1 ? 'y' : 'ies'}` }));
  }
  let running = opening, receipts = 0, payments = 0;
  rows = rows.map((r) => {
    running += r.receipt - r.payment; receipts += r.receipt; payments += r.payment;
    return { ...r, receipt: rupees(r.receipt), payment: rupees(r.payment), balance: rupees(running) };
  });
  return { from: iso(from), to: iso(to), opening: rupees(opening), receipts: rupees(receipts), payments: rupees(payments), closing: rupees(running), rows };
}

// ── Day book ─────────────────────────────────────────────

const TYPES = ['CAPITAL_JOURNAL', 'DEBIT_NOTE', 'CREDIT_NOTE', 'JOURNAL', 'CONTRA', 'PAYMENT', 'RECEIPT', 'PETTY_CASH', 'VENDOR_INVOICE'];

/** Query: { from, to, branchId?, type?, search?, page?, limit? }. Every posted voucher with its ledger lines. */
export async function dayBook(q = {}) {
  const from = day(q.from || todayIST(), 'From date');
  const to = day(q.to || todayIST(), 'To date');
  if (from > to) bad('From date must be on or before the to date');
  const take = Math.min(200, Math.max(1, +q.limit || 50));
  const page = Math.max(1, +q.page || 1);
  const and = [voucherFilter({ from, to, branchId: q.branchId || null })];
  if (q.type) { if (!TYPES.includes(q.type)) bad('Unknown voucher type'); and.push({ type: q.type }); }
  const s = String(q.search || '').trim();
  if (s) {
    and.push({ OR: [
      { voucherNo: { contains: s, mode: 'insensitive' } }, { narration: { contains: s, mode: 'insensitive' } },
      { referenceNo: { contains: s, mode: 'insensitive' } }, { payee: { contains: s, mode: 'insensitive' } },
      { lines: { some: { account: { name: { contains: s, mode: 'insensitive' } } } } },
    ] });
  }
  const where = { AND: and };
  const [rows, total, sums, weights] = await Promise.all([
    prisma.voucher.findMany({
      where, orderBy: [{ date: 'asc' }, { createdAt: 'asc' }], skip: (page - 1) * take, take,
      select: { id: true, date: true, voucherNo: true, type: true, narration: true, payee: true, referenceNo: true,
        partyAccount: { select: { name: true } },
        lines: { orderBy: { sortOrder: 'asc' }, select: { debit: true, credit: true, weight: true, narration: true, account: { select: { name: true } } } } },
    }),
    prisma.voucher.count({ where }),
    prisma.voucherLine.aggregate({ where: { voucher: where }, _sum: { debit: true, credit: true } }),
    prisma.voucherLine.findMany({ where: { voucher: where, weight: { not: null } }, select: { debit: true, weight: true }, take: 10000 }),
  ]);
  // Metal weight: grams on debit lines count as in, on credit lines as out (milligrams to avoid float drift)
  let wIn = 0, wOut = 0;
  for (const w of weights) { const mg = Math.round(Number(w.weight) * 1000); if (dbToPaise(w.debit)) wIn += mg; else wOut += mg; }
  return {
    from: iso(from), to: iso(to), total, page, pages: Math.ceil(total / take),
    totals: { debit: rupees(dbToPaise(sums._sum.debit || 0)), credit: rupees(dbToPaise(sums._sum.credit || 0)), weightIn: wIn / 1000, weightOut: wOut / 1000 },
    data: rows.map((v) => ({
      id: v.id, date: iso(v.date), voucherNo: v.voucherNo, type: v.type, referenceNo: v.referenceNo,
      particulars: v.partyAccount?.name || v.payee || null, narration: v.narration,
      lines: v.lines.map((l) => ({ account: l.account.name, debit: rupees(dbToPaise(l.debit)), credit: rupees(dbToPaise(l.credit)), weight: l.weight === null ? null : Number(l.weight), narration: l.narration })),
      debit: rupees(v.lines.reduce((s, l) => s + dbToPaise(l.debit), 0)),
      credit: rupees(v.lines.reduce((s, l) => s + dbToPaise(l.credit), 0)),
    })),
  };
}
