import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    // The React app calls /api/...; in dev, Vite forwards those to FastAPI.
    proxy: { '/api': process.env.API_URL ?? 'http://localhost:8000' },
  },
})
