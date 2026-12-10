import { useState, useEffect, useRef } from 'react';
import { FileText, RotateCcw, Save, SlidersHorizontal, Loader2, Layers, Workflow, ListChecks, Activity, Zap, Wifi, Terminal, Cpu, Info, Settings2 } from 'lucide-react';
import api from '../../services/api.js';
import { Alert } from '../finance/financeUi.jsx';
import { errText, IN, LB, PageHead, SCALE_DEFAULTS, readScaleLine } from '../inventory/skuKit.jsx';
import { INVOICE_DEFAULTS, forgetInvoiceSettings } from '../sales/salesKit.jsx';
import { ConfigMaster } from './FinanceRatePages.jsx';

// Master → System Configuration (backend /api/sysconfig)

const Chip = ({ children, tone = 'bg-gray-100 text-gray-700 border-gray-200' }) => <span className={`inline-block whitespace-nowrap rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${tone}`}>{children}</span>;
const Status = ({ on }) => <Chip tone={on ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-gray-100 text-gray-500 border-gray-200'}>{on ? 'Active' : 'Inactive'}</Chip>;
const Toggle = ({ on, onChange, label }) => (
  <button type="button" onClick={() => onChange(!on)} role="switch" aria-checked={on} aria-label={label} className={`relative w-11 h-6 rounded-full shrink-0 transition-colors ${on ? 'bg-gray-900' : 'bg-gray-200'}`}>
    <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${on ? 'translate-x-5' : ''}`} />
  </button>
);
const Card = ({ icon: Icon, title, children, right }) => (
  <div className="bg-white rounded-2xl shadow-soft p-5"><div className="mb-4 flex items-center justify-between"><p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-800"><Icon className="w-4 h-4 text-brand-500" /> {title}</p>{right}</div>{children}</div>
);

// ── Invoice Settings ─────────────────────────────────────

const PAGE_SIZES = [['A4', 'A4 (Full page)'], ['A5', 'A5 (Half A4)'], ['THERMAL_80', 'Thermal 80 mm roll']];

export function InvoiceSettingsPage() {
  const [tab, setTab] = useState('invoice.sales');
  const [f, setF] = useState(null);
  const [saved, setSaved] = useState(null);
  const [company, setCompany] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => { setF(null); api.get(`/sysconfig/settings/${tab}`).then((r) => { setF(r.data); setSaved(r.data); }).catch((e) => { setMsg({ tone: 'red', text: errText(e, 'Could not load') }); setF(INVOICE_DEFAULTS[tab]); }); }, [tab, reload]);
  useEffect(() => { api.get('/org/companies', { params: { limit: 1 } }).then((r) => setCompany(r.data.data?.[0] || null)).catch(() => {}); }, []);
  const set = (k) => (e) => { setF((x) => ({ ...x, [k]: e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e })); setMsg(null); };
  const dirty = f && saved && JSON.stringify({ ...f, updatedAt: 0 }) !== JSON.stringify({ ...saved, updatedAt: 0 });
  const save = async () => {
    setBusy(true); setMsg(null);
    try { const { data } = await api.put(`/sysconfig/settings/${tab}`, f); setF(data); setSaved(data); forgetInvoiceSettings(); setMsg({ tone: 'green', text: 'Settings saved. New prints use them.' }); }
    catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not save') }); } finally { setBusy(false); }
  };
  const sales = tab === 'invoice.sales';
  const w = f?.pageSize === 'THERMAL_80' ? 'w-56' : f?.pageSize === 'A5' ? 'w-72' : 'w-80';
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={FileText} title="Invoice Customization" badge="Templates" subtitle="Headers, footers, terms, branding and page size for printed invoices and credit notes" onRefresh={() => setReload((n) => n + 1)}>
        <button onClick={save} disabled={busy || !dirty} className="flex items-center gap-1.5 h-10 px-5 rounded-full bg-gray-900 text-white text-xs font-bold uppercase disabled:opacity-40">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save Settings</button>
      </PageHead>
      <div className="inline-flex rounded-full border border-gray-200 bg-white p-1">{[['invoice.sales', 'Sales Invoice Template', FileText], ['invoice.creditNote', 'Return / Credit Note Template', RotateCcw]].map(([v, l, I]) => (
        <button key={v} onClick={() => { if (!dirty || window.confirm('Discard unsaved changes?')) setTab(v); }} aria-pressed={tab === v} className={`flex items-center gap-1.5 h-9 px-4 rounded-full text-xs font-semibold ${tab === v ? 'bg-gray-900 text-white' : 'text-gray-600'}`}><I className="w-3.5 h-3.5" /> {l}</button>))}</div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      {!f ? <p className="text-sm text-gray-400">Loading…</p> : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
          <Card icon={SlidersHorizontal} title={sales ? 'Sales Invoice Configuration' : 'Credit Note Configuration'} right={<Chip tone={sales ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-rose-50 text-rose-700 border-rose-200'}>{sales ? 'Sales' : 'Returns'}</Chip>}>
            <div className="space-y-4">
              <label className="flex items-center justify-between gap-3 rounded-xl border border-gray-100 bg-gray-50 p-3 cursor-pointer"><span><b className="block text-sm text-gray-900">Show Brand Logo</b><span className="text-[11px] text-gray-500">Prints the company logo (Company Profile) in the header</span></span>
                <input type="checkbox" checked={f.showLogo} onChange={set('showLogo')} className="w-4 h-4 accent-brand-500" /></label>
              <label className="block"><span className={LB}>Header Title</span><input value={f.headerTitle} onChange={set('headerTitle')} maxLength={40} className={IN} /></label>
              <label className="block"><span className={LB}>Footer Text</span><input value={f.footerText} onChange={set('footerText')} maxLength={200} className={IN} /></label>
              <label className="block"><span className={LB}>Terms & Conditions</span><textarea value={f.terms} onChange={set('terms')} rows={4} maxLength={1000} className={`${IN} h-auto py-2`} /></label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block"><span className={LB}>Page Size</span><select value={f.pageSize} onChange={set('pageSize')} className={IN}>{PAGE_SIZES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
                <label className="block"><span className={LB}>Accent Colour</span><span className="flex items-center gap-2"><input type="color" value={f.accentColor} onChange={set('accentColor')} className="w-10 h-10 rounded-lg border border-gray-200 p-0.5" aria-label="Accent colour" /><span className="font-mono text-xs text-gray-600">{f.accentColor}</span></span></label>
              </div>
              {sales && <p className="text-[11px] text-gray-500">The header title is used on tax invoices; estimates always print as ESTIMATE.</p>}
            </div>
          </Card>
          <div className="rounded-2xl bg-gray-100/80 border border-gray-200 p-6 flex justify-center">
            <div className={`${w} bg-white rounded-lg shadow-lg overflow-hidden relative`}>
              <div className="h-1.5" style={{ background: f.accentColor }} />
              <span className="absolute right-2 top-3 rounded bg-gray-900 px-1.5 py-0.5 text-[9px] font-bold text-white">PREVIEW</span>
              <div className="p-5 text-center">
                {f.showLogo && (company?.logo ? <img src={company.logo} alt="" className="mx-auto h-12 object-contain" /> : <span className="mx-auto w-12 h-12 rounded-lg bg-gray-100 border border-gray-200 flex items-center justify-center text-[9px] text-gray-400">LOGO</span>)}
                <p className="mt-2 text-base font-bold" style={{ color: f.accentColor }}>{f.headerTitle || '—'}</p>
                <p className="text-[10px] uppercase text-gray-500">{company?.name || 'Your Company'}</p>
                <div className="mt-4 text-left text-[11px]"><div className="flex justify-between border-b border-gray-100 pb-1 font-semibold" style={{ color: f.accentColor }}><span>Item Description</span><span>Amount</span></div>
                  <div className="flex justify-between py-2"><span>22KT Gold Ring - 4.250g</span><span className="font-mono">₹28,500.00</span></div>
                  <div className="flex justify-end gap-6 border-t pt-1 font-bold" style={{ borderColor: f.accentColor }}><span>{sales ? 'Net Total' : 'Credit Total'}</span><span className="font-mono">₹28,500.00</span></div></div>
                {f.terms && <div className="mt-5"><p className="text-[10px] font-bold" style={{ color: f.accentColor }}>Terms & Conditions</p><p className="text-[10px] text-gray-500 whitespace-pre-line">{f.terms}</p></div>}
                {f.footerText && <p className="mt-3 text-[10px] text-gray-400">{f.footerText}</p>}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Transaction / Purchase / Process type masters ────────

const LINKED = [['SALES', 'Sales'], ['SALES_RETURN', 'Sales Return'], ['PURCHASE', 'Purchase'], ['PURCHASE_RETURN', 'Purchase Return'], ['OLD_GOLD', 'Old Gold'], ['RECEIPT', 'Receipt'], ['PAYMENT', 'Payment'], ['JOURNAL', 'Journal'], ['CONTRA', 'Contra']];
const TRANSACTION_TYPES = {
  base: '/sysconfig', entity: 'transaction-types', icon: ListChecks, title: 'Transaction Type Master', badge: 'Ledgers', subtitle: 'Transaction types and the ledger module each one posts to', plural: 'transaction types',
  addLabel: 'Add New', searchHint: 'Search transaction types or linked modules…', numbered: true, toggle: true, seed: { url: '/sysconfig/transaction-types/defaults', label: 'Add the 9 standard types' },
  exportCsv: { head: ['Transaction Type', 'Linked Type', 'Status'], row: (r) => [r.name, r.linkedLabel, r.isActive ? 'Active' : 'Inactive'] },
  columns: [['Transaction Type', (r) => <b className="text-gray-900">{r.name}</b>], ['Linked Type', (r) => <Chip>{r.linkedLabel}</Chip>], ['Status', (r) => <Status on={r.isActive} />]],
  form: { title: 'New Transaction Type', subtitle: 'Transaction type naming and linking', submit: 'Create Type', sections: [{ cols: 'grid-cols-1', fields: [
    { k: 'name', label: 'Transaction Type Name', required: true, placeholder: 'e.g. Receipt For Jobwork' },
    { k: 'linkedType', label: 'Linked Type', type: 'select', required: true, empty: 'Select Linked Type', options: () => LINKED },
    { k: 'isActive', label: 'Active Status', type: 'check' },
  ] }] },
};
const PURCHASE_TYPES = {
  base: '/sysconfig', entity: 'purchase-types', icon: Layers, title: 'Purchase Type Master', badge: 'Procurement', subtitle: 'Purchase entry kinds with their own numbering', plural: 'purchase types',
  addLabel: 'Add New', searchHint: 'Search purchase types or prefixes…', numbered: true, toggle: true,
  exportCsv: { head: ['Purchase Type', 'Document No.', 'Prefix', 'Weight Transaction', 'Unfix', 'Status'], row: (r) => [r.name, r.nextNo, r.prefix || '', r.weightTx ? 'Enabled' : 'Disabled', r.unfix ? 'Enabled' : 'Disabled', r.isActive ? 'Active' : 'Inactive'] },
  columns: [['Purchase Type', (r) => <b className="text-gray-900">{r.name}</b>], ['Document No.', (r) => r.nextNo, 'center'], ['Prefix', (r) => (r.prefix ? <Chip>{r.prefix}</Chip> : '—'), 'center'],
    ['Weight TX', (r) => <Chip tone={r.weightTx ? 'bg-indigo-50 text-indigo-700 border-indigo-200' : undefined}>{r.weightTx ? 'Enabled' : 'Disabled'}</Chip>, 'center'],
    ['Unfix', (r) => <Chip tone={r.unfix ? 'bg-amber-50 text-amber-700 border-amber-200' : undefined}>{r.unfix ? 'Enabled' : 'Disabled'}</Chip>, 'center'], ['Status', (r) => <Status on={r.isActive} />]],
  form: { title: 'New Purchase Type', subtitle: 'Configuration and numbering sequence', submit: 'Save Type', sections: [{ fields: [
    { k: 'name', label: 'Purchase Type Name', required: true, placeholder: 'e.g. Local Purchase', span: 'sm:col-span-2' },
    { k: 'nextNo', label: 'Document No.', type: 'number', placeholder: '1', hint: 'Next number to use' }, { k: 'prefix', label: 'Prefix', placeholder: 'e.g. PUR', upper: true, mono: true },
    { k: 'weightTx', label: 'Weight Transaction: moves metal weight in the inventory ledger', type: 'check', default: false },
    { k: 'unfix', label: 'Unfix Transaction: full value (metal + making + tax + other) plus pure weight balance', type: 'check', default: false },
    { k: 'isActive', label: 'Active Status: available in purchase entry dropdowns', type: 'check' },
  ] }], defaults: { nextNo: '1' } },
};
const PROCESS_TYPES = {
  base: '/sysconfig', entity: 'process-types', icon: Workflow, title: 'Process Type Master', badge: 'Workshop', subtitle: 'Manufacturing and workshop process types', plural: 'process types',
  addLabel: 'Add Process Type', searchHint: 'Search process types…', numbered: true, seed: { url: '/sysconfig/process-types/defaults', label: 'Add Aciding, Jobwork Issue, Melting, Refining' },
  columns: [['Process Name', (r) => <b className="text-gray-900">{r.name}</b>]],
  form: { title: 'Add New Process Type', subtitle: 'Manufacturing step configuration', submit: 'Save Type', sections: [{ cols: 'grid-cols-1', fields: [
    { k: 'name', label: 'Process Name', required: true, placeholder: 'e.g. Casting, Polishing, Hallmarking', upper: true },
  ] }] },
};
export const TransactionTypesPage = () => <ConfigMaster cfg={TRANSACTION_TYPES} />;
export const PurchaseTypesPage = () => <ConfigMaster cfg={PURCHASE_TYPES} />;
export const ProcessTypesPage = () => <ConfigMaster cfg={PROCESS_TYPES} />;

// ── Weighing Scale ───────────────────────────────────────

const SPLIT = { CRLF: /\r\n/, CR: /\r/, LF: /\n/ };
export function WeighingScalePage() {
  const [f, setF] = useState(null);
  const [saved, setSaved] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [test, setTest] = useState({ state: 'idle', raw: '', weight: null, error: '' });
  const live = useRef(null);
  const supported = typeof navigator !== 'undefined' && 'serial' in navigator;
  useEffect(() => { api.get('/sysconfig/settings/scale').then((r) => { setF(r.data); setSaved(r.data); }).catch((e) => { setMsg({ tone: 'red', text: errText(e, 'Could not load') }); setF(SCALE_DEFAULTS); }); }, []);
  useEffect(() => () => { stop(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k, num) => (e) => { const v = e?.target ? e.target.value : e; setF((x) => ({ ...x, [k]: num ? Number(v) : v })); setMsg(null); };
  const dirty = f && saved && JSON.stringify({ ...f, updatedAt: 0 }) !== JSON.stringify({ ...saved, updatedAt: 0 });
  const save = async (next = f) => {
    setBusy(true); setMsg(null);
    try { const { data } = await api.put('/sysconfig/settings/scale', next); setF(data); setSaved(data); setMsg({ tone: 'green', text: 'Scale settings saved.' }); }
    catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not save') }); } finally { setBusy(false); }
  };
  async function stop() {
    const l = live.current; live.current = null;
    try { await l?.reader.cancel(); await l?.done; await l?.port.close(); } catch { /* closed */ }
  }
  // Live test with the settings on screen (saved or not)
  const testConnection = async () => {
    if (live.current) { await stop(); setTest((t) => ({ ...t, state: 'idle' })); return; }
    if (!supported) return setTest({ state: 'idle', raw: '', weight: null, error: 'This browser cannot read a scale. Use Chrome or Edge on a computer.' });
    try {
      const port = await navigator.serial.requestPort();
      await port.open({ baudRate: f.baudRate, dataBits: f.dataBits, stopBits: f.stopBits, parity: f.parity, flowControl: f.flowControl });
      const decoder = new TextDecoderStream();
      const done = port.readable.pipeTo(decoder.writable).catch(() => {});
      const reader = decoder.readable.getReader();
      live.current = { port, reader, done };
      setTest({ state: 'connected', raw: '', weight: null, error: '' });
      let buf = '';
      for (;;) {
        const { value, done: end } = await reader.read();
        if (end) break;
        buf += value;
        const lines = buf.split(SPLIT[f.lineEnding] || /[\r\n]+/); buf = lines.pop();
        for (const line of lines) if (line.trim()) setTest((t) => ({ ...t, raw: line.trim(), weight: readScaleLine(line, f) }));
      }
    } catch (e) { live.current = null; setTest({ state: 'idle', raw: '', weight: null, error: e.name === 'NotFoundError' ? '' : e.message || 'Could not open the port' }); }
  };
  if (!f) return <div className="p-6 text-sm text-gray-400">Loading…</div>;
  const sel = (k, opts, num) => <select value={f[k]} onChange={set(k, num)} className={IN}>{opts.map((o) => (Array.isArray(o) ? <option key={o[0]} value={o[0]}>{o[1]}</option> : <option key={o} value={o}>{o}</option>))}</select>;
  return (
    <div className="p-4 sm:p-6 space-y-4 max-w-5xl mx-auto">
      <PageHead icon={Activity} title="Weighing Scale Settings" badge="Hardware" subtitle="Serial port connection and how weights are read across SKU Generation and billing">
        <button onClick={() => save()} disabled={busy || !dirty} className="flex items-center gap-1.5 h-10 px-5 rounded-full bg-gray-900 text-white text-xs font-bold uppercase disabled:opacity-40">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save Settings</button>
      </PageHead>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft p-4 flex items-center gap-3">
        <span className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center"><Zap className="w-5 h-5" /></span>
        <div className="flex-1"><b className="text-sm text-gray-900">Weighing Scale Integration</b><p className="text-[11px] text-gray-500">{f.enabled ? 'Active — the Connect Scale button works across SKU Generation and billing' : 'Off — the Connect Scale button tells staff the scale is turned off'}</p></div>
        <Toggle on={f.enabled} onChange={(v) => setF((x) => ({ ...x, enabled: v }))} label="Weighing scale integration" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card icon={Wifi} title="Serial Port Connection">
          <div className="grid grid-cols-2 gap-3">
            <label className="block col-span-2"><span className={LB}>Baud Rate</span>{sel('baudRate', [1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200], true)}<span className="block mt-1 text-[11px] text-gray-400">Must match the scale's baud rate (usually 9600)</span></label>
            <label className="block"><span className={LB}>Data Bits</span>{sel('dataBits', [7, 8], true)}</label>
            <label className="block"><span className={LB}>Stop Bits</span>{sel('stopBits', [1, 2], true)}</label>
            <label className="block"><span className={LB}>Parity</span>{sel('parity', ['none', 'even', 'odd'])}</label>
            <label className="block"><span className={LB}>Flow Control</span>{sel('flowControl', ['none', 'hardware'])}</label>
          </div>
        </Card>
        <Card icon={Terminal} title="Data Parsing">
          <div className="grid grid-cols-2 gap-3">
            <label className="block col-span-2"><span className={LB}>Line Ending</span>{sel('lineEnding', [['CRLF', 'CR+LF (\\r\\n)'], ['CR', 'CR (\\r)'], ['LF', 'LF (\\n)']])}<span className="block mt-1 text-[11px] text-gray-400">How the scale ends each reading</span></label>
            <label className="block col-span-2"><span className={LB}>Weight Regex Pattern</span><input value={f.regex} onChange={set('regex')} className={`${IN} font-mono`} /><span className="block mt-1 text-[11px] text-gray-400">Group 1 captures the number. Default: ([\d.]+)</span></label>
            <label className="block"><span className={LB}>Weight Unit</span>{sel('unit', [['g', 'Grams (g)'], ['mg', 'Milligrams (mg)'], ['ct', 'Carats (ct)'], ['kg', 'Kilograms (kg)']])}</label>
            <label className="block"><span className={LB}>Decimal Places</span>{sel('decimals', [0, 1, 2, 3, 4], true)}</label>
          </div>
        </Card>
        <Card icon={SlidersHorizontal} title="Capture Behaviour">
          <div className="space-y-3">
            {[['AUTO', 'Auto (Live Feed)', 'The weight fills in by itself once the reading settles'], ['MANUAL', 'Manual Capture', 'Staff press Use to take the current reading']].map(([v, l, h]) => (
              <label key={v} className={`flex items-start gap-3 rounded-xl border-2 p-3 cursor-pointer ${f.mode === v ? 'border-brand-400 bg-brand-50/30' : 'border-gray-100'}`}><input type="radio" name="mode" checked={f.mode === v} onChange={() => setF((x) => ({ ...x, mode: v }))} className="mt-1 accent-brand-500" /><span><b className="block text-sm">{l}</b><span className="text-[11px] text-gray-500">{h}</span></span></label>))}
            <label className="block"><span className={`${LB} flex justify-between`}>Stability Delay <span className="rounded bg-gray-100 px-1.5 font-mono normal-case">{f.stabilityMs}ms</span></span><input type="range" min={0} max={3000} step={100} value={f.stabilityMs} onChange={set('stabilityMs', true)} className="w-full accent-brand-500" /><span className="block text-[11px] text-gray-400">How long the reading must stay the same before it counts as stable</span></label>
            <label className="block"><span className={LB}>Auto-Fill Field</span>{sel('autoFill', [['GROSS', 'Gross Weight']])}<span className="block mt-1 text-[11px] text-gray-400">SKU Generation puts the reading in Gross Weight; net weight is worked out as gross − stone</span></label>
          </div>
        </Card>
        <Card icon={Cpu} title="Scale Identification">
          <div className="space-y-3">
            <label className="block"><span className={LB}>Scale Name</span><input value={f.scaleName} onChange={set('scaleName')} placeholder="e.g. CAS SW-1S, Essae DS-852" className={IN} /></label>
            <label className="block"><span className={LB}>Model / Serial Number</span><input value={f.model} onChange={set('model')} placeholder="e.g. Model SW-1S / Serial A12345" className={IN} /></label>
            <div className="rounded-xl border border-gray-100 bg-gray-50 p-3 space-y-2">
              <div className="flex justify-between text-[10px] font-bold uppercase text-gray-400"><span>Live Test</span><span className={test.state === 'connected' ? 'text-emerald-600' : ''}>● {test.state === 'connected' ? 'Connected' : 'Disconnected'}</span></div>
              {test.state === 'connected' && <div className="rounded-lg bg-white border border-gray-200 p-2 text-xs"><p>Weight: <b className="font-mono text-lg">{test.weight === null ? '—' : `${test.weight.toFixed(f.decimals)} g`}</b></p><p className="font-mono text-[10px] text-gray-400 truncate">Raw: {test.raw || 'waiting for data…'}</p>
                {test.raw && test.weight === null && <p className="text-[11px] text-amber-700">The pattern did not find a number in this line; adjust the regex.</p>}</div>}
              {test.error && <p className="text-[11px] text-red-600">{test.error}</p>}
              <button onClick={testConnection} className="w-full h-10 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold uppercase">{test.state === 'connected' ? 'Stop Test' : 'Test Connection'}</button>
            </div>
          </div>
        </Card>
        <Card icon={Info} title="Supported Scales">
          <ul className="list-disc pl-5 space-y-1 text-xs text-gray-600"><li>Any scale with a <b>USB serial</b> or <b>RS-232 COM port</b> output</li><li>Common brands: CAS, Essae, Contech, Shimadzu, Ohaus, Sartorius</li><li>Set the scale to <b>continuous output mode</b> for live reading</li><li>Use a USB-to-serial adapter if the scale has only RS-232</li><li>Needs Chrome or Edge on a computer (Web Serial)</li></ul>
        </Card>
        <Card icon={Settings2} title="Quick Setup Guide">
          <ol className="list-decimal pl-5 space-y-1 text-xs text-gray-600"><li>Connect the scale by USB or COM port</li><li>Set the <b>baud rate</b> to match the scale (see its manual)</li><li>Click <b>Test Connection</b> and pick the port</li><li>Put a known weight on the scale and check the reading</li><li>Adjust the <b>regex pattern</b> if the reading is wrong</li><li>Click <b>Save Settings</b></li></ol>
        </Card>
      </div>
    </div>
  );
}
