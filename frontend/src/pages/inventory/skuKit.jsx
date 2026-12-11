import { useState, useEffect, useRef, useCallback } from 'react';
import { Maximize2, Minimize2, RefreshCw, Camera, X, Scale, ScanBarcode } from 'lucide-react';
import * as XLSX from 'xlsx';
import { useFullscreen } from '../finance/financeUi.jsx';
import api from '../../services/api.js';

export const errText = (e, f) => e.response?.data?.error || f;
export const IN = 'w-full h-10 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:border-brand-300 focus:ring-2 focus:ring-brand-100 disabled:bg-gray-50';
export const LB = 'block mb-1 text-[10px] font-bold uppercase tracking-wider text-gray-500';
export const g3 = (n) => (n === null || n === undefined || n === '' ? '—' : (Number(n) || 0).toFixed(3));
export const inr = (n) => `₹${(Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
export const ymd = (d) => d.toLocaleDateString('en-CA');
export const dt = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');

const TONE = {
  IN_STOCK: 'bg-emerald-50 text-emerald-700 border-emerald-200', SOLD: 'bg-gray-100 text-gray-600 border-gray-200', RESERVED: 'bg-sky-50 text-sky-700 border-sky-200',
  IN_TRANSIT: 'bg-amber-50 text-amber-700 border-amber-200', ON_APPROVAL: 'bg-violet-50 text-violet-700 border-violet-200', RETURNED: 'bg-red-50 text-red-600 border-red-200',
  REVERSED: 'bg-orange-50 text-orange-700 border-orange-200', ON_HALLMARK: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  ON_REPAIR: 'bg-rose-50 text-rose-700 border-rose-200',
};
export const Chip = ({ s, tone }) => <span className={`inline-block whitespace-nowrap rounded-md border px-2 py-0.5 text-[10px] font-bold ${tone || TONE[s] || 'bg-gray-50 text-gray-500 border-gray-200'}`}>{String(s).replace(/_/g, ' ')}</span>;
export const STATUSES = ['IN_STOCK', 'IN_TRANSIT', 'ON_APPROVAL', 'ON_HALLMARK', 'ON_REPAIR', 'RESERVED', 'SOLD', 'RETURNED', 'REVERSED'];

/** Page title row: icon, title, badge, subtitle and buttons */
export function PageHead({ icon: Icon, title, badge, subtitle, children, onRefresh }) {
  const [full, toggleFull] = useFullscreen();
  return (
    <div className="flex items-start justify-between gap-4 flex-wrap">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-gray-900 flex items-center justify-center shrink-0"><Icon className="w-5 h-5 text-white" /></div>
        <div>
          <div className="flex items-center gap-2 flex-wrap"><h1>{title}</h1>{badge && <span className="text-[10px] font-bold tracking-wider uppercase text-gray-600 bg-gray-50 border border-gray-200 px-2 py-0.5 rounded-md">{badge}</span>}</div>
          <p className="text-xs text-gray-500 mt-0.5">{subtitle}</p>
        </div>
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        {children}
        {onRefresh && <button onClick={onRefresh} title="Refresh" aria-label="Refresh" className="w-10 h-10 rounded-full bg-white border border-gray-200 flex items-center justify-center text-gray-500 hover:text-gray-900"><RefreshCw className="w-4 h-4" /></button>}
        <button onClick={toggleFull} title={full ? 'Exit full screen' : 'Full screen'} aria-label="Full screen" className="w-10 h-10 rounded-full bg-white border border-gray-200 flex items-center justify-center text-gray-500 hover:text-gray-900">
          {full ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
}
export const StatBox = ({ label, value, icon: Icon }) => (
  <div className="flex items-center gap-3 h-12 px-4 rounded-2xl bg-white border border-gray-200">
    <span className="text-right"><span className="block text-[9px] font-bold uppercase tracking-wider text-gray-400">{label}</span><span className="block text-base font-bold font-mono text-gray-900 leading-tight">{value}</span></span>
    {Icon && <Icon className="w-5 h-5 text-gray-400" />}
  </div>
);
export const HeadBtn = ({ icon: Icon, children, ...p }) => (
  <button {...p} className={`flex items-center gap-1.5 h-10 px-4 rounded-full bg-white border border-gray-200 text-xs font-semibold text-gray-700 hover:text-gray-900 disabled:opacity-50 ${p.className || ''}`}><Icon className="w-4 h-4" /> {children}</button>
);

// ── Code 128 (set B) barcodes ────────────────────────────
// Bar / space widths for values 0–106 (106 = stop)
const C128 = ('212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 '
  + '221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 '
  + '231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 '
  + '314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 '
  + '111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 '
  + '114131 311141 411131 211412 211214 211232 2331112').split(' ');

/** Module widths (bar, space, bar, …) for a Code 128-B barcode of the text */
export function code128(text) {
  const vals = [...String(text)].map((ch) => { const v = ch.charCodeAt(0) - 32; if (v < 0 || v > 94) throw new Error('Code 128 supports printable ASCII only'); return v; });
  const check = vals.reduce((s, v, i) => s + v * (i + 1), 104) % 103;
  return [104, ...vals, check, 106].flatMap((v) => [...C128[v]].map(Number));
}
/** SVG markup for a barcode; quiet zone of 10 modules on each side */
export function barcodeSvg(text, { height = 40, module = 1.4 } = {}) {
  const widths = code128(text);
  let x = 10 * module, bars = '';
  widths.forEach((w, i) => { if (i % 2 === 0) bars += `<rect x="${x.toFixed(2)}" y="0" width="${(w * module).toFixed(2)}" height="${height}"/>`; x += w * module; });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${(x + 10 * module).toFixed(2)}" height="${height}" viewBox="0 0 ${(x + 10 * module).toFixed(2)} ${height}">${bars}</svg>`;
}
export const BarcodeSvg = ({ text, height = 36 }) => <span className="inline-block" dangerouslySetInnerHTML={{ __html: barcodeSvg(text, { height, module: 1 }) }} />;

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/** Prints 50 × 25 mm tags: barcode, design code, purity and weights */
export function printLabels(pieces) {
  if (!pieces.length) return;
  const w = window.open('', '_blank', 'width=800,height=600');
  if (!w) { alert('Allow pop-ups to print labels'); return; }
  const tags = pieces.map((p) => `<div class="tag"><div class="t">${esc(p.designCode || p.model || '')}<b>${esc(p.purity || '')}</b></div>${barcodeSvg(p.barcode, { height: 34, module: 1.1 })}
    <div class="c">${esc(p.barcode)}</div><div class="w">G ${g3(p.grossWt)} · N ${g3(p.netWt)}${p.stoneWt ? ` · S ${g3(p.stoneWt)}` : ''}${p.huid ? ` · ${esc(p.huid)}` : ''}</div></div>`).join('');
  w.document.write(`<!doctype html><html><head><title>Labels</title><style>
    @page { margin: 6mm } body { margin: 0; font-family: Arial, sans-serif } .grid { display: flex; flex-wrap: wrap; gap: 2mm }
    .tag { width: 50mm; height: 25mm; box-sizing: border-box; padding: 1.5mm 2mm; border: 0.2mm dashed #bbb; overflow: hidden; text-align: center; page-break-inside: avoid }
    .tag svg { max-width: 100%; height: 9mm } .t { display: flex; justify-content: space-between; font-size: 7pt } .c { font: bold 8pt monospace; letter-spacing: 0.5px } .w { font-size: 6.5pt }
  </style></head><body><div class="grid">${tags}</div><script>window.onload = () => { window.print(); }</script></body></html>`);
  w.document.close();
}

