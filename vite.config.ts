import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  base: process.env.PAGES_BASE_PATH || '/',
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'firebase-transport', test: /\/node_modules\/@firebase\/webchannel-wrapper\// },
            { name: 'firestore', test: /\/node_modules\/@firebase\/firestore\// },
          ],
        },
      },
    },
  },
})
