import { useState, useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from '../components/layout/Sidebar.jsx';
import Topbar from '../components/layout/Topbar.jsx';
import TabBar from '../components/layout/TabBar.jsx';
import RatesTicker from '../components/layout/RatesTicker.jsx';

export default function AppLayout() {
  // Phones and tablets: the sidebar is a slide-in drawer opened from the top bar
  const [navOpen, setNavOpen] = useState(false);
  const location = useLocation();

  // Close the drawer whenever the page changes
  useEffect(() => { setNavOpen(false); }, [location.pathname]);

  // Stop the page behind the open drawer from scrolling
  useEffect(() => {
    document.body.style.overflow = navOpen ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [navOpen]);

  return (
    <div className="flex h-[100dvh] overflow-hidden" style={{ background: '#f4f5fa' }}>
      <Sidebar open={navOpen} onClose={() => setNavOpen(false)} />
      {navOpen && (
        <div className="no-print fixed inset-0 z-30 bg-black/50 lg:hidden" onClick={() => setNavOpen(false)} aria-hidden="true" />
      )}
      <div className="flex-1 flex flex-col min-w-0 print:block">
        <Topbar onMenu={() => setNavOpen(true)} />
        <TabBar />
        <main className="app-main flex-1 min-h-0 overflow-y-auto print:overflow-visible page-enter">
          <Outlet />
        </main>
        <RatesTicker />
      </div>
    </div>
  );
}
