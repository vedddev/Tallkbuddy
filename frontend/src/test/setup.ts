import '@testing-library/jest-dom/vitest'
import { configure } from '@testing-library/react'
import { vi } from 'vitest'

// Pages load lazily; the first load can pass the default one second when every test file runs at once.
configure({ asyncUtilTimeout: 4000 })

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation(() => ({ matches: false, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() })),
})
Object.defineProperty(window, 'speechSynthesis', { writable: true, value: { cancel: vi.fn(), speak: vi.fn() } })

// Node's Request rejects jsdom's AbortSignal during React Router data navigation.
// Browser navigation uses a matching Request/AbortSignal pair; the test shim only
// removes the incompatible signal at this boundary.
const NativeRequest = globalThis.Request
if (NativeRequest) {
  globalThis.Request = class extends NativeRequest {
    constructor(input: RequestInfo | URL, init?: RequestInit) {
      super(input, init ? { ...init, signal: undefined } : init)
    }
  }
}

// jsdom does not implement the native dialog methods used for focus management.
if (!HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
}
