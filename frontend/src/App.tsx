import { lazy, Suspense, useMemo } from 'react'
import { createBrowserRouter, createRoutesFromElements, Navigate, Outlet, Route, RouterProvider, useLocation } from 'react-router-dom'
import { AppShell } from './components/AppShell'
import { LoadingState } from './components/ui/Primitives'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import { NavigationSafetyProvider } from './contexts/NavigationSafetyContext'
import { ThemeProvider } from './contexts/ThemeContext'
import { AuthPage } from './pages/AuthPage'
import { LandingPage } from './pages/LandingPage'
import { OverviewPage } from './pages/OverviewPage'
import { TranslatePage } from './pages/TranslatePage'

const MeetingPage = lazy(() => import('./pages/MeetingPage').then((module) => ({ default: module.MeetingPage })))
const WorkspacePage = lazy(() => import('./pages/WorkspacePage').then((module) => ({ default: module.WorkspacePage })))
const HistoryPage = lazy(() => import('./pages/HistoryPage').then((module) => ({ default: module.HistoryPage })))
const SessionDetailPage = lazy(() => import('./pages/HistoryPage').then((module) => ({ default: module.SessionDetailPage })))
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((module) => ({ default: module.SettingsPage })))

function PrivateLayout() {
  const { user, loading } = useAuth()
  if (loading) return <div className="grid min-h-screen place-items-center bg-canvas text-foreground"><LoadingState label="Checking your session..." /></div>
  if (!user) return <Navigate to="/login" replace />
  return <NavigationSafetyProvider><AppShell><Suspense fallback={<LoadingState label="Loading workspace..." />}><Outlet /></Suspense></AppShell></NavigationSafetyProvider>
}

function WorkspaceRoute() {
  const { hash } = useLocation()
  if (hash === '#meeting') return <Navigate to="/meeting" replace />
  if (hash === '#translate') return <Navigate to="/translate" replace />
  return <WorkspacePage />
}

function createRouter() {
  return createBrowserRouter(createRoutesFromElements(<>
    <Route path="/" element={<LandingPage />} />
    <Route path="/login" element={<AuthPage mode="login" />} />
    <Route path="/register" element={<AuthPage mode="register" />} />
    <Route element={<PrivateLayout />}>
      <Route path="/overview" element={<OverviewPage />} />
      <Route path="/translate" element={<TranslatePage />} />
      <Route path="/workspace" element={<WorkspaceRoute />} />
      <Route path="/meeting" element={<MeetingPage />} />
      <Route path="/microphone" element={<MeetingPage mode="microphone" />} />
      <Route path="/history" element={<HistoryPage />} />
      <Route path="/history/:sessionId" element={<SessionDetailPage />} />
      <Route path="/settings" element={<SettingsPage />} />
    </Route>
    <Route path="*" element={<Navigate to="/" replace />} />
  </>))
}

export function App() {
  const router = useMemo(createRouter, [])
  return <ThemeProvider><AuthProvider><RouterProvider router={router} /></AuthProvider></ThemeProvider>
}
