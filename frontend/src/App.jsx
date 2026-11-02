import { RouterProvider } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'
import { queryClient } from '@/lib/queryClient'
import { AuthProvider } from '@/contexts/AuthContext'
import { router } from '@/routes'

// Di ponsel toast tampil di atas agar tidak menutupi tombol aksi di bagian bawah layar.
const toastPosition = typeof window !== 'undefined' && window.matchMedia?.('(max-width: 640px)').matches ? 'top-center' : 'bottom-right'

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
        <Toaster position={toastPosition} richColors closeButton />
      </AuthProvider>
    </QueryClientProvider>
  )
}
