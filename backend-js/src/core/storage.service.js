import fs from 'node:fs/promises'
import path from 'node:path'
import { Injectable } from '@nestjs/common'
import { config } from '../config'
import { randomString } from './crypto'

/** Disk privat untuk lampiran. Unduhan selalu lewat controller (cek otorisasi), tidak pernah publik. */
@Injectable()
export class StorageService {
  root() {
    return path.resolve(config.storage.root)
  }

  resolve(relative) {
    const full = path.resolve(this.root(), relative)
    if (!full.startsWith(this.root() + path.sep)) throw new Error('Path berkas tidak valid.')
    return full
  }

  /** Simpan berkas unggahan dengan nama acak (seperti $file->store($dir)). Mengembalikan path relatif. */
  async store(file, dir) {
    const name = `${randomString(40)}.${file.detectedExtension || 'bin'}`
    const relative = `${dir}/${name}`
    const full = this.resolve(relative)
    await fs.mkdir(path.dirname(full), { recursive: true })
    await fs.writeFile(full, file.buffer)
    return relative
  }

  async exists(relative) {
    try {
      await fs.access(this.resolve(relative))
      return true
    } catch {
      return false
    }
  }

  async read(relative) {
    return fs.readFile(this.resolve(relative))
  }
}

/** Header Content-Disposition untuk unduhan (nama berkas UTF-8 aman). */
export function contentDisposition(filename) {
  const ascii = String(filename).replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`
}

/** Kirim buffer sebagai unduhan. */
export function sendDownload(res, buffer, filename, contentType = 'application/octet-stream') {
  res.setHeader('Content-Type', contentType)
  res.setHeader('Content-Disposition', contentDisposition(filename))
  res.setHeader('Content-Length', buffer.length)
  res.end(buffer)
}
