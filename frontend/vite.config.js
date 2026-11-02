import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    // Terbuka di jaringan lokal agar HP peserta dapat membuka tautan/QR rapat (mis. http://192.168.x.x:5173).
    host: true,
    port: 5173,
    strictPort: true,
    // API disajikan dari origin yang sama (tanpa CORS, cookie sesi host-only) — sama seperti nginx di produksi.
    proxy: {
      '/api': { target: 'http://127.0.0.1:8000', xfwd: true },
      '/sanctum': { target: 'http://127.0.0.1:8000', xfwd: true },
    },
  },
  build: {
    rollupOptions: {
      output: {
        // Hanya inti React yang dipisah (jarang berubah → cache awet antar-rilis).
        // Library berat (FullCalendar, Recharts) dibiarkan ikut chunk halaman yang memakainya;
        // mengelompokkannya manual membuat chunk tsb ikut di-preload di semua halaman.
        manualChunks(id) {
          if (/node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/.test(id)) return 'react'
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    // jsdom menegakkan CORS; samakan origin dengan API tiruan (MSW) agar test fokus pada perilaku UI.
    // CORS sungguhan diuji di backend (config/cors.php) dan saat uji manual.
    environmentOptions: { jsdom: { url: 'http://localhost:8000/' } },
    globals: true,
    // Lebih longgar dari batas tunggu findBy* (5 detik) agar test tidak terpotong di mesin yang sedang sibuk.
    testTimeout: 15000,
    setupFiles: ['./src/test/setup.js'],
    css: false,
  },
})
