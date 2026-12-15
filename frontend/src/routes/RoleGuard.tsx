import { Navigate, Outlet } from 'react-router-dom';
import { useSelector } from 'react-redux';
import type { RootState } from '../app/store';
import { hasRole, type AdminRole } from '../features/auth/authSlice';

/** Route guard by Admin role (ports ERP RoleGuard pattern). */
export default function RoleGuard({ roles }: { roles: AdminRole[] }) {
  const user = useSelector((state: RootState) => state.auth.user);
  if (!hasRole(user, roles)) {
    return <Navigate to="/dashboard" replace />;
  }
  return <Outlet />;
}
