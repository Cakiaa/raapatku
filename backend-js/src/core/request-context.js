import { AsyncLocalStorage } from 'node:async_hooks'

/** Request aktif (padanan helper request() Laravel), dipakai audit log untuk IP & user agent. */
const store = new AsyncLocalStorage()

export function requestContext(req, _res, next) {
  store.run({ req }, () => next())
}

export const currentRequest = () => store.getStore()?.req ?? null
