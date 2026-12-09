import { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { LogOut, Building2, GitBranch, Bell, Menu, DatabaseBackup, Search, Plus, Heart, ChevronDown } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useGlobalFilter } from '../../context/GlobalFilterContext.jsx';
import { useTabs } from '../../context/TabContext.jsx';
import { titleFor } from './Sidebar.jsx';
import { canAccessId } from '../../utils/accessMenu.js';

const SELECT_WRAP = 'hidden xl:flex items-center gap-1.5 bg-gray-50 border border-gray-200 rounded-lg px-2.5 h-9 min-w-0';
const SELECT      = 'bg-transparent text-xs text-gray-700 focus:outline-none cursor-pointer min-w-0 max-w-[8rem] truncate';
const ICON_BTN    = 'flex w-9 h-9 rounded-lg border border-gray-200 items-center justify-center text-gray-500 hover:border-brand-200 hover:bg-brand-50 hover:text-brand-600 transition-colors';

// "Create" menu: opens the page with its add form already open (?new=1)
const CREATE = [
  { id: 'leads',                   label: 'Lead',            path: '/leads',                           roles: ['ADMIN', 'MANAGER', 'SALES'] },
  { id: 'customers',               label: 'Customer',        path: '/customers',                       roles: ['ADMIN', 'MANAGER', 'SALES'] },
  { id: 'pm-models',               label: 'Model',           path: '/masters/items/models',            roles: ['ADMIN'] },
  { id: 'fin-vouchers-receipt-voucher', label: 'Receipt Voucher', path: '/finance/receipt-voucher',   roles: ['ADMIN'] },
  { id: 'fin-vouchers-payment-voucher', label: 'Payment Voucher', path: '/finance/payment-voucher',   roles: ['ADMIN'] },
  { id: 'fin-vouchers-journal-entry',   label: 'Journal Voucher', path: '/finance/journal-entry',     roles: ['ADMIN'] },
];
const SEARCH_IN = [
  { id: 'leads',   label: 'Leads',   placeholder: 'Search leads by name or phone…' },
  { id: 'catalog', label: 'Product', placeholder: 'Search product name, design code or barcode…' },
];

/** Closes a dropdown when clicking outside it or pressing Escape */
function useDismiss(open, setOpen) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open, setOpen]);
  return ref;
}

