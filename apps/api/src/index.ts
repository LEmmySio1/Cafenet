import { createServer } from 'node:http'
import { createApp } from './app.js'
import { env } from './config/env.js'
import { pool } from './database/database.js'
import { startStockAlertJob } from './app/services/expiry.js'
const server = createServer(createApp())
server.requestTimeout = 15000
server.headersTimeout = 10000
server.listen(env.port, () => console.log(`Coffee Inventory API listening on port ${env.port}`))
const stopAlerts = startStockAlertJob()
function shutdown() {
  const stopped = stopAlerts()
  server.close(() => { void stopped.then(() => pool.end()).then(() => process.exit(0)) })
  setTimeout(() => process.exit(1), 10000).unref()
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
