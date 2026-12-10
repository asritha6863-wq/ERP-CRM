import prisma from '../utils/prisma.js';
import { toPaise, toMilli, paiseToString, milliToString, dbToPaise } from './finance/money.js';

/**
 * Master → Stones & Materials. Stone Attributes are the option lists used to grade stones (one row per value);
 * Stone Master holds each stone with its type, branch, default rate, carat range and grading attributes.
 */

const bad = (message) => { throw { statusCode: 400, message }; };
const notFound = (message) => { throw { statusCode: 404, message }; };
const text = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);

/** Attribute kinds and the Stone column that points at each */
export const KINDS = {
  TYPE: 'typeId', SHAPE: 'shapeId', COLOR: 'colorId', CLARITY: 'clarityId', CARAT: 'caratId', CUT: 'cutId',
  POLISH: 'polishId', SYMMETRY: 'symmetryId', FLUORESCENCE: 'fluorescenceId', LUSTER: 'lusterId', MILKY: 'milkyId',
  TABLE: 'tableId', DEPTH: 'depthId', GIRDLE: 'girdleId', CULET: 'culetId', SIEVE_SIZE: 'sieveSizeId',
  COLOR_SHADE: 'colorShadeId', SYMBOL: 'symbolId',
};
const FIELD_KIND = Object.fromEntries(Object.entries(KINDS).map(([k, f]) => [f, k]));
const GRADING = Object.values(KINDS).filter((f) => f !== 'typeId');

// ── Attributes ───────────────────────────────────────────

export async function listAttributes(q = {}) {
  const where = q.kind ? { kind: q.kind } : {};
  const rows = await prisma.stoneAttribute.findMany({ where, orderBy: [{ kind: 'asc' }, { name: 'asc' }] });
  const used = await usageOf(rows);
  return rows.map((r) => ({ id: r.id, kind: r.kind, name: r.name, stones: used.get(r.id) || 0 }));
}
async function usageOf(rows) {
  const out = new Map();
  const byField = new Map();
  for (const r of rows) { const f = KINDS[r.kind]; if (f) byField.set(f, [...(byField.get(f) || []), r.id]); }
  await Promise.all([...byField].map(async ([f, ids]) => {
    const g = await prisma.stone.groupBy({ by: [f], where: { [f]: { in: ids } }, _count: { _all: true } });
    for (const x of g) out.set(x[f], x._count._all);
  }));
  return out;
}
export async function addAttribute(b) {
  if (!KINDS[b.kind]) bad('Unknown attribute type');
  const name = text(b.name, 60)?.toUpperCase();
  if (!name) bad('Enter a value');
  const dup = await prisma.stoneAttribute.findFirst({ where: { kind: b.kind, name: { equals: name, mode: 'insensitive' } } });
  if (dup) bad(`"${name}" is already in the list`);
  const r = await prisma.stoneAttribute.create({ data: { kind: b.kind, name } });
  return { id: r.id, kind: r.kind, name: r.name, stones: 0 };
}
export async function deleteAttribute(id) {
  const a = await prisma.stoneAttribute.findUnique({ where: { id } });
  if (!a) notFound('Value not found');
  const n = await prisma.stone.count({ where: { [KINDS[a.kind]]: id } });
  if (n) bad(`"${a.name}" is used by ${n} stone${n === 1 ? '' : 's'}; change those stones first`);
  await prisma.stoneAttribute.delete({ where: { id } });
  return { deleted: true };
}

// ── Stones ───────────────────────────────────────────────

