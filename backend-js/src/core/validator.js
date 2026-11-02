import { DateTime } from 'luxon'
import { ValidationError } from './http-errors'
import { isValidDate, now, parseDate } from './dates'

/**
 * Validator bergaya Laravel: aturan string ('required', 'max:255', 'in:a,b') atau objek aturan kustom
 * (exists, unique, password, regex). Pesan default memakai template bahasa Inggris Laravel dengan nama
 * atribut kustom, sehingga respons 422 identik dengan backend PHP.
 *
 * @example
 *   const data = await validate(input, { title: ['required', 'string', 'max:255'] }, { attributes: { title: 'judul' } })
 */

const MESSAGES = {
  required: 'The :attribute field is required.',
  present: 'The :attribute field must be present.',
  required_if: 'The :attribute field is required when :other is :value.',
  string: 'The :attribute field must be a string.',
  integer: 'The :attribute field must be an integer.',
  numeric: 'The :attribute field must be a number.',
  boolean: 'The :attribute field must be true or false.',
  array: 'The :attribute field must be an array.',
  email: 'The :attribute field must be a valid email address.',
  in: 'The selected :attribute is invalid.',
  exists: 'The selected :attribute is invalid.',
  unique: 'The :attribute has already been taken.',
  date: 'The :attribute field must be a valid date.',
  date_format: 'The :attribute field must match the format :format.',
  after: 'The :attribute field must be a date after :date.',
  after_or_equal: 'The :attribute field must be a date after or equal to :date.',
  url: 'The :attribute field must be a valid URL.',
  regex: 'The :attribute field format is invalid.',
  alpha_dash: 'The :attribute field must only contain letters, numbers, dashes, and underscores.',
  distinct: 'The :attribute field has a duplicate value.',
  file: 'The :attribute field must be a file.',
  mimes: 'The :attribute field must be a file of type: :values.',
  'min.string': 'The :attribute field must be at least :min characters.',
  'min.numeric': 'The :attribute field must be at least :min.',
  'min.array': 'The :attribute field must have at least :min items.',
  'min.file': 'The :attribute field must be at least :min kilobytes.',
  'max.string': 'The :attribute field must not be greater than :max characters.',
  'max.numeric': 'The :attribute field must not be greater than :max.',
  'max.array': 'The :attribute field must not have more than :max items.',
  'max.file': 'The :attribute field must not be greater than :max kilobytes.',
  'password.min': 'The :attribute field must be at least :min characters.',
  'password.letters': 'The :attribute field must contain at least one letter.',
  'password.numbers': 'The :attribute field must contain at least one number.',
}

const LUXON_FORMATS = { 'Y-m-d': 'yyyy-MM-dd', 'H:i': 'HH:mm', 'Y-m-d H:i': 'yyyy-MM-dd HH:mm' }
const IMPLICIT = new Set(['required', 'required_if', 'present'])

const isEmpty = (v) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && v.length === 0)
const isFile = (v) => v && typeof v === 'object' && Buffer.isBuffer(v.buffer) && 'originalname' in v

export const isIntegerLike = (v) =>
  (typeof v === 'number' && Number.isInteger(v)) || (typeof v === 'string' && /^[+-]?\d+$/.test(v.trim()))
const isNumericLike = (v) => (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v)))
export const BOOLEAN_VALUES = [true, false, 0, 1, '0', '1']

// ---------- Objek aturan kustom ----------

/** Rule::exists(table, column)->where(...): `check(value)` async → boolean. */
export const exists = (check) => ({ name: 'exists', check })
/** Rule::unique(...)->ignore(id): `check(value)` async → true bila BELUM dipakai. */
export const unique = (check) => ({ name: 'unique', check })
/** Password::min(n)->letters()->numbers() */
export const password = ({ min = 8, letters = false, numbers = false } = {}) => ({ name: 'password', min, letters, numbers })
export const regex = (pattern) => ({ name: 'regex', pattern })
export const inList = (values) => `in:${values.join(',')}`

