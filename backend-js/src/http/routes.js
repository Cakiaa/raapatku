import { applyDecorators, Delete as NestDelete, Get as NestGet, HttpCode, Patch as NestPatch, Post as NestPost, Put as NestPut, Req, Res } from '@nestjs/common'
import { notFound } from '../core/http-errors'

/**
 * Dekorator rute dengan status default seperti Laravel (200 untuk semua metode;
 * NestJS default 201 untuk POST). Status lain diberikan eksplisit: Post('x', 201).
 */
export const Get = (path, code = 200) => applyDecorators(NestGet(path), HttpCode(code))
export const Post = (path, code = 200) => applyDecorators(NestPost(path), HttpCode(code))
export const Put = (path) => applyDecorators(NestPut(path), HttpCode(200))
export const Patch = (path) => applyDecorators(NestPatch(path), HttpCode(200))
export const Delete = (path) => applyDecorators(NestDelete(path), HttpCode(200))

/** Argumen handler: (req) atau (req, res) untuk unduhan/teks. */
export const RequestArg = () => Req()
export const ResponseArg = (options) => Res(options)

/** Parse id rute; bukan bilangan bulat positif → 404 (route model binding). */
export function routeId(value) {
  const s = String(value ?? '')
  if (!/^\d+$/.test(s) || Number(s) <= 0) notFound()
  return Number(s)
}

/** Route model binding: cari baris atau 404. */
export async function findOrFail(delegate, id, { where = {}, include } = {}) {
  const row = await delegate.findFirst({ where: { id: routeId(id), ...where }, ...(include ? { include } : {}) })
  if (!row) notFound()
  return row
}