export default function Topbar({ onMenu }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { tabs, activeId, openTab } = useTabs();
  const { companies, branches, companyId, branchId, setCompanyId, setBranchId } = useGlobalFilter();
  const [query, setQuery] = useState('');
  const [searchIn, setSearchIn] = useState(() => (location.pathname.startsWith('/catalog') ? 'catalog' : 'leads'));
  const [createOpen, setCreateOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);
  const createRef = useDismiss(createOpen, setCreateOpen);
  const userRef = useDismiss(userOpen, setUserOpen);

  // Search the catalog while on the catalog
  useEffect(() => { if (location.pathname.startsWith('/catalog')) setSearchIn('catalog'); }, [location.pathname]);

  const handleLogout = () => { logout(); navigate('/login'); };
  const go = (id, label, path) => { openTab({ id, label, path: path.split('?')[0] }); navigate(path); };

  const onSearch = (e) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    if (searchIn === 'catalog') go('catalog', 'Catalog', `/catalog?q=${encodeURIComponent(q)}`);
    else go('leads', 'Leads', `/leads?q=${encodeURIComponent(q)}`);
    setQuery('');
  };

  const roleLabel = { ADMIN: 'Administrator', MANAGER: 'Branch Manager', SALES: 'Sales Executive' };
  const title = tabs.find((t) => t.id === activeId && (location.pathname === t.path || location.pathname.startsWith(t.path + '/')))?.label
    || titleFor(location.pathname);
  const creates = CREATE.filter((c) => c.roles.includes(user?.role));
  const box = SEARCH_IN.find((s) => s.id === searchIn);

  return (
    <header className="no-print bg-white h-14 sm:h-16 px-3 sm:px-5 flex items-center justify-between gap-2 sm:gap-4 shrink-0 z-20
      border-b border-gray-100 lg:border-0 lg:mt-3 lg:mx-3 lg:rounded-2xl lg:shadow-soft">

      {/* Left: menu (phones), page title, Create */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <button onClick={onMenu} className="lg:hidden p-2 -ml-1 rounded-lg text-gray-600 hover:bg-gray-100 shrink-0" aria-label="Open menu">
          <Menu className="w-5 h-5" />
        </button>
        {title && <h1 className="!text-lg font-bold text-gray-900 truncate max-w-[11rem] sm:max-w-[16rem]">{title}</h1>}
        {creates.length > 0 && (
          <div ref={createRef} className="relative shrink-0">
            <button onClick={() => setCreateOpen((o) => !o)} aria-expanded={createOpen} aria-haspopup="menu"
              className="flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold shadow-brand">
              <Plus className="w-4 h-4" /> <span className="hidden sm:inline">Create</span>
            </button>
            {createOpen && (
              <div role="menu" className="absolute left-0 top-11 w-52 rounded-xl bg-white shadow-2xl border border-gray-100 py-1.5 z-50">
                <p className="px-3 pt-1 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-gray-400">Create new</p>
                {creates.map((c) => (
                  <button key={c.id} role="menuitem" onClick={() => { setCreateOpen(false); go(c.id, titleFor(c.path) || c.label, `${c.path}?new=1`); }}
                    className="w-full flex items-center gap-2 px-3 h-9 text-sm text-gray-700 hover:bg-brand-50 hover:text-brand-700">
                    <Plus className="w-3.5 h-3.5 text-gray-400" /> {c.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Centre: search with a "search in" picker */}
      <form onSubmit={onSearch} className="hidden md:flex flex-1 max-w-xl items-stretch h-10 rounded-lg border border-gray-200 bg-gray-50 focus-within:border-brand-300 focus-within:ring-2 focus-within:ring-brand-100 overflow-hidden">
        <div className="relative flex items-center bg-gray-100 border-r border-gray-200">
          <select value={searchIn} onChange={(e) => setSearchIn(e.target.value)} aria-label="Search in"
            className="appearance-none h-full pl-3 pr-7 bg-transparent text-xs font-semibold text-gray-700 focus:outline-none cursor-pointer">
            {SEARCH_IN.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
          <ChevronDown className="w-3.5 h-3.5 text-gray-500 absolute right-2 pointer-events-none" />
        </div>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={box.placeholder} aria-label={`Search ${box.label.toLowerCase()}`}
          className="flex-1 min-w-0 px-3 bg-transparent text-sm placeholder-gray-400 focus:outline-none" />
        <button type="submit" className="w-11 flex items-center justify-center bg-gray-900 hover:bg-brand-600 text-white transition-colors" aria-label="Search">
          <Search className="w-4 h-4" />
        </button>
      </form>

      {/* Right: company / branch, quick icons, user */}
      <div className="flex items-center justify-end gap-1.5 sm:gap-2 min-w-0 shrink-0">
        {user?.role === 'ADMIN' && (
          <>
            <div className={SELECT_WRAP}>
              <Building2 className="w-3.5 h-3.5 text-gray-400 shrink-0" />
              <select value={companyId} onChange={(e) => setCompanyId(e.target.value)} className={SELECT} aria-label="Company">
                <option value="">All Companies</option>
                {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div className={SELECT_WRAP}>
              <GitBranch className="w-3.5 h-3.5 text-gray-400 shrink-0" />
              <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className={SELECT} aria-label="Branch">
                <option value="">All Branches</option>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
          </>
        )}
        {user?.role === 'MANAGER' && user.branch?.name && (
          <div className="hidden xl:flex items-center gap-2 bg-brand-50 border border-brand-100 rounded-lg px-3 h-9 min-w-0">
            <GitBranch className="w-3.5 h-3.5 text-brand-500 shrink-0" />
            <span className="text-xs font-medium text-brand-700 truncate">{user.branch.name}</span>
          </div>
        )}

        {canAccessId(user, 'catalog') && <button onClick={() => go('catalog', 'Catalog', '/catalog?fav=1')} title="Favourite products" aria-label="Favourite products"
          className={`${ICON_BTN} !text-brand-600 !border-brand-200`}>
          <Heart className="w-[17px] h-[17px]" />
        </button>}
        {user?.role === 'ADMIN' && (
          <button onClick={() => go('backup', 'Data Backup', '/masters/backup')} title="Data Backup" aria-label="Data Backup" className={`${ICON_BTN} hidden sm:flex`}>
            <DatabaseBackup className="w-[17px] h-[17px]" />
          </button>
        )}
        <button className={`${ICON_BTN} hidden sm:flex`} title="Notifications" aria-label="Notifications">
          <Bell className="w-[17px] h-[17px]" />
        </button>

        {/* User menu */}
        <div ref={userRef} className="relative sm:ml-1">
          <button onClick={() => setUserOpen((o) => !o)} aria-expanded={userOpen} aria-haspopup="menu" title={user?.name}
            className="w-9 h-9 rounded-full bg-brand-100 text-brand-700 hover:ring-2 hover:ring-brand-200 flex items-center justify-center text-sm font-semibold">
            {user?.name?.[0]?.toUpperCase() || '?'}
          </button>
          {userOpen && (
            <div role="menu" className="absolute right-0 top-11 w-56 rounded-xl bg-white shadow-2xl border border-gray-100 py-1.5 z-50">
              <div className="px-3 py-2 border-b border-gray-100">
                <p className="text-sm font-semibold text-gray-900 truncate">{user?.name}</p>
                <p className="text-[11px] text-gray-400 uppercase tracking-wide">{roleLabel[user?.role] || user?.role}</p>
                {user?.email && <p className="text-xs text-gray-500 truncate mt-0.5">{user.email}</p>}
              </div>
              <button role="menuitem" onClick={handleLogout} className="w-full flex items-center gap-2 px-3 h-9 text-sm text-red-600 hover:bg-red-50">
                <LogOut className="w-4 h-4" /> Logout
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
