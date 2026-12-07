import { useState, useEffect } from 'react';
import { DatabaseBackup, FileSpreadsheet, FileJson, ShieldCheck } from 'lucide-react';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';

// Saves a blob response as a file, using the server's filename when given
function saveBlob(res, fallback) {
  const cd   = res.headers['content-disposition'] || '';
  const name = /filename="([^"]+)"/.exec(cd)?.[1] || fallback;
  const url  = URL.createObjectURL(res.data);
  const a    = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function BackupPage() {
  const { user } = useAuth();
  const [summary, setSummary] = useState(null);
  const [busy, setBusy]       = useState('');   // 'xlsx' | 'json' while downloading
  const [error, setError]     = useState('');
  const [done, setDone]       = useState('');

  useEffect(() => {
    if (user?.role !== 'ADMIN') return;
    api.get('/backup/summary')
      .then((r) => setSummary(r.data))
      .catch((err) => setError(err.response?.data?.error || 'Could not load backup details'));
  }, [user]);

  const download = async (format) => {
    setBusy(format); setError(''); setDone('');
    try {
      const res = await api.get('/backup', { params: { format }, responseType: 'blob', timeout: 5 * 60 * 1000 });
      saveBlob(res, `crm-backup.${format}`);
      setDone(`Backup downloaded (${format === 'json' ? 'JSON' : 'Excel'}). Keep it somewhere safe; it contains customer data.`);
    } catch (err) {
      // Error bodies arrive as a Blob because of responseType
      let msg = 'Backup failed';
      try { msg = JSON.parse(await err.response?.data?.text())?.error || msg; } catch {}
      setError(msg);
    } finally { setBusy(''); }
  };

  if (user?.role !== 'ADMIN') {
    return <div className="p-6 text-sm text-gray-500">Only administrators can download backups.</div>;
  }

  return (
    <div className="p-6 space-y-5 max-w-3xl">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-brand-600 flex items-center justify-center shrink-0">
          <DatabaseBackup className="w-5 h-5 text-white" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-gray-900">Data Backup</h1>
          <p className="text-xs text-gray-400 mt-0.5">Download a copy of all CRM data</p>
        </div>
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 text-red-700 text-sm px-4 py-3">{error}</div>}
      {done  && <div className="rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-sm px-4 py-3">{done}</div>}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <button onClick={() => download('xlsx')} disabled={!!busy}
          className="text-left bg-white border border-gray-200 rounded-xl p-5 hover:border-brand-300 hover:shadow-sm transition disabled:opacity-60">
          <FileSpreadsheet className="w-6 h-6 text-emerald-600 mb-3" />
          <p className="font-semibold text-gray-900">{busy === 'xlsx' ? 'Preparing…' : 'Download Excel'}</p>
          <p className="text-xs text-gray-500 mt-1">One sheet per table. Easy to open and read.</p>
        </button>
        <button onClick={() => download('json')} disabled={!!busy}
          className="text-left bg-white border border-gray-200 rounded-xl p-5 hover:border-brand-300 hover:shadow-sm transition disabled:opacity-60">
          <FileJson className="w-6 h-6 text-indigo-600 mb-3" />
          <p className="font-semibold text-gray-900">{busy === 'json' ? 'Preparing…' : 'Download JSON'}</p>
          <p className="text-xs text-gray-500 mt-1">Complete, exact copy. Best for restoring data later.</p>
        </button>
      </div>

      <div className="bg-white border border-gray-200 rounded-xl p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-gray-800">What is included</h3>
          {summary && <span className="text-xs text-gray-500">{summary.tables} tables · {summary.rows.toLocaleString('en-IN')} rows</span>}
        </div>
        {!summary && !error && <p className="text-sm text-gray-400">Loading…</p>}
        {summary && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-1.5 text-sm">
            {Object.entries(summary.counts).map(([name, n]) => (
              <div key={name} className="flex justify-between gap-2 border-b border-gray-50 py-1">
                <span className="text-gray-600 truncate">{name}</span>
                <span className="font-mono text-gray-900">{n.toLocaleString('en-IN')}</span>
              </div>
            ))}
          </div>
        )}
        <p className="flex items-start gap-2 text-xs text-gray-500 mt-4">
          <ShieldCheck className="w-4 h-4 text-gray-400 shrink-0" />
          User passwords are never included. Each download is logged on the server.
        </p>
      </div>
    </div>
  );
}
