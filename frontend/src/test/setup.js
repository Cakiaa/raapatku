import '@testing-library/jest-dom/vitest'
import { afterAll, afterEach, beforeAll, vi } from 'vitest'
import { cleanup, configure } from '@testing-library/react'
import { server } from './server'

// Halaman dimuat lazy; impor pertama (mis. Recharts, Zod) di jsdom bisa melebihi batas default 1 detik.
configure({ asyncUtilTimeout: 5000 })

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
afterEach(() => {
  server.resetHandlers()
  cleanup()
})
afterAll(() => server.close())

// jsdom tidak menyediakan API berikut; dibutuhkan Radix & Recharts.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver = globalThis.ResizeObserver ?? ResizeObserverStub
window.matchMedia =
  window.matchMedia ??
  vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
  }))
Element.prototype.scrollIntoView = Element.prototype.scrollIntoView ?? vi.fn()
Element.prototype.hasPointerCapture = Element.prototype.hasPointerCapture ?? (() => false)
