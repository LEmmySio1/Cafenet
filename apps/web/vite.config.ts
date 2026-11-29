import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'
import { defineConfig } from 'vite'

const apiEnvPath = fileURLToPath(new URL('../api/.env', import.meta.url))

export default defineConfig(({ command }) => {
  if (command === 'build') return { plugins: [react()] }

  const portSetting = process.env.PORT ?? parseEnv(readFileSync(apiEnvPath, 'utf8')).PORT
  const port = Number(portSetting)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Set PORT to the API port in apps/api/.env or the development environment.')
  }

  return {
    plugins: [react()],
    server: {
      proxy: {
        '/api': { target: `http://127.0.0.1:${port}`, rewrite: path => path.replace(/^\/api/, '') },
      },
    },
  }
})
