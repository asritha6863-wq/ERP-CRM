import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { canAccessPath, firstAllowedPath, leafFor } from '../utils/accessMenu.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Loader2 } from 'lucide-react';

// Wraps protected routes — redirects to /login if not authenticated
export default function ProtectedRoute() {
  const { user, loading } = useAuth();
  const { pathname } = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (!canAccessPath(user, pathname)) return <Navigate to={firstAllowedPath(user)} replace />;
  return <Outlet />;
}

// Inline guard for routes that need a specific role. A page granted in the user's access list (User Management) also passes.
export function RoleGuard({ roles, children }) {
  const { user } = useAuth();

  const { pathname } = useLocation();
  const grant = user && !!leafFor(pathname) && canAccessPath(user, pathname);
  if (!user || !(roles.includes(user.role) || grant)) {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
}