/** Validates a stone body; attribute ids must be of the right kind */
async function clean(b, id) {
  const name = text(b.name, 100)?.toUpperCase();
  if (!name) bad('Enter the stone name');
  if (!b.typeId) bad('Choose the stone type');
  const data = { name, typeId: b.typeId, branchId: b.branchId || null, description: text(b.description, 500), isActive: b.isActive !== false };
  data.defaultRate = paiseToString(toPaise(b.defaultRate ?? 0, 'Default rate'));
  const cf = b.caratFrom === undefined || b.caratFrom === '' || b.caratFrom === null ? null : toMilli(b.caratFrom, 'Carat from');
  const ct = b.caratTo === undefined || b.caratTo === '' || b.caratTo === null ? null : toMilli(b.caratTo, 'Carat to');
  if (cf !== null && ct !== null && ct < cf) bad('Carat To cannot be less than Carat From');
  data.caratFrom = cf === null ? null : milliToString(cf);
  data.caratTo = ct === null ? null : milliToString(ct);
  for (const f of GRADING) data[f] = b[f] || null;
  const ids = [data.typeId, ...GRADING.map((f) => data[f])].filter(Boolean);
  const attrs = await prisma.stoneAttribute.findMany({ where: { id: { in: ids } }, select: { id: true, kind: true } });
  const am = new Map(attrs.map((a) => [a.id, a.kind]));
  for (const f of ['typeId', ...GRADING]) {
    if (data[f] && am.get(data[f]) !== FIELD_KIND[f]) bad(`The ${FIELD_KIND[f].toLowerCase().replace('_', ' ')} chosen was not found`);
  }
  if (data.branchId && !(await prisma.branch.count({ where: { id: data.branchId } }))) bad('Branch not found');
  const dup = await prisma.stone.findFirst({ where: { name: { equals: name, mode: 'insensitive' }, typeId: data.typeId, branchId: data.branchId, ...(id && { NOT: { id } }) }, select: { id: true } });
  if (dup) bad(`${name} already exists for this type and branch`);
  return data;
}
export async function createStone(user, b) {
  const s = await prisma.stone.create({ data: { ...(await clean(b)), createdById: user.id } });
  return getStone(s.id);
}
export async function updateStone(id, b) {
  if (!(await prisma.stone.count({ where: { id } }))) notFound('Stone not found');
  await prisma.stone.update({ where: { id }, data: await clean(b, id) });
  return getStone(id);
}
export async function deleteStone(id) {
  if (!(await prisma.stone.count({ where: { id } }))) notFound('Stone not found');
  await prisma.stone.delete({ where: { id } });
  return { deleted: true };
}

async function out(rows) {
  const ids = [...new Set(rows.flatMap((r) => ['typeId', ...GRADING].map((f) => r[f])).filter(Boolean))];
  const [attrs, branches] = await Promise.all([
    ids.length ? prisma.stoneAttribute.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [],
    prisma.branch.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.branchId).filter(Boolean))] } }, select: { id: true, name: true } }),
  ]);
  const an = new Map(attrs.map((a) => [a.id, a.name])), bn = new Map(branches.map((b) => [b.id, b.name]));
  return rows.map((r) => ({
    id: r.id, name: r.name, typeId: r.typeId, type: an.get(r.typeId) || '—', branchId: r.branchId, branch: r.branchId ? bn.get(r.branchId) || '—' : 'Global',
    defaultRate: dbToPaise(r.defaultRate) / 100, caratFrom: r.caratFrom === null ? null : Number(r.caratFrom), caratTo: r.caratTo === null ? null : Number(r.caratTo),
    description: r.description, isActive: r.isActive, createdAt: r.createdAt,
    ...Object.fromEntries(GRADING.map((f) => [f, r[f]])),
    attributes: GRADING.filter((f) => r[f]).map((f) => ({ kind: FIELD_KIND[f], name: an.get(r[f]) || '—' })),
  }));
}
export async function getStone(id) {
  const r = await prisma.stone.findUnique({ where: { id } });
  if (!r) notFound('Stone not found');
  return (await out([r]))[0];
}
/** Query: { search?, branchId? ('GLOBAL' = no branch), typeId?, cutId?, colorId?, clarityId?, shapeId?, sieveSizeId?, page?, limit? } */
export async function listStones(q = {}) {
  const take = Math.min(q.export === 'true' ? 5000 : 100, Math.max(1, +q.limit || 50));
  const page = Math.max(1, +q.page || 1);
  const s = text(q.search, 60);
  const and = [];
  if (s) {
    const types = await prisma.stoneAttribute.findMany({ where: { kind: 'TYPE', name: { contains: s, mode: 'insensitive' } }, select: { id: true } });
    and.push({ OR: [{ name: { contains: s, mode: 'insensitive' } }, { typeId: { in: types.map((t) => t.id) } }] });
  }
  if (q.branchId) and.push({ branchId: q.branchId === 'GLOBAL' ? null : q.branchId });
  for (const f of ['typeId', 'cutId', 'colorId', 'clarityId', 'shapeId', 'sieveSizeId']) if (q[f]) and.push({ [f]: q[f] });
  const where = and.length ? { AND: and } : {};
  const [total, rows] = await Promise.all([
    prisma.stone.count({ where }),
    prisma.stone.findMany({ where, orderBy: [{ name: 'asc' }, { createdAt: 'asc' }], skip: (page - 1) * take, take }),
  ]);
  return { data: await out(rows), total, page, pages: Math.max(1, Math.ceil(total / take)) };
}

