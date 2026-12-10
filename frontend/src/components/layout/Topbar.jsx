import { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { LogOut, Building2, GitBranch, Bell, Menu, DatabaseBackup, Heart } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useGlobalFilter } from '../../context/GlobalFilterContext.jsx';
import { useTabs } from '../../context/TabContext.jsx';
import { titleFor } from './Sidebar.jsx';
import { canAccessId } from '../../utils/accessMenu.js';

const SELECT_WRAP = 'hidden xl:flex items-center gap-1.5 bg-gray-50 border border-gray-200 rounded-lg px-2.5 h-9 min-w-0';
const SELECT      = 'bg-transparent text-xs text-gray-700 focus:outline-none cursor-pointer min-w-0 max-w-[8rem] truncate';
const ICON_BTN    = 'flex w-9 h-9 rounded-lg border border-gray-200 items-center justify-center text-gray-500 hover:border-brand-200 hover:bg-brand-50 hover:text-brand-600 transition-colors';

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
  const [userOpen, setUserOpen] = useState(false);
  const userRef = useDismiss(userOpen, setUserOpen);

  const handleLogout = () => { logout(); navigate('/login'); };
  const go = (id, label, path) => { openTab({ id, label, path: path.split('?')[0] }); navigate(path); };

  const roleLabel = { ADMIN: 'Administrator', MANAGER: 'Branch Manager', SALES: 'Sales Executive' };
  const title = tabs.find((t) => t.id === activeId && (location.pathname === t.path || location.pathname.startsWith(t.path + '/')))?.label
    || titleFor(location.pathname);

  return (
    <header className="no-print bg-white h-14 sm:h-16 px-3 sm:px-5 flex items-center justify-between gap-2 sm:gap-4 shrink-0 z-20
      border-b border-gray-100 lg:border-0 lg:mt-3 lg:mx-3 lg:rounded-2xl lg:shadow-soft">

      {/* Left: menu (phones) and page title */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <button onClick={onMenu} className="lg:hidden p-2 -ml-1 rounded-lg text-gray-600 hover:bg-gray-100 shrink-0" aria-label="Open menu">
          <Menu className="w-5 h-5" />
        </button>
        {title && <h1 className="!text-lg font-bold text-gray-900 truncate max-w-[16rem] sm:max-w-[24rem]">{title}</h1>}
      </div>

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
