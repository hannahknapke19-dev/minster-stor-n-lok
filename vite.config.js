import { cloudflare } from '@cloudflare/vite-plugin'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
// The Cloudflare plugin runs the API (server/) and a local copy of the database inside `npm run dev`.
export default defineConfig({
  plugins: [react(), cloudflare()],
})
