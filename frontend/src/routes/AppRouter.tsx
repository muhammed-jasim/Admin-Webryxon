import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useSelector } from 'react-redux';
import type { RootState } from '../app/store';
import AppShell from '../components/layout/AppShell';
import ProtectedRoute from './ProtectedRoute';
import RoleGuard from './RoleGuard';
import { LoadingView } from '../components/common/StateViews';

const LoginPage = lazy(() => import('../features/auth/LoginPage'));
const Verify2faPage = lazy(() => import('../features/auth/Verify2faPage'));
const Setup2faPage = lazy(() => import('../features/auth/Setup2faPage'));
const ForgotPasswordPage = lazy(() => import('../features/auth/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('../features/auth/ResetPasswordPage'));
const AcceptInvitePage = lazy(() => import('../features/auth/AcceptInvitePage'));
const SecurityPage = lazy(() => import('../features/auth/SecurityPage'));
const SettingsPage = lazy(() => import('../features/settings/SettingsPage'));
const DashboardPage = lazy(() => import('../features/dashboard/DashboardPage'));
const ActivityPage = lazy(() => import('../features/activity/ActivityPage'));
const ProductsPage = lazy(() => import('../features/products/ProductsPage'));
const ProductHubPage = lazy(() => import('../features/products/ProductHubPage'));
const ProductDetailPage = lazy(() => import('../features/products/ProductDetailPage'));
const UsersPage = lazy(() => import('../features/users/UsersPage'));
const UserDetailPage = lazy(() => import('../features/users/UserDetailPage'));
const PlansPage = lazy(() => import('../features/plans/PlansPage'));
const PlanDetailPage = lazy(() => import('../features/plans/PlanDetailPage'));
const SubscriptionsPage = lazy(() => import('../features/subscriptions/SubscriptionsPage'));

function DefaultRedirect() {
  const user = useSelector((state: RootState) => state.auth.user);
  const initialized = useSelector((state: RootState) => state.auth.initialized);
  if (!initialized) return <LoadingView rows={3} delayMs={200} />;
  return <Navigate to={user ? '/dashboard' : '/login'} replace />;
}

export default function AppRouter() {
  return (
    <Suspense fallback={<LoadingView rows={3} delayMs={200} />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/login/verify-2fa" element={<Verify2faPage />} />
        <Route path="/login/setup-2fa" element={<Setup2faPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password/:uid/:token" element={<ResetPasswordPage />} />
        <Route path="/accept-invite/:token" element={<AcceptInvitePage />} />

        <Route element={<ProtectedRoute />}>
          <Route element={<AppShell />}>
            <Route element={<RoleGuard roles={['super_admin', 'admin', 'support']} />}>
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/products" element={<ProductsPage />} />
              <Route path="/products/group/:groupKey" element={<ProductHubPage />} />
              <Route path="/products/:slug" element={<ProductDetailPage />} />
              <Route path="/activity" element={<ActivityPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/users" element={<UsersPage />} />
              <Route path="/users/:id" element={<UserDetailPage />} />
              <Route path="/plans" element={<PlansPage />} />
              <Route path="/plans/:id" element={<PlanDetailPage />} />
              <Route path="/subscriptions" element={<SubscriptionsPage />} />
              <Route path="/security" element={<SecurityPage />} />
              <Route path="/security/setup" element={<Setup2faPage voluntary />} />
            </Route>
          </Route>
        </Route>

        <Route path="/" element={<DefaultRedirect />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
