import { toInt } from './validator'

/**
 * Paginasi gaya Laravel (LengthAwarePaginator).
 *
 * @param delegate  model Prisma, mis. prisma.db.meeting
 * @param args      { where, orderBy, include, select }
 * @returns {{ items: any[], meta: object, links: object }}
 */
export async function paginate(delegate, args, req, perPage = 15) {
  const page = Math.max(1, toInt(req.query?.page, 1))
  const [total, items] = await Promise.all([
    delegate.count({ where: args.where }),
    delegate.findMany({ ...args, skip: (page - 1) * perPage, take: perPage }),
  ])
  const lastPage = Math.max(1, Math.ceil(total / perPage))
  const from = total && items.length ? (page - 1) * perPage + 1 : null
  const to = from ? from + items.length - 1 : null

  const path = `${req.protocol}://${req.get('host')}${req.baseUrl ?? ''}${req.path}`
  const query = { ...req.query }
  const url = (p) => {
    const params = new URLSearchParams()
    for (const [k, v] of Object.entries({ ...query, page: p })) {
      if (Array.isArray(v)) v.forEach((x) => params.append(`${k}[]`, x))
      else if (v !== null && v !== undefined) params.append(k, v)
    }
    return `${path}?${params}`
  }

  return {
    items,
    meta: { current_page: page, from, last_page: lastPage, path, per_page: perPage, to, total },
    links: {
      first: url(1),
      last: url(lastPage),
      prev: page > 1 ? url(page - 1) : null,
      next: page < lastPage ? url(page + 1) : null,
    },
  }
}

/** Ringkasan meta yang dipakai endpoint non-resource (current_page, last_page, total, from, to). */
export const shortMeta = (m) => ({ current_page: m.current_page, last_page: m.last_page, total: m.total, from: m.from, to: m.to })
