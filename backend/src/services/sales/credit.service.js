import prisma from '../../utils/prisma.js';
import { toPaise, paiseToString, dbToPaise } from '../finance/money.js';
import { financialYear, postVoucherInTx, customerLedgerInTx } from '../finance/finance.service.js';
import { withNumber, todayIST } from '../inventory/stock.service.js';
import { moneyMethods } from './advance.service.js';

/**
 * Sales → Credit Management: customers with unpaid invoices (Sale.balance > 0) and the payments that settle them.
 * A settlement is applied to the chosen invoices, or oldest first, and posts a RECEIPT: Dr cash / bank, Cr the customer's ledger.
 */

const bad = (message) => { throw { statusCode: 400, message }; };
const conflict = (message) => { throw { statusCode: 409, message }; };
const text = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const P = (d) => (d === null || d === undefined ? 0 : dbToPaise(d));
const R = (p) => p / 100;
const iso = (d) => (d ? d.toISOString().slice(0, 10) : null);
const today = () => new Date(`${todayIST()}T00:00:00.000Z`);
const daysBetween = (a, b) => Math.round((new Date(`${b}T00:00:00Z`) - new Date(`${a}T00:00:00Z`)) / 86400000);

const DUE = { status: 'INVOICED', balance: { gt: 0 } };

