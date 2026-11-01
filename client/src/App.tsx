import { lazy, Suspense, type ReactNode } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from '@/lib/auth'
import { Skeleton } from '@/components/ui/skeleton'
import AppShell from '@/components/AppShell'
import LoginPage from '@/pages/LoginPage'

const DashboardPage = lazy(() => import('@/pages/DashboardPage'))
const BranchesPage = lazy(() => import('@/pages/BranchesPage'))
const SilverPage = lazy(() => import('@/pages/SilverPage'))
const UsersPage = lazy(() => import('@/pages/UsersPage'))
const CatalogPage = lazy(() => import('@/pages/CatalogPage'))
const BranchSalesPage = lazy(() => import('@/pages/BranchSalesPage'))
const BranchGoalsPage = lazy(() => import('@/pages/BranchGoalsPage'))
const SuppliersPage = lazy(() => import('@/pages/SuppliersPage'))
const GoalTypesPage = lazy(() => import('@/pages/GoalTypesPage'))
const MonthlyOpeningPage = lazy(() => import('@/pages/MonthlyOpeningPage'))

function Protected({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth()
  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-muted/20">
        <div className="flex flex-col items-center gap-3">
          <Skeleton className="h-10 w-56" />
          <Skeleton className="h-4 w-40" />
        </div>
      </div>
    )
  }
  if (!user) return <Navigate to="/login" replace />
  return <>{children}</>
}

function AdminOnly({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  if (user?.role !== 'ADMIN') return <Navigate to="/" replace />
  return <>{children}</>
}

export default function App() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-start justify-center bg-muted/20 pt-24">
          <div className="flex w-full max-w-md flex-col gap-3 px-4">
            <Skeleton className="h-10 w-56" />
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-64 w-full" />
          </div>
        </div>
      }
    >
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          element={
            <Protected>
              <AppShell />
            </Protected>
          }
        >
          <Route index element={<DashboardPage />} />
          <Route path="branches" element={<BranchesPage />} />
          <Route path="branches/:branchId/silver" element={<SilverPage />} />
          <Route path="branches/:branchId/sales" element={<BranchSalesPage />} />
          <Route path="branches/:branchId/goals" element={<BranchGoalsPage />} />
          <Route path="users" element={<UsersPage />} />
          <Route path="catalog" element={<CatalogPage />} />
          <Route
            path="suppliers"
            element={
              <AdminOnly>
                <SuppliersPage />
              </AdminOnly>
            }
          />
          <Route
            path="goal-types"
            element={
              <AdminOnly>
                <GoalTypesPage />
              </AdminOnly>
            }
          />
          <Route
            path="silver-openings"
            element={
              <AdminOnly>
                <MonthlyOpeningPage />
              </AdminOnly>
            }
          />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}