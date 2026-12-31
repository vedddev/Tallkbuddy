import { lazy, Suspense, useEffect, useMemo } from 'react'
import { createBrowserRouter, createRoutesFromElements, Navigate, Outlet, Route, RouterProvider, useLocation } from 'react-router-dom'
import { AppShell } from './components/AppShell'
import { TalkBuddyLoader } from './components/TalkBuddyLoader'
import { WakingNotice } from './components/WakingNotice'
import { WorkspaceErrorBoundary } from './components/WorkspaceErrorBoundary'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import { NavigationSafetyProvider } from './contexts/NavigationSafetyContext'
import { ThemeProvider } from './contexts/ThemeContext'
import { FeatureMemoryProvider } from './contexts/FeatureMemoryContext'
import { ProfilePictureProvider } from './contexts/ProfilePictureContext'
import { OnboardingProvider } from './contexts/OnboardingContext'
import { OverviewPage } from './pages/OverviewPage'
import { TranslatePage } from './pages/TranslatePage'

function PageMetadata() {
  const { pathname } = useLocation()
  useEffect(() => {
    const landing = pathname === '/'
    const docs = pathname === '/docs' || pathname.startsWith('/docs/')
    document.title = landing ? 'TalkBuddy — Different languages. One conversation.' : docs ? 'Documentation | TalkBuddy' : `${pathname === '/dashboard' ? 'Dashboard' : pathname === '/login' ? 'Sign In' : pathname === '/register' ? 'Create Account' : pathname === '/forgot-password' || pathname === '/reset-password' ? 'Reset Password' : 'Workspace'} | TalkBuddy`
    const values = [
      ['meta[name="description"]', landing ? 'Translate conversations in real time, understand multilingual meetings, and communicate naturally with AI-powered interpretation.' : docs ? 'Practical TalkBuddy guides for interpretation, captions, privacy, and troubleshooting.' : 'Your private TalkBuddy translation workspace.'],
      ['meta[name="robots"]', landing || docs ? 'index,follow' : 'noindex,nofollow'],
      ['meta[property="og:title"]', landing ? 'TalkBuddy — Different languages. One conversation.' : docs ? 'TalkBuddy Documentation' : 'TalkBuddy workspace'],
      ['meta[property="og:description"]', landing ? 'Translate conversations, follow multilingual meetings, and hear local interpretation where a compatible voice is available.' : docs ? 'Find practical guides to TalkBuddy interpretation, captions, and privacy.' : 'Your private TalkBuddy translation workspace.'],
    ] as const
    values.forEach(([selector, content]) => document.querySelector<HTMLMetaElement>(selector)?.setAttribute('content', content))
  }, [pathname])
  return null
}

function RootLayout() {
  const { pathname } = useLocation()
  // The landing page and documentation work without the server.
  const needsServer = pathname !== '/' && !pathname.startsWith('/docs')
  return <><PageMetadata /><Outlet />{needsServer && <WakingNotice />}</>
}

const MeetingPage = lazy(() => import('./pages/MeetingPage').then((module) => ({ default: module.MeetingPage })))
const WorkspacePage = lazy(() => import('./pages/WorkspacePage').then((module) => ({ default: module.WorkspacePage })))
const HistoryPage = lazy(() => import('./pages/HistoryPage').then((module) => ({ default: module.HistoryPage })))
const SessionDetailPage = lazy(() => import('./pages/HistoryPage').then((module) => ({ default: module.SessionDetailPage })))
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((module) => ({ default: module.SettingsPage })))
const MeetingIntelligencePage = lazy(() => import('./pages/MeetingIntelligencePage').then((module) => ({ default: module.MeetingIntelligencePage })))
const GlossaryPage = lazy(() => import('./pages/GlossaryPage').then((module) => ({ default: module.GlossaryPage })))
const DiagnosticsPage = lazy(() => import('./pages/DiagnosticsPage').then((module) => ({ default: module.DiagnosticsPage })))
const ProfilePage = lazy(() => import('./pages/ProfilePage').then((module) => ({ default: module.ProfilePage })))
const HelpPage = lazy(() => import('./pages/HelpPage').then((module) => ({ default: module.HelpPage })))
const AuthPage = lazy(() => import('./pages/AuthPage').then((module) => ({ default: module.AuthPage })))
const ForgotPasswordPage = lazy(() => import('./pages/PasswordResetPage').then((module) => ({ default: module.ForgotPasswordPage })))
const ResetPasswordPage = lazy(() => import('./pages/PasswordResetPage').then((module) => ({ default: module.ResetPasswordPage })))
const DocumentationPage = lazy(() => import('./pages/DocumentationPage').then((module) => ({ default: module.DocumentationPage })))
const ImmersiveLandingPage = lazy(() => import('./pages/immersive/ImmersiveLandingPage').then((module) => ({ default: module.ImmersiveLandingPage })))

