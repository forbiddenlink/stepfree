import {fileURLToPath} from 'node:url'
import {defineConfig} from 'vitest/config'

export default defineConfig({
  resolve: {alias: {
    '@': fileURLToPath(new URL('./src', import.meta.url)),
    // Next resolves this marker at build time; outside Next it throws on import.
    'server-only': 'next/dist/compiled/server-only/empty.js',
  }},
})
