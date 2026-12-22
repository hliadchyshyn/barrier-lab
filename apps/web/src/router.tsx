import { lazy, Suspense } from 'react';
import { createBrowserRouter } from 'react-router-dom';
import { Layout } from './components/Layout';
import { AuthGuard } from './components/AuthGuard';
import { AdminGuard } from './components/AdminGuard';
import { LoginPage } from './features/auth/LoginPage';
import { RegisterPage } from './features/auth/RegisterPage';
import { DashboardPage } from './features/dashboard/DashboardPage';

// Everything past the first screen loads on demand (charts, pose model, admin)
const AnnotatePage  = lazy(() => import('./features/annotate/AnnotatePage').then(m => ({ default: m.AnnotatePage })));
const StatsPage     = lazy(() => import('./features/stats/StatsPage').then(m => ({ default: m.StatsPage })));
const AnalyticsPage = lazy(() => import('./features/analytics/AnalyticsPage').then(m => ({ default: m.AnalyticsPage })));
const TrendsPage    = lazy(() => import('./features/trends/TrendsPage').then(m => ({ default: m.TrendsPage })));
const ComparePage   = lazy(() => import('./features/compare/ComparePage').then(m => ({ default: m.ComparePage })));
const AdminPage     = lazy(() => import('./features/admin/AdminPage').then(m => ({ default: m.AdminPage })));
const SharedRunPage = lazy(() => import('./features/share/SharedRunPage').then(m => ({ default: m.SharedRunPage })));
const MethodsPage   = lazy(() => import('./features/methods/MethodsPage').then(m => ({ default: m.MethodsPage })));
const ProfilePage   = lazy(() => import('./features/profile/ProfilePage').then(m => ({ default: m.ProfilePage })));

export const router = createBrowserRouter([
  { path: '/login',    element: <LoginPage /> },
  { path: '/register', element: <RegisterPage /> },
  // Public: a coach opens a share link without an account
  { path: '/shared/:token', element: <Suspense fallback={null}><SharedRunPage /></Suspense> },
  {
    element: <AuthGuard />,
    children: [{
      element: <Layout />,
      children: [
        { path: '/',                 element: <DashboardPage /> },
        { path: '/annotate/:runId',  element: <AnnotatePage /> },
        { path: '/stats/:runId',     element: <StatsPage /> },
        { path: '/analytics/:runId', element: <AnalyticsPage /> },
        { path: '/trends',           element: <TrendsPage /> },
        { path: '/compare',          element: <ComparePage /> },
        { path: '/profile',          element: <ProfilePage /> },
        { path: '/methods',          element: <MethodsPage /> },
        { path: '/admin',            element: <AdminGuard><AdminPage /></AdminGuard> },
      ],
    }],
  },
]);
