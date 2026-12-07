import { useNavigate } from 'react-router-dom';
import { LogOut, Building2, GitBranch, Bell, Menu } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useGlobalFilter } from '../../context/GlobalFilterContext.jsx';

const SELECT_WRAP = 'flex items-center gap-1.5 sm:gap-2 bg-gray-50 border border-gray-200 rounded-xl px-2 sm:px-3 py-2 min-w-0';
const SELECT      = 'bg-transparent text-xs text-gray-700 focus:outline-none cursor-pointer min-w-0 max-w-[6.5rem] sm:max-w-none truncate';

export default function Topbar({ onMenu }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { companies, branches, companyId, branchId, setCompanyId, setBranchId } = useGlobalFilter();

  const handleLogout = () => { logout(); navigate('/login'); };

  const roleLabel = { ADMIN: 'Administrator', MANAGER: 'Branch Manager', SALES: 'Sales Executive' };

  return (
    <header className="no-print bg-white border-b border-gray-100 px-3 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-2 sm:gap-4 shrink-0 z-10"
      style={{ boxShadow: '0 1px 0 0 #f3f4f6' }}>

      {/* Left — menu button (phones/tablets) and global selectors */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <button onClick={onMenu} className="lg:hidden p-2 -ml-1 rounded-xl text-gray-600 hover:bg-gray-100 shrink-0" aria-label="Open menu">
          <Menu className="w-5 h-5" />
        </button>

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
          <div className="flex items-center gap-2 bg-brand-50 border border-brand-200 rounded-xl px-3 py-2 min-w-0">
            <GitBranch className="w-3.5 h-3.5 text-brand-500 shrink-0" />
            <span className="text-xs font-medium text-brand-600 truncate">{user.branch.name}</span>
          </div>
        )}
      </div>

      {/* Right */}
      <div className="flex items-center gap-2 sm:gap-3 ml-auto shrink-0">
        {/* Notification bell (hidden on phones to save space) */}
        <button className="hidden sm:flex relative w-9 h-9 rounded-xl bg-gray-50 border border-gray-200 items-center justify-center hover:bg-gray-100 transition-colors">
          <Bell className="w-4 h-4 text-gray-500" />
        </button>

        {/* User avatar + info */}
        <div className="flex items-center gap-2 sm:gap-2.5 sm:pl-3 sm:border-l border-gray-100">
          <div className="hidden sm:flex w-8 h-8 rounded-full items-center justify-center text-xs font-bold text-white shrink-0"
            style={{ background: 'linear-gradient(135deg, #f72f6e, #c40f56)' }}>
            {user?.name?.[0]?.toUpperCase() || '?'}
          </div>
          <div className="hidden md:block text-right">
            <p className="text-xs font-semibold text-gray-900 leading-none">{user?.name}</p>
            <p className="text-[10px] text-gray-400 mt-0.5">{roleLabel[user?.role] || user?.role}</p>
          </div>
          <button onClick={handleLogout}
            className="p-2 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-500 transition-colors"
            title="Logout" aria-label="Logout">
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