// ---------- Akses data bertingkat ----------

function has(data, path) {
  let cur = data
  for (const part of path.split('.')) {
    if (cur === null || typeof cur !== 'object' || !(part in cur)) return false
    cur = cur[part]
  }
  return true
}

function get(data, path) {
  let cur = data
  for (const part of path.split('.')) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined
    cur = cur[part]
  }
  return cur
}

function set(target, path, value) {
  const parts = path.split('.')
  let cur = target
  parts.forEach((part, i) => {
    const last = i === parts.length - 1
    if (last) {
      cur[part] = value
      return
    }
    const nextIsIndex = /^\d+$/.test(parts[i + 1])
    if (cur[part] === undefined || cur[part] === null || typeof cur[part] !== 'object') cur[part] = nextIsIndex ? [] : {}
    cur = cur[part]
  })
}

/** 'items.*.title' → ['items.0.title', 'items.1.title'] berdasarkan data. */
function expand(pattern, data) {
  if (!pattern.includes('*')) return [pattern]
  const [head, ...rest] = pattern.split('.*')
  const tail = rest.join('.*')
  const arr = get(data, head)
  if (!arr || typeof arr !== 'object') return []
  return Object.keys(arr).flatMap((i) => expand(`${head}.${i}${tail}`, data))
}

function wildcardOf(concrete, patterns) {
  return patterns.find((p) => new RegExp(`^${p.replace(/\./g, '\\.').replace(/\*/g, '[^.]+')}$`).test(concrete))
}

// ---------- Validator ----------

function parseRule(rule) {
  if (typeof rule !== 'string') return { name: rule.name, params: [], rule }
  const idx = rule.indexOf(':')
  if (idx === -1) return { name: rule, params: [] }
  const name = rule.slice(0, idx)
  const raw = rule.slice(idx + 1)
  return { name, params: name === 'regex' ? [raw] : raw.split(',') }
}

function sizeType(names) {
  if (names.includes('file')) return 'file'
  if (names.includes('array')) return 'array'
  if (names.includes('integer') || names.includes('numeric')) return 'numeric'
  return 'string'
}

function sizeOf(value, type) {
  if (type === 'file') return isFile(value) ? value.size / 1024 : 0
  if (type === 'array') return Array.isArray(value) ? value.length : 0
  if (type === 'numeric') return Number(value)
  return [...String(value ?? '')].length
}

function timestamp(value, format) {
  if (value === null || value === undefined || value === '') return null
  if (format && LUXON_FORMATS[format]) {
    const d = DateTime.fromFormat(String(value), LUXON_FORMATS[format], { zone: 'utc' })
    return d.isValid ? d.toMillis() : null
  }
  if (/^\d{1,2}:\d{2}$/.test(String(value))) {
    const [h, m] = String(value).split(':').map(Number)
    const today = new Date(now())
    today.setUTCHours(h, m, 0, 0)
    return today.getTime()
  }
  if (!isValidDate(value)) return null
  return parseDate(value).getTime()
}

