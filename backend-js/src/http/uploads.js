import { Injectable } from '@nestjs/common'
import multer from 'multer'
import { fileTypeFromBuffer } from 'file-type'
import { config } from '../config'
import { ValidationError } from '../core/http-errors'

/** Berkas Office lama (CFB/OLE) dikenali dari isinya sebagai "cfb"; jenis pastinya dari ekstensi. */
const LEGACY_OFFICE = { doc: 'application/msword', xls: 'application/vnd.ms-excel', ppt: 'application/vnd.ms-powerpoint' }

/** Aturan validasi lampiran: file, max:<ATTACHMENT_MAX_KB>, mimes:<daftar>. */
export const uploadRules = () => ['required', 'file', `max:${config.rapatku.attachments.max_kb}`, `mimes:${config.rapatku.attachments.mimes.join(',')}`]

/**
 * Menerima satu berkas field "file" ke memori, lalu menentukan ekstensi & MIME dari ISI berkas
 * (bukan nama), seperti aturan `mimes` Laravel (fileinfo). Hasil: req.file.detectedExtension/detectedMime.
 */
@Injectable()
export class UploadedFileInterceptor {
  async intercept(context, next) {
    const http = context.switchToHttp()
    const req = http.getRequest()
    const res = http.getResponse()
    // Batas multer sedikit di atas batas validasi agar pelanggaran ukuran menjadi pesan 422 yang rapi.
    const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: (config.rapatku.attachments.max_kb + 1024) * 1024, files: 1 } }).single('file')

    await new Promise((resolve, reject) =>
      upload(req, res, (error) => {
        if (!error) return resolve()
        if (error.code === 'LIMIT_FILE_SIZE') {
          return reject(new ValidationError({ file: [`Berkas melebihi batas ${config.rapatku.attachments.max_kb} KB.`] }))
        }
        if (error.code === 'LIMIT_UNEXPECTED_FILE') return resolve()
        return reject(error)
      }),
    )

    if (req.file) {
      const detected = await fileTypeFromBuffer(req.file.buffer)
      const ext = String(req.file.originalname.split('.').pop() ?? '').toLowerCase()
      if (detected?.ext === 'cfb' && LEGACY_OFFICE[ext]) {
        req.file.detectedExtension = ext
        req.file.detectedMime = LEGACY_OFFICE[ext]
      } else if (detected) {
        req.file.detectedExtension = detected.ext
        req.file.detectedMime = detected.mime
      }
    }
    return next.handle()
  }
}