/** Opens a printable table (used for PDF: choose "Save as PDF" in the print dialog) */
export function printTable(title, headers, rows, subtitle = '') {
  const w = window.open('', '_blank', 'width=1100,height=700');
  if (!w) { alert('Allow pop-ups to export PDF'); return; }
  w.document.write(`<!doctype html><html><head><title>${esc(title)}</title><style>
    @page { size: A4 landscape; margin: 10mm } body { font-family: Arial, sans-serif; font-size: 9pt; color: #111 } h1 { font-size: 14pt; margin: 0 }
    p { margin: 2px 0 8px; color: #666 } table { border-collapse: collapse; width: 100% } th, td { border: 1px solid #ddd; padding: 3px 5px; text-align: left }
    th { background: #f3f4f6; font-size: 8pt; text-transform: uppercase }
  </style></head><body><h1>${esc(title)}</h1><p>${esc(subtitle)} · Printed ${new Date().toLocaleString('en-IN')}</p>
  <table><thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>
  <script>window.onload = () => { window.print(); }</script></body></html>`);
  w.document.close();
}
export function downloadExcel(fileName, headers, rows) {
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  XLSX.writeFile(wb, fileName);
}

// ── Scanning ─────────────────────────────────────────────

/** Text box for a barcode gun (types the code, then Enter) or typing; optional camera button */
export function ScanBox({ onScan, placeholder = 'Scan or enter barcode…', button = 'Fetch', busy, camera = true, autoFocus = true }) {
  const [v, setV] = useState('');
  const [cam, setCam] = useState(false);
  const ref = useRef(null);
  useEffect(() => { if (autoFocus) ref.current?.focus(); }, [autoFocus]);
  const go = (code) => { const c = code.trim(); if (!c) return; setV(''); onScan(c.toUpperCase()); setTimeout(() => ref.current?.focus(), 50); };
  return (
    <form onSubmit={(e) => { e.preventDefault(); go(v); }} className="flex gap-2">
      <div className="relative flex-1">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-emerald-500" />
        <input ref={ref} value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} className={`${IN} pl-7 font-mono uppercase tracking-wide`} aria-label="Barcode" autoComplete="off" />
      </div>
      {camera && 'BarcodeDetector' in window && <button type="button" onClick={() => setCam(true)} className="flex items-center gap-1.5 h-10 px-3 rounded-lg border border-gray-200 bg-white text-xs font-semibold text-gray-600 hover:text-gray-900"><Camera className="w-4 h-4" /> <span className="hidden sm:inline">Camera</span></button>}
      <button disabled={busy || !v.trim()} className="flex items-center gap-1.5 h-10 px-4 rounded-lg bg-gray-900 hover:bg-brand-600 text-white text-xs font-bold uppercase tracking-wide disabled:bg-gray-400"><ScanBarcode className="w-4 h-4" /> {button}</button>
      {cam && <CameraScan onClose={() => setCam(false)} onCode={(c) => { setCam(false); go(c); }} />}
    </form>
  );
}

