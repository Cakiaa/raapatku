import { describe as describeMinute } from '../src/services/arsip-berkas.client'

test('keterangan Arsip Berkas tidak melebihi 255 karakter', () => {
  const long = 'x'.repeat(300)
  const text = describeMinute({ judul_rapat: long, kode_rapat: 'RPT-1', tempat: long, pimpinan_rapat: long, notulis: long, versi: 1 })
  expect([...text]).toHaveLength(255)
})