function PrivateLayout() {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <TalkBuddyLoader label="Checking your session" fullPage />
  if (!user) return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}${location.hash}` }} />
  return <NavigationSafetyProvider><ProfilePictureProvider key={user.id}><OnboardingProvider><WorkspaceErrorBoundary route={location.pathname}><AppShell><Suspense fallback={<TalkBuddyLoader label="Loading workspace" />}><Outlet /></Suspense></AppShell></WorkspaceErrorBoundary></OnboardingProvider></ProfilePictureProvider></NavigationSafetyProvider>
}

function WorkspaceRoute() {
  const { hash } = useLocation()
  if (hash === '#meeting') return <Navigate to="/meeting" replace />
  if (hash === '#translate') return <Navigate to="/translate" replace />
  return <WorkspacePage />
}

function createRouter() {
  return createBrowserRouter(createRoutesFromElements(<>
    <Route element={<RootLayout />}>
    <Route path="/" element={<Suspense fallback={<TalkBuddyLoader label="Loading TalkBuddy" fullPage />}><ImmersiveLandingPage /></Suspense>} />
    <Route path="/docs" element={<Suspense fallback={<TalkBuddyLoader label="Loading documentation" fullPage />}><DocumentationPage /></Suspense>} />
    <Route path="/docs/:slug" element={<Suspense fallback={<TalkBuddyLoader label="Loading documentation" fullPage />}><DocumentationPage /></Suspense>} />
    <Route path="/login" element={<Suspense fallback={<TalkBuddyLoader label="Loading sign in" fullPage />}><AuthPage mode="login" /></Suspense>} />
    <Route path="/register" element={<Suspense fallback={<TalkBuddyLoader label="Loading registration" fullPage />}><AuthPage mode="register" /></Suspense>} />
    <Route path="/forgot-password" element={<Suspense fallback={<TalkBuddyLoader label="Loading password reset" fullPage />}><ForgotPasswordPage /></Suspense>} />
    <Route path="/reset-password" element={<Suspense fallback={<TalkBuddyLoader label="Loading password reset" fullPage />}><ResetPasswordPage /></Suspense>} />
    <Route element={<PrivateLayout />}>
      <Route path="/dashboard" element={<OverviewPage />} />
      <Route path="/overview" element={<Navigate to="/dashboard" replace />} />
      <Route path="/translate" element={<TranslatePage />} />
      <Route path="/workspace" element={<WorkspaceRoute />} />
      <Route path="/meeting" element={<MeetingPage />} />
      <Route path="/microphone" element={<MeetingPage mode="microphone" />} />
      <Route path="/history" element={<HistoryPage />} />
      <Route path="/history/:sessionId" element={<SessionDetailPage />} />
      <Route path="/meeting-intelligence" element={<MeetingIntelligencePage />} />
      <Route path="/glossary" element={<GlossaryPage />} />
      <Route path="/diagnostics" element={<DiagnosticsPage />} />
      <Route path="/profile" element={<ProfilePage />} />
      <Route path="/help" element={<HelpPage />} />
      <Route path="/settings" element={<SettingsPage />} />
    </Route>
    <Route path="*" element={<Navigate to="/" replace />} />
    </Route>
  </>))
}

export function App() {
  const router = useMemo(createRouter, [])
  return <ThemeProvider><AuthProvider><FeatureMemoryProvider><RouterProvider router={router} /></FeatureMemoryProvider></AuthProvider></ThemeProvider>
}
