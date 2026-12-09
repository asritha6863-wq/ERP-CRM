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

  // Cash Tally: optional voucher type ("module") and text search; the opening balance is never filtered
  const periodFilters = [];
  if (q.type) { if (!TYPES.includes(q.type)) bad('Unknown voucher type'); periodFilters.push({ type: q.type }); }
  const s = String(q.search || '').trim();
  if (s) periodFilters.push({ OR: [{ voucherNo: { contains: s, mode: 'insensitive' } }, { narration: { contains: s, mode: 'insensitive' } }, { referenceNo: { contains: s, mode: 'insensitive' } }, { payee: { contains: s, mode: 'insensitive' } }] });
  const before = new Date(from.getTime() - 86400000);
  const [openAgg, lines] = await Promise.all([
    prisma.voucherLine.aggregate({ where: { accountId: { in: cashIds }, voucher: voucherFilter({ to: before, branchId }) }, _sum: { debit: true, credit: true } }),
    prisma.voucherLine.findMany({
      where: { accountId: { in: cashIds }, voucher: { AND: [voucherFilter({ from, to, branchId }), ...periodFilters] } },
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

const TYPES = ['CAPITAL_JOURNAL', 'DEBIT_NOTE', 'CREDIT_NOTE', 'JOURNAL', 'CONTRA', 'PAYMENT', 'RECEIPT', 'PETTY_CASH', 'VENDOR_INVOICE', 'PURCHASE', 'PURCHASE_RETURN', 'SALES'];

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

// ── Shared: per-account opening, movement, closing and metal weight ──

const INCOME_GROUPS = ['SALES_ACCOUNTS', 'DIRECT_INCOMES', 'INDIRECT_INCOMES'];
const EXPENSE_GROUPS = ['PURCHASE_ACCOUNTS', 'DIRECT_EXPENSES', 'INDIRECT_EXPENSES'];
// Trial balance tree: nature → groups. Every group belongs to exactly one nature.
export const NATURES = [
  { id: 'ASSETS', label: 'Assets', groups: ASSET_GROUPS },
  { id: 'LIABILITIES', label: 'Liabilities', groups: LIABILITY_GROUPS },
  { id: 'EQUITY', label: 'Equity', groups: EQUITY_GROUPS },
  { id: 'INCOME', label: 'Income', groups: INCOME_GROUPS },
  { id: 'EXPENSES', label: 'Expenses', groups: EXPENSE_GROUPS },
];
const natureOf = (group) => NATURES.find((n) => n.groups.includes(group))?.id;

/** Indian financial year start (1 April) for a date */
const fyStart = (d) => new Date(Date.UTC(d.getUTCMonth() >= 3 ? d.getUTCFullYear() : d.getUTCFullYear() - 1, 3, 1));

function period(q, { defaultFrom = 'fy', maxDays = 1100 } = {}) {
  const to = day(q.to || todayIST(), 'To date');
  const from = q.from ? day(q.from, 'From date') : (defaultFrom === 'fy' ? fyStart(to) : to);
  if (from > to) bad('From date must be on or before the to date');
  if ((to - from) / 86400000 > maxDays) bad(`Choose a period of at most ${maxDays} days`);
  return { from, to };
}

/**
 * Per account, in paise / milligrams: opening (before `from`), debit and credit in the period, closing (debit positive),
 * and weight opening / in (debit lines) / out (credit lines) / closing.
 */
async function accountSummary({ from, to, branchId, groups }) {
  const accounts = await prisma.financeAccount.findMany({
    where: groups ? { group: { in: groups } } : {}, select: { id: true, name: true, group: true, isActive: true, systemKey: true }, orderBy: { name: 'asc' },
  });
  if (!accounts.length) return [];
  const ids = accounts.map((a) => a.id);
  const before = new Date(from.getTime() - 86400000);
  const [open, mov, wlines] = await Promise.all([
    prisma.voucherLine.groupBy({ by: ['accountId'], where: { accountId: { in: ids }, voucher: voucherFilter({ to: before, branchId }) }, _sum: { debit: true, credit: true } }),
    prisma.voucherLine.groupBy({ by: ['accountId'], where: { accountId: { in: ids }, voucher: voucherFilter({ from, to, branchId }) }, _sum: { debit: true, credit: true } }),
    prisma.voucherLine.findMany({ where: { accountId: { in: ids }, weight: { not: null }, voucher: voucherFilter({ to, branchId }) }, select: { accountId: true, debit: true, weight: true, voucher: { select: { date: true } } }, take: 20000 }),
  ]);
  const o = new Map(open.map((r) => [r.accountId, dbToPaise(r._sum.debit || 0) - dbToPaise(r._sum.credit || 0)]));
  const m = new Map(mov.map((r) => [r.accountId, [dbToPaise(r._sum.debit || 0), dbToPaise(r._sum.credit || 0)]]));
  const w = new Map();
  for (const l of wlines) {
    if (l.weight === null || l.weight === undefined) continue;
    const mg = Math.round(Number(l.weight) * 1000);
    const x = w.get(l.accountId) || { opening: 0, in: 0, out: 0 };
    const isDebit = dbToPaise(l.debit) > 0;
    if (l.voucher.date < from) x.opening += isDebit ? mg : -mg;
    else if (isDebit) x.in += mg; else x.out += mg;
    w.set(l.accountId, x);
  }
  return accounts.map((a) => {
    const opening = o.get(a.id) || 0;
    const [debit, credit] = m.get(a.id) || [0, 0];
    const wt = w.get(a.id) || { opening: 0, in: 0, out: 0 };
    return { ...a, opening, debit, credit, closing: opening + debit - credit, weight: { ...wt, closing: wt.opening + wt.in - wt.out } };
  });
}
const hasActivity = (a) => a.opening || a.debit || a.credit || a.weight.opening || a.weight.in || a.weight.out;
const sumBy = (list, f) => list.reduce((s, x) => s + f(x), 0);
const moneyRow = (r) => ({ opening: rupees(r.opening), debit: rupees(r.debit), credit: rupees(r.credit), closing: rupees(r.closing) });
const totalsOf = (list) => ({ opening: sumBy(list, (a) => a.opening), debit: sumBy(list, (a) => a.debit), credit: sumBy(list, (a) => a.credit), closing: sumBy(list, (a) => a.closing) });

// ── Trial balance ────────────────────────────────────────

/** Query: { from? (default start of the financial year), to?, branchId? }. Closing is debit positive, credit negative. */
export async function trialBalance(q = {}) {
  const { from, to } = period(q);
  const rows = (await accountSummary({ from, to, branchId: q.branchId || null })).filter(hasActivity);
  const natures = NATURES.map((n) => {
    const groups = n.groups.map((g) => {
      const accts = rows.filter((a) => a.group === g);
      return { group: g, label: GROUP_LABELS[g], ...moneyRow(totalsOf(accts)), accounts: accts.map((a) => ({ id: a.id, name: a.name, ...moneyRow(a) })) };
    }).filter((g) => g.accounts.length);
    const all = rows.filter((a) => natureOf(a.group) === n.id);
    return { id: n.id, label: n.label, ...moneyRow(totalsOf(all)), groups };
  }).filter((n) => n.groups.length);
  const t = totalsOf(rows);
  const closingDr = sumBy(rows, (a) => Math.max(a.closing, 0));
  const closingCr = sumBy(rows, (a) => Math.max(-a.closing, 0));
  return {
    from: iso(from), to: iso(to), natures,
    totals: { opening: rupees(t.opening), debit: rupees(t.debit), credit: rupees(t.credit), closingDebit: rupees(closingDr), closingCredit: rupees(closingCr),
      balanced: t.debit === t.credit && closingDr === closingCr },
  };
}

// ── Payables / receivables ───────────────────────────────

/**
 * Party balances for one group. `kind` PAYABLES = Sundry Creditors (credit balance shown positive),
 * RECEIVABLES = Sundry Debtors (debit balance shown positive). Query: { from?, to?, branchId?, search? }
 */
export async function partyBalances(kind, q = {}) {
  const group = kind === 'PAYABLES' ? 'SUNDRY_CREDITORS' : 'SUNDRY_DEBTORS';
  const sign = kind === 'PAYABLES' ? -1 : 1;
  const { from, to } = period(q);
  let rows = (await accountSummary({ from, to, branchId: q.branchId || null, groups: [group] })).filter((a) => a.isActive || hasActivity(a));
  const s = String(q.search || '').trim().toLowerCase();
  if (s) rows = rows.filter((a) => a.name.toLowerCase().includes(s));
  const out = (a) => ({
    opening: rupees(sign * a.opening), debit: rupees(a.debit), credit: rupees(a.credit), closing: rupees(sign * a.closing),
    weight: { opening: (sign * a.weight.opening) / 1000, in: a.weight.in / 1000, out: a.weight.out / 1000, closing: (sign * a.weight.closing) / 1000 },
  });
  const t = totalsOf(rows);
  const wt = { opening: sumBy(rows, (a) => a.weight.opening), in: sumBy(rows, (a) => a.weight.in), out: sumBy(rows, (a) => a.weight.out), closing: sumBy(rows, (a) => a.weight.closing) };
  return {
    from: iso(from), to: iso(to), group, label: GROUP_LABELS[group],
    accounts: rows.map((a) => ({ id: a.id, name: a.name, ...out(a) })),
    totals: out({ ...t, weight: wt }),
  };
}

// ── Trading and profit & loss ────────────────────────────

/** Query: { from? (default start of FY), to?, branchId?, search? }. Amounts for the period only. */
export async function profitLoss(q = {}) {
  const { from, to } = period(q);
  const rows = (await accountSummary({ from, to, branchId: q.branchId || null, groups: [...INCOME_GROUPS, ...EXPENSE_GROUPS] }));
  const s = String(q.search || '').trim().toLowerCase();
  const pick = (group, sign) => {
    const accts = rows.filter((a) => a.group === group && (a.debit || a.credit))
      .map((a) => ({ id: a.id, name: a.name, amount: sign * (a.debit - a.credit) }));
    const amount = sumBy(accts, (a) => a.amount); // totals ignore the search box
    return { group, label: GROUP_LABELS[group], amount, accounts: s ? accts.filter((a) => a.name.toLowerCase().includes(s)) : accts };
  };
  const tradingDr = [pick('PURCHASE_ACCOUNTS', 1), pick('DIRECT_EXPENSES', 1)];
  const tradingCr = [pick('SALES_ACCOUNTS', -1), pick('DIRECT_INCOMES', -1)];
  const plDr = [pick('INDIRECT_EXPENSES', 1)];
  const plCr = [pick('INDIRECT_INCOMES', -1)];
  const total = (l) => sumBy(l, (g) => g.amount);
  const sales = tradingCr[0].amount;
  const purchases = tradingDr[0].amount;
  const grossProfit = total(tradingCr) - total(tradingDr);
  const netProfit = grossProfit + total(plCr) - total(plDr);
  const pct = (x) => (sales ? Math.round((x / sales) * 10000) / 100 : null);
  const out = (l) => l.map((g) => ({ ...g, amount: rupees(g.amount), accounts: g.accounts.map((a) => ({ ...a, amount: rupees(a.amount) })) }));
  return {
    from: iso(from), to: iso(to),
    trading: { debit: out(tradingDr), credit: out(tradingCr) },
    profitLoss: { debit: out(plDr), credit: out(plCr) },
    totals: {
      sales: rupees(sales), purchases: rupees(purchases), grossProfit: rupees(grossProfit), netProfit: rupees(netProfit),
      grossMargin: pct(grossProfit), netMargin: pct(netProfit),
      tradingSide: rupees(Math.max(total(tradingCr), total(tradingDr))),
      plSide: rupees(Math.max(total(plCr) + Math.max(grossProfit, 0), total(plDr) + Math.max(-grossProfit, 0))),
    },
  };
}

// ── Date-wise cash balance ───────────────────────────────

/** Query: { from, to, branchId? }. One row per day for cash-in-hand accounts, money in and out split by voucher type. */
export async function dateWiseCash(q = {}) {
  const { from, to } = period(q, { defaultFrom: 'today', maxDays: 92 });
  const cashIds = (await prisma.financeAccount.findMany({ where: { group: 'CASH_IN_HAND' }, select: { id: true } })).map((a) => a.id);
  const branchId = q.branchId || null;
  const days = [];
  for (let d = new Date(from); d <= to; d = new Date(d.getTime() + 86400000)) days.push(iso(d));
  if (!cashIds.length) return { from: iso(from), to: iso(to), opening: 0, closing: 0, inTypes: [], outTypes: [], days: days.map((date) => ({ date, opening: 0, in: {}, out: {}, closing: 0 })), totals: { in: {}, out: {} } };
  const before = new Date(from.getTime() - 86400000);
  const [openAgg, lines] = await Promise.all([
    prisma.voucherLine.aggregate({ where: { accountId: { in: cashIds }, voucher: voucherFilter({ to: before, branchId }) }, _sum: { debit: true, credit: true } }),
    prisma.voucherLine.findMany({ where: { accountId: { in: cashIds }, voucher: voucherFilter({ from, to, branchId }) }, select: { debit: true, credit: true, voucher: { select: { date: true, type: true } } }, take: 20000 }),
  ]);
  const byDay = new Map(days.map((dt) => [dt, { in: {}, out: {} }]));
  const totals = { in: {}, out: {} };
  for (const l of lines) {
    const x = byDay.get(iso(l.voucher.date));
    if (!x) continue;
    const dr = dbToPaise(l.debit), cr = dbToPaise(l.credit), t = l.voucher.type;
    if (dr) { x.in[t] = (x.in[t] || 0) + dr; totals.in[t] = (totals.in[t] || 0) + dr; }
    if (cr) { x.out[t] = (x.out[t] || 0) + cr; totals.out[t] = (totals.out[t] || 0) + cr; }
  }
  let running = dbToPaise(openAgg._sum.debit || 0) - dbToPaise(openAgg._sum.credit || 0);
  const opening = running;
  const toRupees = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, rupees(v)]));
  const rows = days.map((date) => {
    const x = byDay.get(date);
    const start = running;
    running += sumBy(Object.values(x.in), (v) => v) - sumBy(Object.values(x.out), (v) => v);
    return { date, opening: rupees(start), in: toRupees(x.in), out: toRupees(x.out), closing: rupees(running) };
  });
  const order = (o) => TYPES.filter((t) => o[t]);
  return {
    from: iso(from), to: iso(to), opening: rupees(opening), closing: rupees(running),
    inTypes: order(totals.in), outTypes: order(totals.out),
    totalIn: rupees(sumBy(Object.values(totals.in), (v) => v)), totalOut: rupees(sumBy(Object.values(totals.out), (v) => v)),
    days: rows, totals: { in: toRupees(totals.in), out: toRupees(totals.out) },
  };
}

// ── Physical cash count (denominations) ──────────────────

export const DENOMINATIONS = [2000, 500, 200, 100, 50, 20, 10, 5, 2, 1];

/** Checks and totals a count: { "500": 3, ... } → { counts, total (paise) } */
export function cleanCounts(raw) {
  const counts = {};
  let total = 0;
  for (const d of DENOMINATIONS) {
    const v = raw?.[d] ?? raw?.[String(d)];
    if (v === undefined || v === null || v === '') continue;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > 100000) bad(`₹${d}: enter a whole number of notes or coins (0 to 1,00,000)`);
    if (n) { counts[d] = n; total += d * 100 * n; }
  }
  return { counts, total };
}