export async function validate(input, rules, { attributes = {}, messages = {}, after } = {}) {
  const data = input ?? {}
  const errors = {}
  const patterns = Object.keys(rules)
  const addError = (field, msg) => {
    ;(errors[field] ??= []).push(msg)
  }

  const attributeName = (field) => {
    if (attributes[field]) return attributes[field]
    const wildcard = wildcardOf(field, patterns.filter((p) => p.includes('*')))
    if (wildcard && attributes[wildcard]) return attributes[wildcard]
    return field.includes('.') ? field : field.replace(/_/g, ' ')
  }

  const message = (field, key, rawRuleName, replacements = {}) => {
    const wildcard = wildcardOf(field, patterns.filter((p) => p.includes('*')))
    const custom = messages[`${field}.${rawRuleName}`] ?? (wildcard ? messages[`${wildcard}.${rawRuleName}`] : undefined)
    let text = custom ?? MESSAGES[key] ?? `The :attribute field is invalid.`
    const all = { attribute: attributeName(field), ...replacements }
    for (const [k, v] of Object.entries(all)) text = text.replaceAll(`:${k}`, String(v))
    return text
  }

  for (const pattern of patterns) {
    const list = (Array.isArray(rules[pattern]) ? rules[pattern] : String(rules[pattern]).split('|')).filter(Boolean).map(parseRule)
    const names = list.map((r) => r.name)
    const fields = expand(pattern, data)
    // Pola tanpa wildcard tetap divalidasi walau kunci tidak ada (untuk required/present).
    for (const field of fields) {
      const present = has(data, field)
      const value = get(data, field)

      if (names.includes('sometimes') && !present) continue
      const nullable = names.includes('nullable')

      for (const r of list) {
        const { name, params } = r
        if (['sometimes', 'nullable', 'bail'].includes(name)) continue

        // Padanan Validator::isValidatable(): aturan non-implisit dilewati bila kunci tidak ada,
        // berisi string kosong, atau null pada atribut nullable. Null tanpa nullable tetap divalidasi.
        if (!IMPLICIT.has(name)) {
          if (!present) continue
          if (typeof value === 'string' && value.trim() === '') continue
          if (nullable && value === null) continue
        }

        let failed = false
        const fail = (key = name, rep = {}) => {
          failed = true
          addError(field, message(field, key, name, rep))
        }
        // shouldStopValidating(): aturan implisit yang gagal (atau `bail`) menghentikan validasi atribut ini.
        const stop = () => failed && (IMPLICIT.has(name) || names.includes('bail'))

        switch (name) {
          case 'required':
            if (!present || isEmpty(value)) fail()
            break
          case 'present':
            if (!present) fail()
            break
          case 'required_if': {
            const [other, ...vals] = params
            const otherValue = get(data, other)
            if (vals.map(String).includes(String(otherValue)) && isEmpty(value)) {
              fail('required_if', { other: attributeName(other), value: otherValue })
            }
            break
          }
          case 'string':
            if (typeof value !== 'string') fail()
            break
          case 'integer':
            if (!isIntegerLike(value)) fail()
            break
          case 'numeric':
            if (!isNumericLike(value)) fail()
            break
          case 'boolean':
            if (!BOOLEAN_VALUES.includes(value)) fail()
            break
          case 'array':
            if (!Array.isArray(value) && !(value && typeof value === 'object' && !isFile(value))) fail()
            break
          case 'email':
            if (typeof value !== 'string' || !/^[^\s@]+@[^\s@]+$/.test(value)) fail()
            break
          case 'in':
            if (Array.isArray(value) || value === null || !params.includes(String(typeof value === 'boolean' ? Number(value) : value))) fail()
            break
          case 'date':
            if (!isValidDate(value)) fail()
            break
          case 'date_format': {
            const f = LUXON_FORMATS[params[0]]
            const ok = typeof value === 'string' && f && DateTime.fromFormat(value, f).isValid && DateTime.fromFormat(value, f).toFormat(f) === value
            if (!ok) fail('date_format', { format: params[0] })
            break
          }
          case 'after':
          case 'after_or_equal': {
            const [param] = params
            const otherFormat = list.find((x) => x.name === 'date_format')?.params[0]
            const mine = timestamp(value, otherFormat)
            // Parameter = nama field lain (bila ada di data) atau tanggal literal. Field lain yang kosong → lolos.
            const ref = has(data, param) ? timestamp(get(data, param), otherFormat) : timestamp(param)
            if (mine === null) {
              fail(name, { date: attributeName(param) })
              break
            }
            if (ref === null) break
            if (name === 'after' ? !(mine > ref) : !(mine >= ref)) fail(name, { date: has(data, param) ? attributeName(param) : param })
            break
          }
          case 'url': {
            let ok = false
            try {
              const u = new URL(String(value))
              const protocols = params.length ? params : ['http', 'https']
              ok = protocols.includes(u.protocol.replace(':', '')) && Boolean(u.hostname)
            } catch {
              ok = false
            }
            if (!ok) fail()
            break
          }
          case 'regex': {
            const pattern = r.rule?.pattern ?? new RegExp(params[0].replace(/^\/(.*)\/([a-z]*)$/, '$1'))
            if (typeof value !== 'string' || !pattern.test(value)) fail()
            break
          }
          case 'alpha_dash':
            if (typeof value !== 'string' || !/^[\p{L}\p{M}\p{N}_-]+$/u.test(value)) fail()
            break
          case 'distinct': {
            const wildcard = wildcardOf(field, patterns.filter((p) => p.includes('*'))) ?? pattern
            const siblings = expand(wildcard, data).filter((f) => f !== field).map((f) => String(get(data, f)))
            if (siblings.includes(String(value))) fail()
            break
          }
          case 'min':
          case 'max': {
            const type = sizeType(names)
            const limit = Number(params[0])
            const size = sizeOf(value, type)
            if (name === 'min' ? size < limit : size > limit) fail(`${name}.${type}`, { [name]: params[0] })
            break
          }
          case 'file':
            if (!isFile(value)) fail()
            break
          case 'mimes':
            if (!isFile(value) || !params.includes(value.detectedExtension)) fail('mimes', { values: params.join(', ') })
            break
          case 'password': {
            const { min, letters, numbers } = r.rule
            if (typeof value !== 'string') {
              fail('string')
              break
            }
            if ([...value].length < min) fail('password.min', { min })
            if (letters && !/\p{L}/u.test(value)) fail('password.letters')
            if (numbers && !/\p{N}/u.test(value)) fail('password.numbers')
            break
          }
          case 'exists':
            if (!(await r.rule.check(value))) fail()
            break
          case 'unique':
            if (!(await r.rule.check(value))) fail()
            break
          default:
            throw new Error(`Aturan validasi tidak dikenal: ${name}`)
        }
        if (stop()) break
      }
    }
  }

  const bag = {
    add: addError,
    has: (field) => Boolean(errors[field]),
    hasAny: (fields) => fields.some((f) => errors[f]),
  }
  if (after) await after(bag, data)

  if (Object.keys(errors).length) throw new ValidationError(errors)
  return validatedData(data, patterns)
}

