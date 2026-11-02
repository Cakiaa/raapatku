# RapatKu — Frontend (React + Vite)

SPA untuk Admin & pimpinan sekolah, ditambah halaman publik tautan rapat (`/rapat/:token`) untuk anggota.

```bash
npm install
npm run dev        # http://localhost:5173 dan http://<IP-LAN>:5173; /api & /sanctum diteruskan ke backend :8000
npm test           # Vitest + Testing Library + MSW
npm run lint && npm run build
```

| Folder | Isi |
|---|---|
| `src/pages/invitations/MeetingLinkPage.jsx` | Surat undangan, konfirmasi kehadiran, absen mandiri (publik) |
| `src/pages/attendance/AttendanceSheetPage.jsx` | Daftar hadir siap cetak |
| `src/components/meetings/InvitationLetter.jsx`, `components/documents/LetterParts.jsx` | Surat undangan, kop, blok tanda tangan |
| `src/components/meetings/ShareLinkCard.jsx` | Tautan/QR undangan, pesan & pengingat, tombol cetak (Admin) |
| `src/api/` | Klien API (axios, cookie sesi + CSRF) |
| `public/brand/` | Logo SMAMITA, favicon; opsional `ttd.png` & `stempel.png` untuk tanda tangan digital |

`VITE_API_BASE_URL` dibiarkan kosong (API satu origin). Dokumentasi lengkap: [../docs](../docs/README.md).