const countOut = (c) => (c ? { id: c.id, date: iso(c.date), branchId: c.branchId, counts: c.counts || {}, total: rupees(dbToPaise(c.total)), note: c.note, updatedAt: c.updatedAt } : null);

/** Query: { date, branchId? } → the saved count or null */
export async function getCashCount(q = {}) {
  const date = day(q.date || todayIST(), 'Date');
  return countOut(await prisma.cashCount.findFirst({ where: { date, branchId: q.branchId || null } }));
}

/** Body: { date, branchId?, counts: { "2000": n, ... }, note? }. One count per date and branch; saving again replaces it. */
export async function saveCashCount(user, b = {}) {
  const date = day(b.date, 'Date', true);
  if (iso(date) > todayIST()) bad('You cannot count cash for a future date');
  const { counts, total } = cleanCounts(b.counts);
  const note = b.note ? String(b.note).trim().slice(0, 300) || null : null;
  const branchId = b.branchId || null;
  if (branchId && !(await prisma.branch.count({ where: { id: branchId } }))) bad('Branch not found');
  const data = { counts, total: (total / 100).toFixed(2), note, countedById: user.id };
  const existing = await prisma.cashCount.findFirst({ where: { date, branchId }, select: { id: true } });
  const saved = existing
    ? await prisma.cashCount.update({ where: { id: existing.id }, data })
    : await prisma.cashCount.create({ data: { ...data, date, branchId } });
  return countOut(saved);
}