/** Reads a barcode or QR code with the device camera (browsers with BarcodeDetector: Chrome, Edge, Android) */
function CameraScan({ onClose, onCode }) {
  const video = useRef(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let stream, timer, stopped = false;
    (async () => {
      try {
        const detector = new window.BarcodeDetector({ formats: ['code_128', 'qr_code', 'ean_13', 'code_39'] });
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (stopped) return;
        video.current.srcObject = stream;
        await video.current.play();
        timer = setInterval(async () => {
          try { const found = await detector.detect(video.current); if (found[0]?.rawValue) { clearInterval(timer); onCode(found[0].rawValue); } } catch { /* next frame */ }
        }, 300);
      } catch (e) { setError(e.name === 'NotAllowedError' ? 'Camera permission was refused.' : 'Could not start the camera.'); }
    })();
    return () => { stopped = true; clearInterval(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, [onCode]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bg-white rounded-2xl overflow-hidden w-full max-w-md">
        <div className="flex items-center justify-between px-4 py-3 border-b"><span className="text-sm font-semibold">Point the camera at the barcode</span><button type="button" onClick={onClose} aria-label="Close"><X className="w-5 h-5 text-gray-500" /></button></div>
        {error ? <p className="p-6 text-sm text-red-600">{error}</p> : <video ref={video} className="w-full bg-black aspect-video object-cover" muted playsInline />}
      </div>
    </div>
  );
}

// Master → System Configuration → Weighing Scale (defaults until saved)
export const SCALE_DEFAULTS = { enabled: true, baudRate: 9600, dataBits: 8, stopBits: 1, parity: 'none', flowControl: 'none', lineEnding: 'CRLF', regex: '([\\d.]+)', unit: 'g', decimals: 3, mode: 'AUTO', stabilityMs: 500, autoFill: 'GROSS' };
const TO_GRAMS = { g: 1, mg: 0.001, kg: 1000, ct: 0.2 };
const LINE_SPLIT = { CRLF: /\r\n/, CR: /\r/, LF: /\n/ };
/** Weight in grams from one line the scale sent, using the saved pattern (group 1 is the number), unit and decimals; null if none */
export function readScaleLine(line, cfg = SCALE_DEFAULTS) {
  let m;
  try { m = String(line).match(new RegExp(cfg.regex || SCALE_DEFAULTS.regex)); } catch { return null; }
  const n = m ? Number(m[1] ?? m[0]) : NaN;
  if (!Number.isFinite(n)) return null;
  const f = 10 ** (Number.isInteger(cfg.decimals) ? cfg.decimals : 3);
  return Math.round(Math.abs(n) * (TO_GRAMS[cfg.unit] || 1) * f) / f;
}

/**
 * Digital scale over USB / serial (Web Serial: Chrome and Edge on desktop), using the Weighing Scale settings.
 * Returns { supported, connected, weight, stable, mode, error, raw, connect, disconnect }; weight is in grams.
 * stable turns true once the reading has not changed for the stability delay. In AUTO mode ScaleButton fills the weight in by itself then.
 */
export function useScale() {
  const supported = typeof navigator !== 'undefined' && 'serial' in navigator;
  const [s, setS] = useState({ connected: false, weight: null, stable: false, error: '', raw: '' });
  const live = useRef(null);
  const timer = useRef(null);
  const disconnect = useCallback(async () => {
    const l = live.current; live.current = null;
    clearTimeout(timer.current);
    try { await l?.reader.cancel(); await l?.done; await l?.port.close(); } catch { /* already closed */ }
    setS((x) => ({ ...x, connected: false, stable: false }));
  }, []);
  const connect = useCallback(async () => {
    if (!supported) { setS((x) => ({ ...x, error: 'This browser cannot read a scale. Use Chrome or Edge on a computer.' })); return; }
    let cfg = SCALE_DEFAULTS;
    try { cfg = { ...SCALE_DEFAULTS, ...(await api.get('/sysconfig/settings/scale')).data }; } catch { /* use the defaults */ }
    if (!cfg.enabled) { setS((x) => ({ ...x, error: 'Weighing scale integration is turned off in Master → System Configuration → Weighing Scale.' })); return; }
    try {
      const port = await navigator.serial.requestPort();
      await port.open({ baudRate: cfg.baudRate, dataBits: cfg.dataBits, stopBits: cfg.stopBits, parity: cfg.parity, flowControl: cfg.flowControl });
      const decoder = new TextDecoderStream();
      const done = port.readable.pipeTo(decoder.writable).catch(() => {});
      const reader = decoder.readable.getReader();
      live.current = { port, reader, done };
      setS({ connected: true, weight: null, stable: false, error: '', raw: '', mode: cfg.mode });
      let buf = '';
      const split = LINE_SPLIT[cfg.lineEnding] || /[\r\n]+/;
      for (;;) {
        const { value, done: end } = await reader.read();
        if (end) break;
        buf += value;
        const lines = buf.split(split); buf = lines.pop();
        for (const line of lines) {
          const w = readScaleLine(line, cfg);
          if (w === null) continue;
          setS((x) => {
            if (x.weight === w) return { ...x, raw: line.trim() };
            clearTimeout(timer.current);
            timer.current = setTimeout(() => setS((y) => (y.weight === w ? { ...y, stable: true } : y)), cfg.stabilityMs);
            return { ...x, weight: w, stable: cfg.stabilityMs === 0, raw: line.trim() };
          });
        }
      }
    } catch (e) {
      setS((x) => ({ ...x, connected: false, error: e.name === 'NotFoundError' ? '' : e.message || 'Could not connect to the scale' }));
    }
  }, [supported]);
  useEffect(() => () => { disconnect(); }, [disconnect]);
  return { supported, ...s, connect, disconnect };
}
export function ScaleButton({ scale, onUse }) {
  // Auto (live feed): a settled reading is used without pressing Use
  useEffect(() => { if (scale.mode === 'AUTO' && scale.stable && scale.weight !== null && onUse) onUse(scale.weight); }, [scale.mode, scale.stable, scale.weight]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <span className="inline-flex items-center gap-1.5">
      <button type="button" onClick={scale.connected ? scale.disconnect : scale.connect} title={scale.supported ? '' : 'Needs Chrome or Edge on a computer'}
        className={`flex items-center gap-1.5 h-8 px-3 rounded-full border text-[10px] font-bold uppercase tracking-wide ${scale.connected ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-brand-200 bg-brand-50 text-brand-600'}`}>
        <Scale className="w-3.5 h-3.5" /> {scale.connected ? `Scale ${scale.weight === null ? '…' : `${scale.weight.toFixed(3)} g`}` : 'Connect Scale'}
      </button>
      {scale.connected && onUse && scale.weight !== null && <button type="button" onClick={() => onUse(scale.weight)} disabled={!scale.stable} title={scale.stable ? '' : 'Waiting for the reading to settle'} className="h-8 px-3 rounded-full bg-gray-900 text-white text-[10px] font-bold uppercase disabled:opacity-40">{scale.stable ? 'Use' : 'Settling…'}</button>}
      {scale.error && <span className="text-[11px] text-red-600">{scale.error}</span>}
    </span>
  );
}

/** Quick date ranges for filters */
export function rangeOf(key) {
  const t = new Date(); const d = (x) => ymd(x);
  const day = (n) => { const x = new Date(t); x.setDate(x.getDate() - n); return x; };
  if (key === 'today') return { from: d(t), to: d(t) };
  if (key === 'yesterday') return { from: d(day(1)), to: d(day(1)) };
  if (key === 'week') { const x = new Date(t); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return { from: d(x), to: d(t) }; }
  if (key === 'month') return { from: d(new Date(t.getFullYear(), t.getMonth(), 1)), to: d(t) };
  if (key === '30') return { from: d(day(29)), to: d(t) };
  return { from: '', to: '' };
}
