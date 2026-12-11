import { useState, useRef, useEffect } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';

/**
 * Dropdown with a search box. options: [{ value, label, hint? }]. Type to filter, arrow keys to move, Enter to pick, Esc to close.
 * A saved value that is no longer in the list still shows as selected.
 */
export default function SearchSelect({ value, onChange, options, placeholder = 'Select…', className = '', ariaLabel }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  const box = useRef(null);
  const input = useRef(null);
  const list = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  useEffect(() => { if (open) { setQ(''); setHi(0); setTimeout(() => input.current?.focus(), 0); } }, [open]);
  const s = q.trim().toLowerCase();
  const shown = s ? options.filter((o) => `${o.label} ${o.hint || ''}`.toLowerCase().includes(s)) : options;
  useEffect(() => { list.current?.children[hi]?.scrollIntoView({ block: 'nearest' }); }, [hi]);
  const current = options.find((o) => o.value === value);
  const pick = (v) => { onChange(v); setOpen(false); };
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setHi((i) => Math.min(shown.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((i) => Math.max(0, i - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (shown[hi]) pick(shown[hi].value); }
    else if (e.key === 'Escape') { e.preventDefault(); setOpen(false); }
  };
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open} aria-label={ariaLabel || placeholder}
        className={`${className} flex items-center justify-between gap-2 text-left`}>
        <span className={`truncate ${value ? 'text-gray-900' : 'text-gray-400'}`}>{current?.label || value || placeholder}</span>
        <span className="flex items-center gap-1 shrink-0">
          {value && <span role="button" tabIndex={-1} aria-label="Clear" onMouseDown={(e) => { e.stopPropagation(); e.preventDefault(); onChange(''); }} className="text-gray-400 hover:text-gray-700"><X className="w-3.5 h-3.5" /></span>}
          <ChevronDown className="w-4 h-4 text-gray-400" />
        </span>
      </button>
      {open && (
        <div className="absolute z-50 mt-1 w-full min-w-[14rem] rounded-lg border border-gray-200 bg-white shadow-lg">
          <div className="relative border-b border-gray-100 p-2">
            <Search className="w-4 h-4 text-gray-400 absolute left-4 top-1/2 -translate-y-1/2" />
            <input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setHi(0); }} onKeyDown={onKey} placeholder="Type to search…"
              className="w-full rounded-md border border-gray-200 py-1.5 pl-8 pr-2 text-sm focus:outline-none focus:border-brand-300" aria-label={`Search ${ariaLabel || placeholder}`} />
          </div>
          <ul ref={list} role="listbox" className="max-h-56 overflow-y-auto py-1">
            {!shown.length && <li className="px-3 py-2 text-xs text-gray-400">No match for “{q}”</li>}
            {shown.map((o, i) => (
              <li key={o.value} role="option" aria-selected={o.value === value} onMouseEnter={() => setHi(i)} onMouseDown={(e) => { e.preventDefault(); pick(o.value); }}
                className={`cursor-pointer px-3 py-1.5 text-sm ${i === hi ? 'bg-brand-50 text-brand-700' : 'text-gray-700'} ${o.value === value ? 'font-semibold' : ''}`}>
                {o.label}{o.hint && <span className="ml-2 text-[11px] text-gray-400">{o.hint}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
