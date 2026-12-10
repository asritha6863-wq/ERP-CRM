import prisma from '../utils/prisma.js';

/**
 * Master → System Configuration.
 *  Settings (one JSON row per key): invoice.sales and invoice.creditNote (print templates), scale (weighing scale over serial).
 *  Masters: transaction types, purchase types and process types.
 * The masters are lists to choose from; purchase and workshop screens will use them as those screens adopt them.
 */

const bad = (message) => { throw { statusCode: 400, message }; };
const notFound = (message) => { throw { statusCode: 404, message }; };
const text = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const oneOf = (v, list, label) => { if (!list.includes(v)) bad(`Choose the ${label}`); return v; };
const int = (v, min, max, label) => { const n = Number(v); if (!Number.isInteger(n) || n < min || n > max) bad(`${label} must be a whole number from ${min} to ${max}`); return n; };

// ── Settings ─────────────────────────────────────────────

export const PAGE_SIZES = ['A4', 'A5', 'THERMAL_80'];
const HEX = /^#[0-9a-fA-F]{6}$/;
function invoice(defaults) {
  return {
    defaults,
    clean(b) {
      const accentColor = text(b.accentColor, 7) || defaults.accentColor;
      if (!HEX.test(accentColor)) bad('Accent colour must look like #10b981');
      return { showLogo: b.showLogo !== false, headerTitle: text(b.headerTitle, 40) || defaults.headerTitle, footerText: text(b.footerText, 200) || '', terms: text(b.terms, 1000) || '',
        pageSize: oneOf(b.pageSize || defaults.pageSize, PAGE_SIZES, 'page size'), accentColor: accentColor.toLowerCase() };
    },
  };
}
export const BAUD_RATES = [1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200];
export const LINE_ENDINGS = ['CRLF', 'CR', 'LF'];
const SETTINGS = {
  'invoice.sales': { page: 'sys-invoice-settings', ...invoice({ showLogo: true, headerTitle: 'TAX INVOICE', footerText: 'Thank you for your business!', terms: 'Goods once sold will not be taken back.', pageSize: 'A4', accentColor: '#10b981' }) },
  'invoice.creditNote': { page: 'sys-invoice-settings', ...invoice({ showLogo: true, headerTitle: 'CREDIT NOTE', footerText: 'Thank you for your business!', terms: 'Issued under Section 34 of the CGST Act.', pageSize: 'A4', accentColor: '#e11d48' }) },
  scale: {
    page: 'sys-weighing-scale',
    defaults: { enabled: true, baudRate: 9600, dataBits: 8, stopBits: 1, parity: 'none', flowControl: 'none', lineEnding: 'CRLF', regex: '([\\d.]+)', unit: 'g', decimals: 3,
      mode: 'AUTO', stabilityMs: 500, autoFill: 'GROSS', scaleName: '', model: '' },
    clean(b) {
      const regex = text(b.regex, 100) || '([\\d.]+)';
      try { RegExp(regex); } catch { bad('The weight pattern is not a valid regular expression'); }
      if (!/\((?!\?:)/.test(regex)) bad('The weight pattern needs a group ( ) around the number');
      return {
        enabled: b.enabled !== false, baudRate: oneOf(Number(b.baudRate), BAUD_RATES, 'baud rate'), dataBits: oneOf(Number(b.dataBits), [7, 8], 'data bits'), stopBits: oneOf(Number(b.stopBits), [1, 2], 'stop bits'),
        parity: oneOf(b.parity, ['none', 'even', 'odd'], 'parity'), flowControl: oneOf(b.flowControl, ['none', 'hardware'], 'flow control'), lineEnding: oneOf(b.lineEnding, LINE_ENDINGS, 'line ending'),
        regex, unit: oneOf(b.unit, ['g', 'mg', 'ct', 'kg'], 'weight unit'), decimals: int(b.decimals, 0, 4, 'Decimal places'), mode: oneOf(b.mode, ['AUTO', 'MANUAL'], 'capture mode'),
        stabilityMs: int(b.stabilityMs, 0, 5000, 'Stability delay'), autoFill: oneOf(b.autoFill, ['GROSS', 'NET'], 'auto-fill field'), scaleName: text(b.scaleName, 60) || '', model: text(b.model, 60) || '',
      };
    },
  },
};
export const settingPage = (key) => SETTINGS[key]?.page;

export async function getSetting(key) {
  const s = SETTINGS[key];
  if (!s) notFound('Unknown setting');
  const row = await prisma.appSetting.findUnique({ where: { key } });
  // Stored values win; keys added later fall back to their defaults
  return { ...s.defaults, ...(row?.value || {}), updatedAt: row?.updatedAt || null };
}
export async function saveSetting(user, key, b) {
  const s = SETTINGS[key];
  if (!s) notFound('Unknown setting');
  const value = s.clean({ ...s.defaults, ...(b || {}) });
  await prisma.appSetting.upsert({ where: { key }, create: { key, value, updatedById: user.id }, update: { value, updatedById: user.id } });
  return getSetting(key);
}

// ── Masters ──────────────────────────────────────────────

export const LINKED_TYPES = { SALES: 'Sales', SALES_RETURN: 'Sales Return', PURCHASE: 'Purchase', PURCHASE_RETURN: 'Purchase Return', OLD_GOLD: 'Old Gold', RECEIPT: 'Receipt', PAYMENT: 'Payment', JOURNAL: 'Journal', CONTRA: 'Contra' };
const unique = async (model, name, id, what) => {
  if (await prisma[model].findFirst({ where: { name: { equals: name, mode: 'insensitive' }, ...(id && { NOT: { id } }) } })) bad(`${what} "${name}" already exists`);
};

const ENTITIES = {
  'transaction-types': {
    model: 'transactionType', page: 'sys-transaction-types', orderBy: [{ createdAt: 'asc' }],
    async clean(b, id) {
      const name = text(b.name, 60);
      if (!name) bad('Enter the transaction type name');
      await unique('transactionType', name, id, 'Transaction type');
      return { name, linkedType: oneOf(b.linkedType, Object.keys(LINKED_TYPES), 'linked type'), isActive: b.isActive !== false };
    },
    out: (r) => ({ id: r.id, name: r.name, linkedType: r.linkedType, linkedLabel: LINKED_TYPES[r.linkedType], isActive: r.isActive }),
    defaults: Object.entries(LINKED_TYPES).map(([linkedType, name]) => ({ name, linkedType })),
  },
  'purchase-types': {
    model: 'purchaseType', page: 'sys-purchase-types', orderBy: [{ createdAt: 'asc' }],
    async clean(b, id) {
      const name = text(b.name, 60);
      if (!name) bad('Enter the purchase type name');
      await unique('purchaseType', name, id, 'Purchase type');
      const prefix = text(b.prefix, 10)?.toUpperCase() || null;
      if (prefix && !/^[A-Z0-9/-]+$/.test(prefix)) bad('Prefix: letters, numbers, / and - only');
      return { name, nextNo: int(b.nextNo === '' || b.nextNo === undefined || b.nextNo === null ? 1 : b.nextNo, 0, 99999999, 'Document No.'), prefix, weightTx: !!b.weightTx, unfix: !!b.unfix, isActive: b.isActive !== false };
    },
    out: (r) => ({ id: r.id, name: r.name, nextNo: r.nextNo, prefix: r.prefix, weightTx: r.weightTx, unfix: r.unfix, isActive: r.isActive }),
  },
  'process-types': {
    model: 'processType', page: 'sys-process-types', orderBy: [{ name: 'asc' }],
    async clean(b, id) {
      const name = text(b.name, 60)?.toUpperCase();
      if (!name) bad('Enter the process name');
      await unique('processType', name, id, 'Process');
      return { name };
    },
    out: (r) => ({ id: r.id, name: r.name }),
    defaults: ['ACIDING', 'JOBWORK ISSUE', 'MELTING', 'REFINING'].map((name) => ({ name })),
  },
};
export const pageOf = (entity) => ENTITIES[entity]?.page;
const cfgOf = (entity) => ENTITIES[entity] || notFound(`Unknown master: ${entity}`);

export async function list(entity, q = {}) {
  const cfg = cfgOf(entity);
  const s = text(q.search, 60);
  const where = s ? { OR: [{ name: { contains: s, mode: 'insensitive' } }, ...(entity === 'purchase-types' ? [{ prefix: { contains: s.toUpperCase() } }] : []),
    ...(entity === 'transaction-types' ? Object.entries(LINKED_TYPES).filter(([, l]) => l.toLowerCase().includes(s.toLowerCase())).map(([k]) => ({ linkedType: k })) : [])] } : {};
  const rows = await prisma[cfg.model].findMany({ where, orderBy: cfg.orderBy, take: 500 });
  const total = await prisma[cfg.model].count();
  return { data: rows.map(cfg.out), total: rows.length, page: 1, pages: 1, summary: { total } };
}
export async function get(entity, id) {
  const cfg = cfgOf(entity);
  const r = await prisma[cfg.model].findUnique({ where: { id } });
  if (!r) notFound('Not found');
  return cfg.out(r);
}
export async function create(entity, b) {
  const cfg = cfgOf(entity);
  const r = await prisma[cfg.model].create({ data: await cfg.clean(b || {}) });
  return cfg.out(r);
}
export async function update(entity, id, b) {
  const cfg = cfgOf(entity);
  if (!(await prisma[cfg.model].findUnique({ where: { id } }))) notFound('Not found');
  const r = await prisma[cfg.model].update({ where: { id }, data: await cfg.clean(b || {}, id) });
  return cfg.out(r);
}
export async function setActive(entity, id, isActive) {
  const cfg = cfgOf(entity);
  if (entity === 'process-types') bad('Process types have no status');
  if (!(await prisma[cfg.model].findUnique({ where: { id } }))) notFound('Not found');
  return cfg.out(await prisma[cfg.model].update({ where: { id }, data: { isActive: !!isActive } }));
}
// Nothing references these lists yet, so they can be deleted
export async function remove(entity, id) {
  const cfg = cfgOf(entity);
  if (!(await prisma[cfg.model].findUnique({ where: { id } }))) notFound('Not found');
  await prisma[cfg.model].delete({ where: { id } });
  return { deleted: true };
}
/** Adds the usual entries that are missing (transaction and process types) */
export async function seed(entity) {
  const cfg = cfgOf(entity);
  if (!cfg.defaults) bad('Nothing to add for this master');
  let added = 0;
  for (const d of cfg.defaults) {
    if (await prisma[cfg.model].findFirst({ where: { name: { equals: d.name, mode: 'insensitive' } } })) continue;
    await prisma[cfg.model].create({ data: d });
    added++;
  }
  return { added };
}
