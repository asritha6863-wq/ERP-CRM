import { useState, useRef } from 'react';
import * as XLSX from 'xlsx';
import { X, FileSpreadsheet, Upload, CheckCircle2, Download } from 'lucide-react';
import api from '../../services/api.js';

const ACTION = {
  create: ['New', 'bg-emerald-50 text-emerald-700'],
  update: ['Update', 'bg-sky-50 text-sky-700'],
  error:  ['Error', 'bg-red-50 text-red-700'],
};

// Spreadsheet header → field. Headers are matched ignoring case, spaces and punctuation.
const HEADER_TO_FIELD = {
  name: 'name', categoryname: 'name',
  unittype: 'unitType', defaultunittype: 'unitType', unit: 'unitType',
  defaultlabel: 'labelDesign', labeldesign: 'labelDesign', defaultlabeldesign: 'labelDesign',
  allowedbranches: 'allowedBranches', branches: 'allowedBranches',
};
const norm = (h) => String(h).toLowerCase().replace(/[^a-z]/g, '');

/**
 * CSV / Excel import for a product master: choose file → check → import.
 * Rows are matched to existing entries by name; matches are updated, others created.
 * Props: config (screen config), columns ([[header, example]]), onClose, onImported
 */
export default function MasterImportDialog({ config, columns, onClose, onImported }) {
  const [rows, setRows] = useState(null);
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState(null);
  const [done, setDone] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const inputRef = useRef(null);

  const template = () => {
    const ws = XLSX.utils.aoa_to_sheet([columns.map(([h]) => h), columns.map(([, ex]) => ex)]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template');
    XLSX.writeFile(wb, `${config.entity}-template.csv`, { bookType: 'csv' });
  };

  const choose = async (f) => {
    if (!f) return;
    setError(''); setPreview(null); setDone(null);
    if (!/\.(xlsx|xls|csv)$/i.test(f.name)) return setError('Choose an .xlsx, .xls or .csv file');
    if (f.size > 5 * 1024 * 1024) return setError('File is larger than 5 MB');
    try {
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
      const raw = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
      const mapped = raw.map((r) => Object.fromEntries(Object.entries(r)
        .map(([k, v]) => [HEADER_TO_FIELD[norm(k)], String(v).trim()]).filter(([k]) => k)));
      if (!mapped.some((r) => r.name)) return setError(`No "${columns[0][0]}" column found. Download the template to see the expected columns.`);
      setRows(mapped); setFileName(f.name);
    } catch { setError('Could not read that file'); }
  };

  const send = (commit) => api.post(`/masters/${config.entity}/import-rows${commit ? '?commit=true' : ''}`, { rows }).then((r) => r.data);

  const check = async () => {
    setBusy('check'); setError('');
    try { setPreview(await send(false)); } catch (err) { setError(err.response?.data?.error || 'Could not check the file'); } finally { setBusy(''); }
  };
  const run = async () => {
    setBusy('import'); setError('');
    try { setDone(await send(true)); onImported(); } catch (err) { setError(err.response?.data?.error || 'Import failed'); } finally { setBusy(''); }
  };

  const result = done || preview;
  const good = result ? result.created + result.updated : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-2 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[calc(100dvh-1rem)] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 bg-gray-50 border-b border-gray-100">
          <div>
            <h2 className="text-lg font-bold text-gray-900">Import {config.plural || `${config.singular.toLowerCase()}s`}</h2>
            <p className="text-xs text-gray-500">Existing names are updated; new names are added. Nothing is saved until you press Import.</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-full text-gray-400 hover:bg-gray-100" aria-label="Close"><X className="w-5 h-5" /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          <div className="flex flex-wrap gap-2 items-center">
            <button onClick={template} className="flex items-center gap-2 h-10 px-4 rounded-xl border border-gray-200 text-sm text-gray-700 hover:bg-gray-50">
              <Download className="w-4 h-4" /> Download template
            </button>
            <input ref={inputRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ''; }} />
            <button onClick={() => inputRef.current?.click()}
              className="flex items-center gap-2 h-10 px-4 rounded-xl border-2 border-dashed border-gray-300 text-sm font-medium text-gray-700 hover:bg-gray-50">
              <FileSpreadsheet className="w-4 h-4" /> {fileName ? 'Choose another file' : 'Choose file'}
            </button>
            {fileName && <span className="text-sm text-gray-600">{fileName} · {rows?.length || 0} rows</span>}
          </div>
          <p className="text-[11px] text-gray-400">
            Columns: {columns.map(([h]) => h).join(', ')}. Separate several branches with “; ”.
          </p>

          {error && <div className="rounded-xl border border-red-200 bg-red-50 text-red-700 text-sm px-4 py-2.5">{error}</div>}
          {done && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-sm px-4 py-3">
              <CheckCircle2 className="w-5 h-5 shrink-0" /> Imported: {done.created} new, {done.updated} updated{done.failed ? `, ${done.failed} skipped` : ''}.
            </div>
          )}

          {result && (
            <>
              <div className="flex gap-2 text-xs font-semibold">
                <span className="rounded-full bg-emerald-50 text-emerald-700 px-3 py-1">{result.created} new</span>
                <span className="rounded-full bg-sky-50 text-sky-700 px-3 py-1">{result.updated} update</span>
                <span className="rounded-full bg-red-50 text-red-700 px-3 py-1">{result.failed} with errors</span>
              </div>
              <div className="rounded-xl border border-gray-100 max-h-64 overflow-y-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 sticky top-0">
                    <tr className="text-left text-[11px] uppercase tracking-wide text-gray-500">
                      <th className="px-3 py-2">Row</th><th className="px-3 py-2">Name</th><th className="px-3 py-2">Result</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {result.rows.map((r) => (
                      <tr key={r.row} className="align-top">
                        <td className="px-3 py-2 text-gray-500">{r.row}</td>
                        <td className="px-3 py-2">{r.name || <span className="text-gray-300">—</span>}</td>
                        <td className="px-3 py-2">
                          <span className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${ACTION[r.action][1]}`}>{ACTION[r.action][0]}</span>
                          {r.errors.map((e, i) => <p key={i} className="text-xs text-red-600 mt-1">{e}</p>)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 px-6 py-4 border-t border-gray-100">
          <button onClick={onClose} className="px-5 h-10 rounded-xl border border-gray-200 text-sm text-gray-600 hover:bg-gray-50">{done ? 'Close' : 'Cancel'}</button>
          {!done && (
            <div className="flex gap-2">
              <button onClick={check} disabled={!rows || !!busy}
                className="px-5 h-10 rounded-xl border-2 border-gray-900 text-gray-900 text-sm font-semibold hover:bg-gray-50 disabled:opacity-40">
                {busy === 'check' ? 'Checking…' : preview ? 'Check again' : 'Check file'}
              </button>
              {preview && (
                <button onClick={run} disabled={!good || !!busy}
                  className="flex items-center gap-2 px-5 h-10 rounded-xl bg-gray-900 hover:bg-black text-white text-sm font-semibold disabled:opacity-40">
                  <Upload className="w-4 h-4" /> {busy === 'import' ? 'Importing…' : `Import ${good} row${good === 1 ? '' : 's'}`}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
