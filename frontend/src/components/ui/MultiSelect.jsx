import { useState, useRef, useEffect } from 'react';
import { ChevronDown, Check, X, Search } from 'lucide-react';

/**
 * Dropdown with checkboxes for picking several items.
 * Props: options [{ id, name, hint? }], value [ids], onChange(ids), placeholder, disabled, disabledText, className
 */
export default function MultiSelect({ options, value, onChange, placeholder = 'Select…', disabled = false, disabledText, className = '' }) {
  const [open, setOpen]   = useState(false);
  const [query, setQuery] = useState('');
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  const selected = options.filter((o) => value.includes(o.id));
  const q = query.trim().toLowerCase();
  const shown = q ? options.filter((o) => `${o.name} ${o.hint || ''}`.toLowerCase().includes(q)) : options;
  const toggle = (id) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);

  return (
    <div ref={ref} className={`relative ${className}`}>
      <button type="button" disabled={disabled} onClick={() => setOpen((v) => !v)} aria-haspopup="listbox" aria-expanded={open}
        className="w-full min-h-[2.75rem] rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-left text-sm flex items-center gap-2 focus:outline-none focus:border-brand-300 focus:ring-2 focus:ring-brand-100 disabled:bg-gray-50 disabled:cursor-not-allowed">
        <span className="flex-1 flex flex-wrap gap-1 min-w-0">
          {disabled && disabledText ? (
            <span className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">{disabledText}</span>
          ) : selected.length === 0 ? (
            <span className="text-gray-400">{placeholder}</span>
          ) : selected.slice(0, 4).map((o) => (
            <span key={o.id} className="inline-flex items-center gap-1 max-w-[10rem] rounded-md bg-brand-50 text-brand-700 text-xs font-medium pl-2 pr-1 py-0.5">
              <span className="truncate">{o.name}</span>
              <span role="button" tabIndex={-1} aria-label={`Remove ${o.name}`}
                onClick={(e) => { e.stopPropagation(); toggle(o.id); }} className="rounded hover:bg-brand-100 p-0.5">
                <X className="w-3 h-3" />
              </span>
            </span>
          ))}
          {selected.length > 4 && <span className="text-xs text-gray-500 self-center">+{selected.length - 4} more</span>}
        </span>
        <ChevronDown className={`w-4 h-4 text-gray-400 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute z-30 mt-1 w-full rounded-xl border border-gray-200 bg-white shadow-xl overflow-hidden" role="listbox" aria-multiselectable="true">
          {options.length > 6 && (
            <div className="relative border-b border-gray-100 p-2">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-4 top-1/2 -translate-y-1/2" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search…" autoFocus
                className="w-full h-8 pl-7 pr-2 rounded-lg bg-gray-50 border border-gray-200 text-sm focus:outline-none" />
            </div>
          )}
          <ul className="max-h-56 overflow-y-auto py-1">
            {shown.length === 0 && <li className="px-3 py-3 text-sm text-gray-400">No options</li>}
            {shown.map((o) => {
              const on = value.includes(o.id);
              return (
                <li key={o.id}>
                  <button type="button" onClick={() => toggle(o.id)} role="option" aria-selected={on}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-left hover:bg-gray-50">
                    <span className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${on ? 'bg-brand-600 border-brand-600' : 'border-gray-300'}`}>
                      {on && <Check className="w-3 h-3 text-white" />}
                    </span>
                    <span className="flex-1 truncate">{o.name}</span>
                    {o.hint && <span className="text-xs text-gray-400 font-mono">{o.hint}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
          {value.length > 0 && (
            <div className="border-t border-gray-100 px-3 py-2 flex justify-between text-xs">
              <span className="text-gray-500">{value.length} selected</span>
              <button type="button" onClick={() => onChange([])} className="font-semibold text-brand-600 hover:text-brand-700">Clear</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
