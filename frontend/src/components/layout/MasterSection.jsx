import { useState, useMemo, useEffect } from 'react';
import { Search, ChevronRight, Target, MapPin, Contact, Building2, Settings, Package, Database, Gem } from 'lucide-react';

// Which master belongs in which group. Items not listed here fall into "Other".
const GROUPS = [
  { id: 'products',     label: 'Products & Items',     icon: Package,   match: (id) => id.startsWith('pm-') },
  { id: 'materials',    label: 'Stones & Materials',   icon: Gem,       match: (id) => id.startsWith('sm-') },
  { id: 'leads',        label: 'Leads & Pipeline',     icon: Target,    ids: ['lead-source', 'lead-status', 'channel', 'stage-master', 'pipeline-stages', 'lost-reasons'] },
  { id: 'territory',    label: 'Territory',            icon: MapPin,    ids: ['area-master', 'location-master'] },
  { id: 'customers',    label: 'Customers',            icon: Contact,   ids: ['customer-categories', 'contact-types'] },
  { id: 'organization', label: 'Organization',         icon: Building2, ids: ['companies', 'branches', 'suppliers', 'users'] },
  { id: 'system',       label: 'System Configuration', icon: Settings,  ids: ['label-designs', 'backup'] },
];
const inGroup = (g, id) => (g.match ? g.match(id) : g.ids.includes(id));

/**
 * Grouped sidebar section (MASTER, FINANCE): a search box and collapsible groups of screens.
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
        const isOpen    = q ? true : !!open[g.id];
        const anyActive = g.items.some((c) => isActive(c.path));
        return (
          <div key={g.id}>
            <button onClick={() => setOpen((s) => ({ ...s, [g.id]: !s[g.id] }))} aria-expanded={isOpen}
              className={`${rowClass} ${anyActive ? 'text-gray-900 font-semibold' : idleClass}`}>
              <g.icon className={`w-[18px] h-[18px] shrink-0 ${anyActive ? 'text-brand-600' : 'text-gray-400'}`} />
              <span className="flex-1 text-left truncate">{g.label}</span>
              <span className="text-[10px] font-semibold text-gray-400">{g.items.length}</span>
              <ChevronRight className={`w-4 h-4 text-gray-400 transition-transform ${isOpen ? 'rotate-90' : ''}`} />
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
