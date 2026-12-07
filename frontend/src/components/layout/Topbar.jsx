import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogOut, Building2, GitBranch, Bell, Menu, DatabaseBackup, Search } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useGlobalFilter } from '../../context/GlobalFilterContext.jsx';
import { useTabs } from '../../context/TabContext.jsx';

const SELECT_WRAP = 'flex items-center gap-1.5 bg-gray-50 border border-gray-200 rounded-lg px-2.5 h-9 min-w-0';
const SELECT      = 'bg-transparent text-xs text-gray-700 focus:outline-none cursor-pointer min-w-0 max-w-[6.5rem] sm:max-w-[9rem] truncate';
const ICON_BTN    = 'flex w-9 h-9 rounded-lg items-center justify-center text-gray-500 hover:bg-brand-50 hover:text-brand-600 transition-colors';

export default function Topbar({ onMenu }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { openTab } = useTabs();
  const { companies, branches, companyId, branchId, setCompanyId, setBranchId } = useGlobalFilter();
  const [query, setQuery] = useState('');

  const handleLogout = () => { logout(); navigate('/login'); };

  const go = (id, label, path) => { openTab({ id, label, path: path.split('?')[0] }); navigate(path); };

  // Search box: opens the Leads list filtered by name, phone or email
  const onSearch = (e) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    go('leads', 'Leads', `/leads?q=${encodeURIComponent(q)}`);
    setQuery('');
  };

  const roleLabel = { ADMIN: 'Administrator', MANAGER: 'Branch Manager', SALES: 'Sales Executive' };

  return (
    <header className="no-print bg-white h-14 sm:h-16 px-3 sm:px-5 flex items-center justify-between gap-2 sm:gap-4 shrink-0 z-10
      border-b border-gray-100 lg:border-0 lg:mt-3 lg:mx-3 lg:rounded-2xl lg:shadow-soft">

      {/* Left: menu button (phones/tablets) and search */}
      <div className="flex items-center gap-2 sm:gap-3 shrink-0 md:shrink md:min-w-0 md:flex-1">
        <button onClick={onMenu} className="lg:hidden p-2 -ml-1 rounded-lg text-gray-600 hover:bg-gray-100 shrink-0" aria-label="Open menu">
          <Menu className="w-5 h-5" />
        </button>
        <form onSubmit={onSearch} className="relative hidden md:block w-full max-w-xs">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search leads by name or phone…"
            className="w-full h-9 pl-9 pr-3 rounded-lg bg-gray-50 border border-gray-200 text-sm placeholder-gray-400 focus:outline-none focus:bg-white focus:border-brand-300 focus:ring-2 focus:ring-brand-100"
            aria-label="Search leads" />
        </form>
      </div>

      {/* Right: global selectors, actions, user */}
      <div className="flex items-center justify-end gap-1.5 sm:gap-2 min-w-0 flex-1 md:flex-none">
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
          <div className="flex items-center gap-2 bg-brand-50 border border-brand-100 rounded-lg px-3 h-9 min-w-0">
            <GitBranch className="w-3.5 h-3.5 text-brand-500 shrink-0" />
            <span className="text-xs font-medium text-brand-700 truncate">{user.branch.name}</span>
          </div>
        )}

        {user?.role === 'ADMIN' && (
          <button onClick={() => go('backup', 'Data Backup', '/masters/backup')} title="Data Backup" aria-label="Data Backup" className={ICON_BTN}>
            <DatabaseBackup className="w-[18px] h-[18px]" />
          </button>
        )}
        <button className={`${ICON_BTN} hidden sm:flex`} title="Notifications" aria-label="Notifications">
          <Bell className="w-[18px] h-[18px]" />
        </button>

        {/* User */}
        <div className="flex items-center gap-2.5 sm:pl-3 sm:ml-1 sm:border-l border-gray-100">
          <div className="hidden md:block text-right">
            <p className="text-sm font-semibold text-gray-900 leading-none">{user?.name}</p>
            <p className="text-[11px] text-gray-400 mt-1 uppercase tracking-wide">{roleLabel[user?.role] || user?.role}</p>
          </div>
          <div className="hidden sm:flex w-9 h-9 rounded-full bg-brand-600 items-center justify-center text-sm font-semibold text-white shrink-0">
            {user?.name?.[0]?.toUpperCase() || '?'}
          </div>
          <button onClick={handleLogout} className={`${ICON_BTN} hover:!bg-red-50 hover:!text-red-500`} title="Logout" aria-label="Logout">
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
