import { unix } from './dates'

/**
 * Pembatas laju (padanan RateLimiter Laravel), disimpan di memori proses.
 * Cocok untuk satu proses API; untuk beberapa instance di belakang load balancer
 * jalankan satu proses atau ganti store ini dengan Redis.
 */
class RateLimiterStore {
  constructor() {
    this.hits = new Map()
  }

  entry(key) {
    const e = this.hits.get(key)
    if (e && e.resetAt <= unix()) {
      this.hits.delete(key)
      return null
    }
    return e ?? null
  }

  attempts(key) {
    return this.entry(key)?.count ?? 0
  }

  tooManyAttempts(key, max) {
    return this.attempts(key) >= max
  }

  hit(key, decaySeconds = 60) {
    const e = this.entry(key) ?? { count: 0, resetAt: unix() + decaySeconds }
    e.count += 1
    this.hits.set(key, e)
    return e.count
  }

  availableIn(key) {
    const e = this.entry(key)
    return e ? Math.max(0, e.resetAt - unix()) : 0
  }

  clear(key) {
    this.hits.delete(key)
  }

  reset() {
    this.hits.clear()
  }
}

export const RateLimiter = new RateLimiterStore()

/**
 * Limiter bernama (AppServiceProvider::boot). Setiap entri: [maxPerMinute, keyFn].
 * Sekolah sering berbagi satu IP publik (NAT): batas per IP longgar, batas ketat per akun/token.
 */
export const limiters = {
  api: (req) => [[120, `api:${req.user?.id ?? req.ip}`]],
  login: (req) => [
    [300, `login-ip:${req.ip}`],
    [10, `login-email:${String(req.body?.email ?? '').toLowerCase()}|${req.ip}`],
  ],
  invitation: (req) => [
    [30, `inv-token:${req.params?.token ?? req.body?.token ?? ''}|${req.ip}`],
    [600, `inv-ip:${req.ip}`],
  ],
  // Tautan rapat dipakai bersama seluruh peserta (sering dari satu IP sekolah) dan dipantau berkala.
  meetingLink: (req) => [
    [600, `meeting-link:${req.params?.token ?? ''}|${req.ip}`],
    [1200, `meeting-link-ip:${req.ip}`],
  ],
  appInfo: (req) => [[60, `app-info:${req.ip}`]],
  webhook: (req) => [[600, `webhook:${req.ip}`]],
}

/** true bila masih diizinkan; mencatat hit untuk setiap batas. */
export function attempt(name, req) {
  const rules = limiters[name](req)
  for (const [max, key] of rules) {
    if (RateLimiter.tooManyAttempts(`throttle:${key}`, max)) {
      return { allowed: false, retryAfter: RateLimiter.availableIn(`throttle:${key}`) }
    }
  }
  for (const [, key] of rules) RateLimiter.hit(`throttle:${key}`, 60)
  return { allowed: true }
}
