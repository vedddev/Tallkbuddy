import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthPage } from '../pages/AuthPage'
import { ApiError } from '../lib/api'
import { ThemeProvider } from '../contexts/ThemeContext'

const { login, register } = vi.hoisted(() => ({ login: vi.fn(), register: vi.fn() }))
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: null, login, register }),
}))

function renderAuth(path: '/login' | '/register' | `/register#${string}`, from?: string) {
  return render(<ThemeProvider><MemoryRouter initialEntries={[from ? { pathname: path, state: { from } } : path]}><Routes>
    <Route path="/login" element={<AuthPage mode="login" />} />
    <Route path="/register" element={<AuthPage mode="register" />} />
    <Route path="/dashboard" element={<h1>Protected dashboard</h1>} />
  </Routes></MemoryRouter></ThemeProvider>)
}

beforeEach(() => { login.mockReset(); register.mockReset(); localStorage.clear() })
afterEach(() => { cleanup(); document.documentElement.classList.remove('dark') })

describe('authentication pages', () => {
  it('labels fields, reveals the password with a keyboard-operable button, and changes theme', () => {
    renderAuth('/login')
    const password = screen.getByLabelText('Password')
    expect(password).toHaveAttribute('type', 'password')
    const reveal = screen.getByRole('button', { name: 'Show password' })
    reveal.focus()
    fireEvent.click(reveal)
    expect(password).toHaveAttribute('type', 'text')
    expect(screen.getByRole('button', { name: 'Hide password' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Use light theme' }))
    expect(localStorage.getItem('talkbuddy-theme')).toBe('light')
    expect(document.documentElement).not.toHaveClass('dark')
  })

  it('requires valid registration fields and prevents duplicate submission while loading', async () => {
    let finish!: () => void
    register.mockImplementation(() => new Promise<void>((resolve) => { finish = resolve }))
    renderAuth('/register')
    const submit = screen.getByRole('button', { name: 'Create account' })
    const form = submit.closest('form')!
    expect(form.checkValidity()).toBe(false)
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Taylor' } })
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'taylor@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'twelve-character-password' } })
    expect(form.checkValidity()).toBe(true)
    fireEvent.click(submit)
    fireEvent.submit(form)
    expect(await screen.findByRole('button', { name: 'Please wait...' })).toBeDisabled()
    expect(register).toHaveBeenCalledTimes(1)
    finish()
    expect(await screen.findByRole('status')).toHaveTextContent('Account created')
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password')
  })

  it('passes a private beta invitation to registration without changing login', async () => {
    register.mockResolvedValue(undefined)
    renderAuth('/register')
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Taylor' } })
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'taylor@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'twelve-character-password' } })
    fireEvent.change(screen.getByLabelText('Invitation code'), { target: { value: 'sample-invitation-code-for-test' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    await waitFor(() => expect(register).toHaveBeenCalledWith('Taylor', 'taylor@example.com', 'twelve-character-password', 'sample-invitation-code-for-test'))
  })

  it('fills in the code from an invitation link, and ignores other page anchors', () => {
    renderAuth('/register#invite=sample-invitation-code-for-test')
    expect(screen.getByLabelText('Invitation code')).toHaveValue('sample-invitation-code-for-test')
    cleanup()
    renderAuth('/register#main-content')
    expect(screen.getByLabelText('Invitation code')).toHaveValue('')
  })

  it.each([
    ['', 1, 'You need an invitation'],
    ['too-short', 0, 'This invitation doesn’t work'],
    ['sample-invitation-code-for-test', 1, 'This invitation doesn’t work'],
  ])('explains a refused invitation (code %j)', async (code, requests, message) => {
    register.mockRejectedValue(new ApiError(403, 'Invalid or expired invitation'))
    renderAuth('/register')
    fireEvent.change(screen.getByLabelText('Invitation code'), { target: { value: code } })
    fireEvent.submit(screen.getByRole('button', { name: 'Create account' }).closest('form')!)
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(register).toHaveBeenCalledTimes(requests)
  })

  it('shows a helpful login error without navigating away', async () => {
    login.mockRejectedValue(new Error('Incorrect email or password.'))
    renderAuth('/login')
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'taylor@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrong-password' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Incorrect email or password.'))
    expect(screen.getByRole('heading', { name: 'Good to have you back.' })).toBeInTheDocument()
  })

  it('sends an unsafe post-login destination to the local dashboard', async () => {
    login.mockResolvedValue(undefined)
    renderAuth('/login', '//untrusted.example/redirect')
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'taylor@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'sample-password' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByRole('heading', { name: 'Protected dashboard' })).toBeInTheDocument()
    expect(login).toHaveBeenCalledTimes(1)
  })
})
