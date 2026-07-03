/// <reference types="vitest" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Honour an externally assigned port (e.g. preview tooling); default 5173.
    port: Number(process.env.PORT) || 5173,
  },
  resolve: {
    alias: {
      '@slar-crm/shared': path.resolve(__dirname, './src/shared')
    }
  },
  test: {
    environment: 'node',
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
  },
})
