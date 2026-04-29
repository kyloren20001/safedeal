import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,         // или '0.0.0.0'
    port: 5173,
    proxy: {
      '/auth':     { target: 'http://backend:8000', changeOrigin: true, secure: false },
      '/news':     { target: 'http://backend:8000', changeOrigin: true, secure: false },
      '/register': { target: 'http://backend:8000', changeOrigin: true, secure: false },
      '/login':    { target: 'http://backend:8000', changeOrigin: true, secure: false },
      '/debug':    { target: 'http://backend:8000', changeOrigin: true, secure: false },
      '/metrics':  { target: 'http://backend:8000', changeOrigin: true, secure: false },
    }
  }
})