/**
 * Import Hub: rows from a spreadsheet, matched by name: { name, type, branch?, rate?, caratFrom?, caratTo?, description?, cut?, shape?, color?, … }.
 * commit=false checks every row and reports problems; commit=true creates the valid rows.
 */
export async function importStones(user, rows, commit) {
  if (!Array.isArray(rows) || !rows.length) bad('The file has no rows');
  if (rows.length > 2000) bad('At most 2,000 rows at a time');
  const [attrs, branches] = await Promise.all([prisma.stoneAttribute.findMany(), prisma.branch.findMany({ select: { id: true, name: true } })]);
  const attr = (kind, name) => attrs.find((a) => a.kind === kind && a.name.toLowerCase() === String(name).trim().toLowerCase());
  const COLS = { cut: 'CUT', shape: 'SHAPE', color: 'COLOR', colorShade: 'COLOR_SHADE', clarity: 'CLARITY', carat: 'CARAT', polish: 'POLISH', symmetry: 'SYMMETRY',
    fluorescence: 'FLUORESCENCE', table: 'TABLE', depth: 'DEPTH', milky: 'MILKY', luster: 'LUSTER', girdle: 'GIRDLE', culet: 'CULET', symbol: 'SYMBOL', sieveSize: 'SIEVE_SIZE' };
  const results = [];
  let created = 0;
  for (const [i, r] of rows.entries()) {
    const row = i + 2; // spreadsheet row (after the header)
    try {
      const type = attr('TYPE', r.type || '');
      if (!type) bad(`type "${r.type || ''}" is not in Stone Attributes`);
      let branchId = null;
      if (r.branch && !/^global$/i.test(String(r.branch).trim())) {
        const b = branches.find((x) => x.name.toLowerCase() === String(r.branch).trim().toLowerCase());
        if (!b) bad(`branch "${r.branch}" not found`);
        branchId = b.id;
      }
      const body = { name: r.name, typeId: type.id, branchId, defaultRate: r.rate ?? r.defaultRate ?? 0, caratFrom: r.caratFrom, caratTo: r.caratTo, description: r.description };
      for (const [col, kind] of Object.entries(COLS)) {
        if (r[col] === undefined || r[col] === null || String(r[col]).trim() === '') continue;
        const a = attr(kind, r[col]);
        if (!a) bad(`${col} "${r[col]}" is not in Stone Attributes`);
        body[KINDS[kind]] = a.id;
      }
      const data = await clean(body);
      if (commit) { await prisma.stone.create({ data: { ...data, createdById: user.id } }); created++; }
      results.push({ row, name: data.name, ok: true });
    } catch (e) {
      if (!e.statusCode) throw e;
      results.push({ row, name: r.name || '', ok: false, error: e.message });
    }
  }
  return { total: rows.length, valid: results.filter((x) => x.ok).length, created, errors: results.filter((x) => !x.ok) };
}
