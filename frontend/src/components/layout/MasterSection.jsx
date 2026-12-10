import { useState, useMemo, useEffect } from 'react';
import { Search, ChevronRight, Target, MapPin, Contact, Building2, Settings, Package, Database, Gem, DollarSign } from 'lucide-react';

// Which master belongs in which group. Items not listed here fall into "Other".
const GROUPS = [
  { id: 'products',     label: 'Products & Items',     icon: Package,   match: (id) => id.startsWith('pm-') },
  { id: 'materials',    label: 'Stones & Materials',   icon: Gem,       match: (id) => id.startsWith('sm-') },
  { id: 'finance-rates', label: 'Finance & Rates',      icon: DollarSign, match: (id) => id.startsWith('fr-') },
  { id: 'leads',        label: 'Leads & Pipeline',     icon: Target,    ids: ['lead-source', 'lead-status', 'channel', 'stage-master', 'pipeline-stages', 'lost-reasons'] },
  { id: 'territory',    label: 'Territory',            icon: MapPin,    ids: ['area-master', 'location-master'] },
  { id: 'customers',    label: 'Customers',            icon: Contact,   ids: ['customer-categories', 'contact-types'] },
  { id: 'organization', label: 'Organization',         icon: Building2, ids: ['org-organization', 'companies', 'org-gst', 'branches', 'org-invoice-series', 'org-counters', 'org-company-profile', 'org-margin', 'org-stone-margin', 'org-discount', 'org-stone-discount', 'org-promo', 'org-package', 'users', 'org-states', 'suppliers'] },
  { id: 'system',       label: 'System Configuration', icon: Settings,  ids: ['sys-invoice-settings', 'label-designs', 'sys-transaction-types', 'sys-purchase-types', 'sys-process-types', 'sys-weighing-scale', 'backup'] },
];
const inGroup = (g, id) => (g.match ? g.match(id) : g.ids.includes(id));

/**
 * Grouped sidebar section (MASTER, FINANCE, INVENTORY, SALES): a search box and collapsible groups of screens.
 * A group with flat: true lists its items as plain rows (e.g. Sales Dashboard).
 * Props: items (visible entries), rowClass / idleClass / activeClass (shared sidebar row styles),
 *        isActive(path), onNavigate(item),
 *        groupList (defaults to the master groups), searchLabel (e.g. "master", "finance")
 */
export default function MasterSection({ items, rowClass, idleClass, activeClass, isActive, onNavigate, groupList = GROUPS, searchLabel = 'master' }) {
  const [query, setQuery] = useState('');
  const [open, setOpen]   = useState({});

  const groups = useMemo(() => {
    const list = groupList.map((g) => ({ ...g, items: items.filter((c) => inGroup(g, c.id)) }));
    const other = items.filter((c) => !groupList.some((g) => inGroup(g, c.id)));
    if (other.length) list.push({ id: 'other', label: 'Other', icon: Database, items: other });
    return list.filter((g) => g.items.length);
  }, [items, groupList]);

  // Keep the group that holds the current page open
  const currentGroup = groups.find((g) => g.items.some((c) => isActive(c.path)))?.id;
  useEffect(() => {
    if (currentGroup) setOpen((s) => (s[currentGroup] ? s : { ...s, [currentGroup]: true }));
  }, [currentGroup]);

  const q = query.trim().toLowerCase();
  const shown = q
    ? groups.map((g) => ({ ...g, items: g.items.filter((c) => c.label.toLowerCase().includes(q)) })).filter((g) => g.items.length)
    : groups;

  return (
    <div className="space-y-0.5">
      <div className="relative px-1 pb-1.5">
        <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3.5 top-[15px] -translate-y-1/2 pointer-events-none" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${searchLabel}…`} aria-label={`Search ${searchLabel}`}
          className="w-full h-8 pl-8 pr-2 rounded-lg bg-gray-50 border border-gray-200 text-[13px] placeholder-gray-400 focus:outline-none focus:bg-white focus:border-brand-300 focus:ring-2 focus:ring-brand-100" />
      </div>

      {shown.length === 0 && <p className="px-3 py-3 text-xs text-gray-400">No {searchLabel} item matches “{query}”</p>}

      {shown.map((g) => {
        if (g.flat) return g.items.map((c) => {
          const active = isActive(c.path);
          return (
            <button key={c.id} onClick={() => onNavigate(c)} className={`w-full flex items-center gap-2.5 h-9 px-3 rounded-lg text-[13px] transition-colors ${active ? activeClass : idleClass}`}>
              {c.icon && <c.icon className={`w-4 h-4 shrink-0 ${active ? 'text-brand-500' : 'text-gray-400'}`} />}
              <span className="truncate">{c.label}</span>
            </button>
          );
        });
        const isOpen    = q ? true : !!open[g.id];
        const anyActive = g.items.some((c) => isActive(c.path));
        return (
          <div key={g.id}>
            {/* Group heading: small capitals, darker when open or holding the current page */}
            <button onClick={() => setOpen((s) => ({ ...s, [g.id]: !s[g.id] }))} aria-expanded={isOpen}
              className={`w-full flex items-center gap-2.5 min-h-9 py-2 px-3 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-colors hover:bg-gray-50 ${
                isOpen || anyActive ? 'text-gray-800' : 'text-gray-400 hover:text-gray-600'}`}>
              <g.icon className={`w-4 h-4 shrink-0 ${anyActive ? 'text-brand-600' : isOpen ? 'text-gray-600' : 'text-gray-400'}`} />
              <span className="flex-1 text-left leading-tight">{g.label}</span>
              <ChevronRight className={`w-4 h-4 transition-transform ${isOpen ? '-rotate-90' : 'rotate-90'}`} />
            </button>

            {isOpen && (
              <div className="mt-0.5 mb-1 space-y-0.5">
                {g.items.map((c) => {
                  const active = isActive(c.path);
                  return (
                    <button key={c.id} onClick={() => onNavigate(c)}
                      className={`w-full flex items-center gap-2.5 h-8 pl-[26px] pr-3 rounded-lg text-[13px] transition-colors ${active ? activeClass : idleClass}`}>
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
  );
}
