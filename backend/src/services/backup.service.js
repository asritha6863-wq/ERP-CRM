import XLSX from 'xlsx';
import prisma from '../utils/prisma.js';

// Columns that must never leave the server, by table
const REDACT = { User: ['password'] };

// Every table in the current schema, read straight from the database catalogue.
// This also picks up Prisma's hidden many-to-many tables (e.g. "_LeadToTag").
async function listTables() {
  const rows = await prisma.$queryRaw`
    SELECT table_name AS name
    FROM information_schema.tables
    WHERE table_schema = current_schema()
      AND table_type = 'BASE TABLE'
      AND table_name <> '_prisma_migrations'
    ORDER BY table_name`;
  return rows.map((r) => r.name);
}

// JSON-safe copy of a value: BigInt → number/string, Decimal → number, Date → ISO string
function plain(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'bigint') return Number.isSafeInteger(Number(v)) ? Number(v) : v.toString();
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object' && typeof v.toNumber === 'function') return v.toNumber();
  if (Buffer.isBuffer(v)) return v.toString('base64');
  return v;
}

// Reads every table. Returns { createdAt, tables: { name: rows[] }, counts: { name: n } }
export async function collectBackup() {
  const names  = await listTables();
  const tables = {};
  const counts = {};
  for (const name of names) {
    // Table names come from the database catalogue, not from the user; quotes are still escaped.
    const rows = await prisma.$queryRawUnsafe(`SELECT * FROM "${name.replace(/"/g, '""')}"`);
    const hidden = REDACT[name] || [];
    tables[name] = rows.map((row) => {
      const out = {};
      for (const [k, v] of Object.entries(row)) out[k] = hidden.includes(k) ? '[removed]' : plain(v);
      return out;
    });
    counts[name] = rows.length;
  }
  return { createdAt: new Date().toISOString(), tables, counts };
}

// Summary for the backup page: table names and row counts, no data
export async function backupSummary() {
  const names = await listTables();
  const counts = {};
  for (const name of names) {
    const [r] = await prisma.$queryRawUnsafe(`SELECT COUNT(*)::int AS n FROM "${name.replace(/"/g, '""')}"`);
    counts[name] = r.n;
  }
  return { tables: names.length, rows: Object.values(counts).reduce((s, n) => s + n, 0), counts };
}

const CELL_LIMIT = 32000; // Excel refuses cells longer than 32,767 characters

// Excel workbook: an "Info" sheet plus one sheet per table
export function toWorkbookBuffer(backup) {
  const wb = XLSX.utils.book_new();
  const info = [
    ['Backup created', backup.createdAt],
    ['Note', 'User passwords are not included.'],
    [],
    ['Table', 'Rows'],
    ...Object.entries(backup.counts),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(info), 'Info');

  const used = new Set(['Info']);
  for (const [name, rows] of Object.entries(backup.tables)) {
    // Sheet names: max 31 chars, unique, no []:*?/\
    let sheet = name.replace(/[[\]:*?/\\]/g, '').slice(0, 31) || 'Sheet';
    for (let i = 2; used.has(sheet); i++) sheet = `${sheet.slice(0, 28)}_${i}`;
    used.add(sheet);

    const safe = rows.map((r) => {
      const o = {};
      for (const [k, v] of Object.entries(r)) {
        const val = v !== null && typeof v === 'object' ? JSON.stringify(v) : v;
        o[k] = typeof val === 'string' && val.length > CELL_LIMIT ? `${val.slice(0, CELL_LIMIT)}…[cut]` : val;
      }
      return o;
    });
    XLSX.utils.book_append_sheet(wb, safe.length ? XLSX.utils.json_to_sheet(safe) : XLSX.utils.aoa_to_sheet([['(no rows)']]), sheet);
  }
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}
