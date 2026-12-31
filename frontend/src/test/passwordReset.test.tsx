import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AuthProvider } from '../contexts/AuthContext'
import { ThemeProvider } from '../contexts/ThemeContext'
import { AuthPage } from '../pages/AuthPage'
import { ForgotPasswordPage, ResetPasswordPage } from '../pages/PasswordResetPage'

const user = { id: 'user-1', name: 'Taylor', email: 'taylor@example.com', is_active: true, email_verified: false, created_at: '2026-11-01T12:00:00Z' }
let signedIn = false
let failure: { status: number; detail: string } | null = null
const sent: { path: string; body: unknown }[] = []

beforeEach(() => {
  signedIn = false; failure = null; sent.length = 0
  vi.stubGlobal('fetch', vi.fn(async (url: URL, options: RequestInit) => {
    const path = url.pathname
    if (path === '/api/auth/me') return new Response(JSON.stringify(signedIn ? user : { detail: 'Not authenticated' }), { status: signedIn ? 200 : 401 })
    sent.push({ path, body: JSON.parse(options.body as string) })
    return failure ? new Response(JSON.stringify({ detail: failure.detail }), { status: failure.status }) : new Response('{"message":"ok"}')
  }))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const show = (path: string) => render(<ThemeProvider><AuthProvider><MemoryRouter initialEntries={[path]}><Routes>
  <Route path="/login" element={<AuthPage mode="login" />} />
  <Route path="/forgot-password" element={<ForgotPasswordPage />} />
  <Route path="/reset-password" element={<ResetPasswordPage />} />
  <Route path="/dashboard" element={<h1>Dashboard</h1>} />
</Routes></MemoryRouter></AuthProvider></ThemeProvider>)

it('carries the typed email from sign in, sends the request without a session, and confirms neutrally', async () => {
  show('/login')
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'taylor@example.com' } })
  fireEvent.click(screen.getByRole('link', { name: 'Forgot password?' }))
  expect(await screen.findByLabelText('Email address')).toHaveValue('taylor@example.com')
  fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }))
  expect(await screen.findByRole('heading', { name: 'Check your email.' })).toBeInTheDocument()
  expect(screen.getByText(/If taylor@example.com has a TalkBuddy account/)).toBeInTheDocument()
  expect(sent).toEqual([{ path: '/api/auth/forgot-password', body: { email: 'taylor@example.com' } }])
})

it('changes the password with the code from the link and returns to sign in, even when signed in', async () => {
  signedIn = true
  show('/reset-password#code-from-email')
  const password = screen.getByLabelText('New password')
  expect(password).toHaveAttribute('minlength', '12')
  fireEvent.change(password, { target: { value: 'a-completely-new-password' } })
  fireEvent.click(screen.getByRole('button', { name: 'Change password' }))
  expect(await screen.findByText('Password changed. Sign in with your new password.')).toBeInTheDocument()
  expect(sent).toEqual([{ path: '/api/auth/reset-password', body: { token: 'code-from-email', password: 'a-completely-new-password' } }])
})

it('explains a used link and offers a new one', async () => {
  failure = { status: 400, detail: 'This link has expired or was already used. Ask for a new one.' }
  show('/reset-password#old-code')
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'a-completely-new-password' } })
  fireEvent.click(screen.getByRole('button', { name: 'Change password' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('expired or was already used')
  fireEvent.click(screen.getByRole('link', { name: 'Send a new link' }))
  expect(await screen.findByRole('heading', { name: 'Reset your password.' })).toBeInTheDocument()
})

it('does not show the form for a link without a code', async () => {
  show('/reset-password')
  expect(await screen.findByRole('heading', { name: 'This link is incomplete.' })).toBeInTheDocument()
  expect(screen.queryByLabelText('New password')).not.toBeInTheDocument()
})