/**
 * Data tervalidasi: hanya kunci yang punya aturan. Elemen array yang punya aturan bertingkat
 * hanya menyertakan kunci tervalidasi (excludeUnvalidatedArrayKeys).
 */
function validatedData(data, patterns) {
  const out = {}
  const nestedParents = new Set(patterns.filter((p) => p.includes('.')).map((p) => p.split('.')[0]))
  for (const pattern of patterns) {
    if (pattern.includes('.')) continue
    if (!has(data, pattern)) continue
    const value = get(data, pattern)
    const objectChildren = patterns.some((p) => p.startsWith(`${pattern}.*.`))
    if (nestedParents.has(pattern) && Array.isArray(value) && objectChildren) {
      out[pattern] = Array.isArray(value) ? [] : {}
      continue
    }
    out[pattern] = value
  }
  for (const pattern of patterns.filter((p) => p.includes('.*.'))) {
    for (const field of expand(pattern, data)) {
      if (has(data, field)) set(out, field, get(data, field))
    }
  }
  // Rapikan array yang barisnya tidak memiliki kunci tervalidasi sama sekali.
  for (const key of Object.keys(out)) {
    if (Array.isArray(out[key])) out[key] = out[key].map((x) => (x === undefined ? {} : x))
  }
  return out
}

// ---------- Helper pembacaan input (padanan $request->boolean(), ->integer(), ->filled()) ----------

export const filled = (v) => !isEmpty(v)

export function toBool(v) {
  if (typeof v === 'boolean') return v
  if (v === null || v === undefined) return false
  return ['1', 'true', 'on', 'yes'].includes(String(v).toLowerCase())
}

export function toInt(v, def = 0) {
  const n = Number.parseInt(String(v ?? ''), 10)
  return Number.isNaN(n) ? def : n
}
