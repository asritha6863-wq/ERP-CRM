import { useState, useRef } from 'react';
import { X, Upload, FileSpreadsheet, Download, CheckCircle2, AlertTriangle } from 'lucide-react';
import api from '../../services/api.js';

const ACTION = {
  create: ['New', 'bg-emerald-50 text-emerald-700'],
  update: ['Update', 'bg-sky-50 text-sky-700'],
  error:  ['Error', 'bg-red-50 text-red-700'],
};

async function download(url, name) {
  const res = await api.get(url, { responseType: 'blob' });
  const href = URL.createObjectURL(res.data);
  const a = Object.assign(document.createElement('a'), { href, download: name });
  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(href);
}

/**
 * Import Hub for design models: template → choose file → preview → import.
 * Rows with a known design code update that model; other rows create new models. Rows with errors are skipped.
 */
export default function ModelImportHub({ onClose, onImported }) {
  const [file, setFile]       = useState(null);
  const [preview, setPreview] = useState(null);
  const [done, setDone]       = useState(null);
  const [busy, setBusy]       = useState('');
  const [error, setError]     = useState('');
  const [onlyErrors, setOnlyErrors] = useState(false);
  const inputRef = useRef(null);

  const send = async (commit) => {
    const fd = new FormData();
    fd.append('file', file);
    const { data } = await api.post(`/design-models/import${commit ? '?commit=true' : ''}`, fd, {
      headers: { 'Content-Type': 'multipart/form-data' }, timeout: 5 * 60 * 1000,
    });
    return data;
  };

  const choose = async (f) => {
    if (!f) return;
    if (!/\.(xlsx|xls|csv)$/i.test(f.name)) return setError('Choose an .xlsx, .xls or .csv file');
    if (f.size > 10 * 1024 * 1024) return setError('File is larger than 10 MB');
    setFile(f); setPreview(null); setDone(null); setError('');
  };

  const runPreview = async () => {
    setBusy('preview'); setError('');
    try { setPreview(await send(false)); } catch (err) { setError(err.response?.data?.error || 'Could not read the file'); } finally { setBusy(''); }
  };

  const runImport = async () => {
    setBusy('import'); setError('');
    try { const r = await send(true); setDone(r); onImported(); } catch (err) { setError(err.response?.data?.error || 'Import failed'); } finally { setBusy(''); }
  };

  const result = done || preview;
  const rows = result ? (onlyErrors ? result.rows.filter((r) => r.action === 'error') : result.rows) : [];
  const good = result ? result.created + result.updated : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-2 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[calc(100dvh-1rem)] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <div>
            <h2 className="text-lg font-bold text-gray-900">Import Hub · Models</h2>
            <p className="text-xs text-gray-500">Add or update many models from an Excel or CSV file</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-full text-gray-400 hover:bg-gray-100" aria-label="Close"><X className="w-5 h-5" /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {/* How it works */}
          <ol className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
            {[
              ['1', 'Get the template', 'Same columns as Export CSV. Names must match your masters.'],
              ['2', 'Fill it in', 'Leave Design Code empty for new models. A known code updates that model.'],
              ['3', 'Check, then import', 'Rows with problems are listed and skipped.'],
            ].map(([n, t, d]) => (
              <li key={n} className="rounded-xl border border-gray-100 bg-gray-50 p-3">
                <p className="font-semibold text-gray-900"><span className="text-brand-600 mr-1">{n}.</span>{t}</p>
                <p className="text-xs text-gray-500 mt-1">{d}</p>
              </li>
            ))}
          </ol>

          <div className="flex flex-wrap gap-2">
            <button onClick={() => download('/design-models/import-template.csv', 'model-import-template.csv').catch(() => setError('Could not download the template'))}
              className="flex items-center gap-2 h-10 px-4 rounded-xl border border-gray-200 text-sm text-gray-700 hover:bg-gray-50">
              <Download className="w-4 h-4" /> Download template
            </button>
            <input ref={inputRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ''; }} />
            <button onClick={() => inputRef.current?.click()}
              className="flex items-center gap-2 h-10 px-4 rounded-xl border-2 border-dashed border-brand-200 text-sm font-medium text-brand-700 hover:bg-brand-50">
              <FileSpreadsheet className="w-4 h-4" /> {file ? 'Choose another file' : 'Choose file'}
            </button>
            {file && <span className="self-center text-sm text-gray-600 truncate max-w-[16rem]">{file.name}</span>}
          </div>

          <p className="text-[11px] text-gray-400">
            Lists (Linked Sizes, Allowed Branches, Linked Products by product code) use “; ” between names.
            Touch Rates look like <span className="font-mono">18K=14/0/0; 22K=10/50/0</span> (MC % / MC per gram / piece rate).
            Images and stones are not imported; add them in the form.
          </p>

          {error && <div className="rounded-xl border border-red-200 bg-red-50 text-red-700 text-sm px-4 py-2.5">{error}</div>}

          {done && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-sm px-4 py-3">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <span>Imported: {done.created} new, {done.updated} updated{done.failed ? `, ${done.failed} skipped because of errors` : ''}.</span>
            </div>
          )}

          {result && (
            <>
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex gap-2 text-xs font-semibold">
                  <span className="rounded-full bg-emerald-50 text-emerald-700 px-3 py-1">{result.created} new</span>
                  <span className="rounded-full bg-sky-50 text-sky-700 px-3 py-1">{result.updated} update</span>
                  <span className="rounded-full bg-red-50 text-red-700 px-3 py-1">{result.failed} with errors</span>
                </div>
                {result.failed > 0 && (
                  <label className="flex items-center gap-2 text-xs text-gray-600">
                    <input type="checkbox" checked={onlyErrors} onChange={(e) => setOnlyErrors(e.target.checked)} /> Show only errors
                  </label>
                )}
              </div>
              <div className="rounded-xl border border-gray-100 overflow-hidden">
                <div className="max-h-72 overflow-y-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 sticky top-0">
                      <tr className="text-left text-[11px] uppercase tracking-wide text-gray-500">
                        <th className="px-3 py-2">Row</th><th className="px-3 py-2">Design Code</th><th className="px-3 py-2">Model</th><th className="px-3 py-2">Result</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {rows.map((r) => (
                        <tr key={r.row} className="align-top">
                          <td className="px-3 py-2 text-gray-500">{r.row}</td>
                          <td className="px-3 py-2 font-mono text-xs">{r.designCode}</td>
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
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 px-6 py-4 border-t border-gray-100">
          <button onClick={onClose} className="px-5 h-10 rounded-xl border border-gray-200 text-sm text-gray-600 hover:bg-gray-50">{done ? 'Close' : 'Cancel'}</button>
          <div className="flex gap-2">
            {!done && (
              <button onClick={runPreview} disabled={!file || !!busy}
                className="flex items-center gap-2 px-5 h-10 rounded-xl border-2 border-brand-500 text-brand-600 text-sm font-semibold hover:bg-brand-50 disabled:opacity-50">
                <AlertTriangle className="w-4 h-4" /> {busy === 'preview' ? 'Checking…' : preview ? 'Check again' : 'Check file'}
              </button>
            )}
            {preview && !done && (
              <button onClick={runImport} disabled={!good || !!busy}
                className="flex items-center gap-2 px-5 h-10 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold disabled:opacity-50">
                <Upload className="w-4 h-4" /> {busy === 'import' ? 'Importing…' : `Import ${good} row${good === 1 ? '' : 's'}`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
