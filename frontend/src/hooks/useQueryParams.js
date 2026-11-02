import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'

/**
 * Filter tabel disimpan di URL (?q=&status=&page=) agar bisa dibagikan,
 * dan tombol kembali browser mengembalikan filter sebelumnya.
 */
export function useQueryParams(defaults = {}) {
  const [params, setParams] = useSearchParams()

  const values = useMemo(() => {
    const out = { ...defaults }
    params.forEach((v, k) => {
      out[k] = v
    })
    return out
  }, [params]) // eslint-disable-line react-hooks/exhaustive-deps

  const set = useCallback(
    (patch, { resetPage = true } = {}) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          Object.entries(patch).forEach(([k, v]) => {
            if (v === undefined || v === null || v === '' || v === defaults[k]) next.delete(k)
            else next.set(k, String(v))
          })
          if (resetPage && !('page' in patch)) next.delete('page')
          return next
        },
        { replace: true },
      )
    },
    [setParams], // eslint-disable-line react-hooks/exhaustive-deps
  )

  return [values, set]
}

/** Buang parameter kosong sebelum dikirim ke API. */
export function cleanParams(obj) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== '' && v !== undefined && v !== null))
}
