import { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Database, Search, ChevronDown, Target, MapPin, Contact, Building2, Settings, X, Package,
} from 'lucide-react';

// Which master belongs in which group. Items not listed here fall into "Other".
const GROUPS = [
  { id: 'products',     label: 'Products & Items',     icon: Package,   match: (id) => id.startsWith('pm-') },
  { id: 'leads',        label: 'Leads & Pipeline',     icon: Target,    ids: ['lead-source', 'lead-status', 'channel', 'stage-master', 'pipeline-stages', 'lost-reasons'] },
  { id: 'territory',    label: 'Territory',            icon: MapPin,    ids: ['area-master', 'location-master'] },
  { id: 'customers',    label: 'Customers',            icon: Contact,   ids: ['customer-categories', 'contact-types'] },
  { id: 'organization', label: 'Organization',         icon: Building2, ids: ['companies', 'branches', 'users'] },
  { id: 'system',       label: 'System Configuration', icon: Settings,  ids: ['backup'] },
];

const isDesktop = () => typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches;

/**
 * Masters entry in the sidebar.
 * Desktop: opens a floating panel beside the sidebar. Phones/tablets: expands in place.
 * The panel has a search box and collapsible groups.
 *
 * Props: item (NAV entry with visible children), rowClass, idleClass, activeClass, isActive(path), onNavigate(child)
 */
export default function MastersMenu({ item, rowClass, idleClass, isActive, onNavigate }) {
  const [open, setOpen]     = useState(false);
  const [query, setQuery]   = useState('');
  const [expanded, setExpanded] = useState({});
  const [pos, setPos]       = useState({ top: 0, left: 0 });
  const buttonRef = useRef(null);
  const panelRef  = useRef(null);
  const anyActive = item.children.some((c) => isActive(c.path));

  // Group the visible masters; empty groups are hidden
  const groups = useMemo(() => {
    const inGroup = (g, id) => (g.match ? g.match(id) : g.ids.includes(id));
    const list = GROUPS.map((g) => ({ ...g, items: item.children.filter((c) => inGroup(g, c.id)) }));
    const other = item.children.filter((c) => !GROUPS.some((g) => inGroup(g, c.id)));
    if (other.length) list.push({ id: 'other', label: 'Other', icon: Database, items: other });
    return list.filter((g) => g.items.length);
  }, [item.children]);

  const q = query.trim().toLowerCase();
  const shown = q
    ? groups.map((g) => ({ ...g, items: g.items.filter((c) => c.label.toLowerCase().includes(q)) })).filter((g) => g.items.length)
    : groups;

  // Open the group that holds the current page
  const openPanel = () => {
    const current = groups.find((g) => g.items.some((c) => isActive(c.path)));
    setExpanded(current ? { [current.id]: true } : {});
    setQuery('');
    if (isDesktop() && buttonRef.current) {
      const r = buttonRef.current.getBoundingClientRect();
      const aside = buttonRef.current.closest('aside')?.getBoundingClientRect();
      const height = 420;
      setPos({
        left: (aside?.right ?? r.right) + 12,
        top: Math.max(12, Math.min(r.top - 8, window.innerHeight - height - 12)),
      });
    }
    setOpen(true);
  };

  // Close on outside click or Escape (desktop panel only)
  useEffect(() => {
    if (!open || !isDesktop()) return undefined;
    const onDown = (e) => {
      if (panelRef.current?.contains(e.target) || buttonRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const pick = (child) => { onNavigate(child); setOpen(false); };

  const body = (
    <>
      <div className="relative">
        <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search master…" autoFocus={isDesktop()}
          className="w-full h-9 pl-9 pr-3 rounded-lg bg-white border border-gray-200 text-sm placeholder-gray-400 focus:outline-none focus:border-brand-300 focus:ring-2 focus:ring-brand-100" />
      </div>

      <div className="mt-3 -mx-1 max-h-[300px] overflow-y-auto">
        {shown.length === 0 && <p className="px-3 py-6 text-center text-sm text-gray-400">No master matches “{query}”</p>}
        {shown.map((g) => {
          const isOpen = q ? true : !!expanded[g.id];
          return (
            <div key={g.id} className="px-1">
              <button onClick={() => setExpanded((s) => ({ ...s, [g.id]: !s[g.id] }))}
                className="w-full flex items-center gap-2.5 h-10 px-2 rounded-lg text-[11px] font-semibold uppercase tracking-wider text-gray-500 hover:bg-white/70">
                <g.icon className="w-4 h-4 text-gray-400 shrink-0" />
                <span className="flex-1 text-left truncate">{g.label}</span>
                <span className="text-[10px] font-semibold text-gray-400 normal-case tracking-normal">{g.items.length}</span>
                <ChevronDown className={`w-4 h-4 text-gray-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
              </button>
              {isOpen && (
                <div className="pb-1.5">
                  {g.items.map((c) => {
                    const active = isActive(c.path);
                    return (
                      <button key={c.id} onClick={() => pick(c)}
                        className={`w-full flex items-center gap-2.5 h-8 pl-3 pr-2 rounded-lg text-[13px] transition-colors ${
                          active ? 'bg-brand-50 text-brand-700 font-semibold' : 'text-gray-600 hover:bg-white hover:text-gray-900'
                        }`}>
                        {c.icon && <c.icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-brand-500' : 'text-gray-400'}`} />}
                        <span className="truncate">{c.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );

  return (
    <div>
      <button ref={buttonRef} onClick={() => (open ? setOpen(false) : openPanel())}
        aria-expanded={open} aria-haspopup="true"
        className={`${rowClass} ${open || anyActive ? 'text-gray-900 font-semibold' : idleClass} ${open ? 'bg-brand-50' : ''}`}>
        <item.icon className={`w-[18px] h-[18px] shrink-0 ${open || anyActive ? 'text-brand-600' : 'text-gray-400'}`} />
        <span className="flex-1 text-left truncate">{item.label}</span>
        <ChevronDown className={`w-4 h-4 text-gray-400 transition-transform lg:-rotate-90 ${open ? 'rotate-180 lg:rotate-0' : ''}`} />
      </button>

      {/* Phones / tablets: expand in place */}
      {open && !isDesktop() && <div className="mt-1 mb-2 rounded-xl bg-gray-50 border border-gray-100 p-3">{body}</div>}

      {/* Desktop: floating panel next to the sidebar */}
      {open && isDesktop() && createPortal(
        <div ref={panelRef} role="dialog" aria-label="Masters"
          className="fixed z-50 w-[320px] rounded-2xl bg-white shadow-2xl ring-1 ring-black/5 overflow-hidden"
          style={{ top: pos.top, left: pos.left }}>
          <div className="px-4 pt-4 pb-3 bg-white">
            <div className="flex items-center justify-between mb-3">
              <p className="flex items-center gap-2 text-sm font-bold tracking-wide text-gray-900 uppercase">
                <Database className="w-4 h-4 text-brand-600" /> Master
              </p>
              <button onClick={() => setOpen(false)} className="p-1 rounded-md text-gray-400 hover:bg-gray-100 hover:text-gray-600" aria-label="Close">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-gray-50 -mx-4 -mb-3 px-4 pt-3 pb-3 border-t border-gray-100">{body}</div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