/** Outstanding debtors, one row per customer. q: { search, branchId, salesmanId, overdue ('true'), page } */
export async function debtors(q = {}) {
  const and = [DUE];
  if (q.branchId) and.push({ branchId: q.branchId });
  if (q.salesmanId) and.push({ salesmanId: q.salesmanId });
  const s = text(q.search, 60);
  if (s) and.push({ OR: [{ customerName: { contains: s, mode: 'insensitive' } }, { customerPhone: { contains: s.replace(/\D/g, '') || s } }, { invoiceNo: { contains: s.toUpperCase() } }] });
  const bills = await prisma.sale.findMany({ where: { AND: and }, orderBy: { date: 'asc' }, take: 20000,
    select: { id: true, customerId: true, customerName: true, customerPhone: true, invoiceNo: true, date: true, dueDate: true, total: true, balance: true, salesmanId: true } });
  const now = todayIST();
  const by = new Map();
  for (const b of bills) {
    const key = b.customerId || `walkin:${b.id}`;
    const d = by.get(key) || { customerId: b.customerId, customerName: b.customerName, customerPhone: b.customerPhone, invoices: 0, outstanding: 0, nextDue: null, overdueInvoices: 0, salesmen: new Set() };
    d.invoices++; d.outstanding += P(b.balance);
    const due = iso(b.dueDate);
    if (due && (!d.nextDue || due < d.nextDue)) d.nextDue = due;
    if (due && due < now) d.overdueInvoices++;
    if (b.salesmanId) d.salesmen.add(b.salesmanId);
    by.set(key, d);
  }
  const users = new Map((await prisma.user.findMany({ where: { id: { in: [...new Set(bills.map((b) => b.salesmanId).filter(Boolean))] } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  let rows = [...by.values()].map((d) => ({ ...d, outstanding: R(d.outstanding), careOf: [...d.salesmen].map((id) => users.get(id)).filter(Boolean), salesmen: undefined,
    overdueDays: d.nextDue && d.nextDue < now ? daysBetween(d.nextDue, now) : 0 }));
  if (q.overdue === 'true') rows = rows.filter((r) => r.overdueDays > 0);
  rows.sort((a, b) => b.overdueDays - a.overdueDays || b.outstanding - a.outstanding);
  const take = Math.min(100, Math.max(1, +q.limit || 50));
  const page = Math.max(1, +q.page || 1);
  return { data: rows.slice((page - 1) * take, page * take), total: rows.length, page, pages: Math.max(1, Math.ceil(rows.length / take)),
    summary: { outstanding: R(bills.reduce((s, b) => s + P(b.balance), 0)), debtors: rows.length, overdueInvoices: bills.filter((b) => iso(b.dueDate) && iso(b.dueDate) < now).length } };
}

/** A customer's unpaid invoices, oldest first */
export async function dues(customerId) {
  const bills = await prisma.sale.findMany({ where: { ...DUE, customerId }, orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
    select: { id: true, invoiceNo: true, date: true, dueDate: true, total: true, paid: true, balance: true, branchId: true } });
  const now = todayIST();
  return bills.map((b) => ({ id: b.id, invoiceNo: b.invoiceNo, date: iso(b.date), dueDate: iso(b.dueDate), total: R(P(b.total)), balance: R(P(b.balance)), overdueDays: b.dueDate && iso(b.dueDate) < now ? daysBetween(iso(b.dueDate), now) : 0 }));
}

/**
 * b: { customerId, methodId, amount (rupees), reference, allocations?: [{ saleId, amount }] }
 * Without allocations the amount pays the oldest invoices first. It may not be more than what is due.
 */
export async function settle(user, b = {}) {
  if (!b.customerId) bad('Choose the customer');
  const [pay] = await moneyMethods(prisma, [{ methodId: b.methodId, amount: b.amount, reference: b.reference }], 'Payment');
  const date = today(), fy = financialYear(date);
  const s = await withNumber('creditSettlement', 'settlementNo', 'CS', fy, async (tx, no) => {
    const bills = await tx.sale.findMany({ where: { ...DUE, customerId: b.customerId }, orderBy: [{ date: 'asc' }, { createdAt: 'asc' }] });
    const owed = bills.reduce((x, s1) => x + P(s1.balance), 0);
    if (!owed) bad('This customer has no unpaid invoices');
    if (pay.amount > owed) bad(`Only ₹${R(owed).toFixed(2)} is due from this customer`);
    let plan;
    if (Array.isArray(b.allocations) && b.allocations.length) {
      const byId = new Map(bills.map((x) => [x.id, x]));
      plan = b.allocations.filter((a) => Number(a.amount)).map((a) => {
        const bill = byId.get(a.saleId);
        if (!bill) bad('That invoice is not unpaid for this customer');
        const amt = toPaise(a.amount, `Amount on ${bill.invoiceNo}`);
        if (amt <= 0 || amt > P(bill.balance)) bad(`${bill.invoiceNo} has ₹${R(P(bill.balance)).toFixed(2)} due`);
        return { bill, amount: amt };
      });
      if (plan.reduce((x, a) => x + a.amount, 0) !== pay.amount) bad('The amounts on the invoices must add up to the payment');
    } else {
      let left = pay.amount;
      plan = [];
      for (const bill of bills) { if (!left) break; const amt = Math.min(left, P(bill.balance)); plan.push({ bill, amount: amt }); left -= amt; }
    }
    for (const a of plan) {
      const n = await tx.sale.updateMany({ where: { id: a.bill.id, status: 'INVOICED', balance: a.bill.balance }, data: { balance: paiseToString(P(a.bill.balance) - a.amount), paid: paiseToString(P(a.bill.paid) + a.amount) } });
      if (n.count !== 1) conflict(`${a.bill.invoiceNo} was just changed by someone else; try again`);
    }
    const ledger = await customerLedgerInTx(tx, await tx.customer.findUnique({ where: { id: b.customerId } }));
    const v = await postVoucherInTx(tx, user, { type: 'RECEIPT', date, branchId: plan[0].bill.branchId, referenceNo: no, narration: `Credit settlement ${no} · ${plan.map((a) => a.bill.invoiceNo).join(', ')}`, partyAccountId: ledger.id, lines: [
      { accountId: pay.method.ledgerAccountId, debit: pay.amount, credit: 0, narration: `${pay.method.name}${pay.reference ? ` · ${pay.reference}` : ''}` },
      { accountId: ledger.id, debit: 0, credit: pay.amount, narration: `Settlement ${no}` },
    ] });
    return tx.creditSettlement.create({ data: { settlementNo: no, financialYear: fy, date, customerId: b.customerId, branchId: plan[0].bill.branchId, methodId: pay.method.id, methodName: pay.method.name,
      amount: paiseToString(pay.amount), reference: pay.reference, allocations: plan.map((a) => ({ saleId: a.bill.id, invoiceNo: a.bill.invoiceNo, amount: R(a.amount) })), voucherId: v.id, createdById: user.id } });
  });
  return settlementOut([s], await nameMaps([s]))[0];
}

async function nameMaps(rows) {
  const u = (a) => [...new Set(a.filter(Boolean))];
  const [cs, us] = await Promise.all([
    prisma.customer.findMany({ where: { id: { in: u(rows.map((r) => r.customerId)) } }, select: { id: true, firstName: true, lastName: true, phone: true } }),
    prisma.user.findMany({ where: { id: { in: u(rows.map((r) => r.createdById)) } }, select: { id: true, name: true } }),
  ]);
  return { c: new Map(cs.map((x) => [x.id, x])), u: new Map(us.map((x) => [x.id, x.name])) };
}
const settlementOut = (rows, n) => rows.map((r) => {
  const c = n.c.get(r.customerId);
  return { id: r.id, settlementNo: r.settlementNo, date: iso(r.date), customerId: r.customerId, customerName: c ? `${c.firstName} ${c.lastName || ''}`.trim() : '—', customerPhone: c?.phone || null,
    method: r.methodName, amount: R(P(r.amount)), reference: r.reference, allocations: r.allocations, by: n.u.get(r.createdById) || null, createdAt: r.createdAt };
});
export async function settlements(q = {}) {
  const take = Math.min(100, Math.max(1, +q.limit || 50));
  const page = Math.max(1, +q.page || 1);
  const where = { ...(q.customerId && { customerId: q.customerId }), ...(q.branchId && { branchId: q.branchId }) };
  const [total, rows] = await Promise.all([prisma.creditSettlement.count({ where }), prisma.creditSettlement.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * take, take })]);
  return { data: settlementOut(rows, await nameMaps(rows)), total, page, pages: Math.max(1, Math.ceil(total / take)) };
}
