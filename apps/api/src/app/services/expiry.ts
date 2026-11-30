import { requireShopPermission } from '../../auth/shopPermissions.js'
import { withTransaction } from '../../database/transaction.js'
import { configuredActiveShopId, expiredIngredientIds, findStockAlertCandidates, lockAlertScope, lockExpiredBatches } from '../models/expiry.js'
import { lockIngredients, setBatchBalances } from '../models/inventory.js'
import { addStockMovements } from '../models/movements.js'
import { writeAudit } from '../models/audit.js'
import { resolveExpiredNotification, synchronizeStockAlerts } from '../models/notifications.js'

export async function checkStockAlerts(shopId: string, userId?: string): Promise<void> {
  await withTransaction(async client => {
    if (userId) await requireShopPermission(userId, shopId, 'inventory.adjust', client)
    const clock = await lockAlertScope(client, shopId)
    if (!clock) return
    const ids = await expiredIngredientIds(client, shopId, clock.today)
    if (ids.length) await lockIngredients(client, shopId, ids)
    const expired = await lockExpiredBatches(client, shopId, clock.today, ids)
    if (expired.length) {
      await setBatchBalances(client, shopId, new Map(expired.map(batch => [batch.batchId, '0'])))
      await addStockMovements(client, shopId, null, 'EXPIRY', 'Batch reached its expiry date.',
        new Map(expired.map(batch => [batch.batchId, '-' + batch.quantity])))
    }
    const stock = await findStockAlertCandidates(client, shopId, clock)
    await synchronizeStockAlerts(client, shopId, [
      ...expired.map(batch => ({
        type: 'EXPIRED' as const, ingredientId: batch.ingredientId, batchId: batch.batchId,
        title: 'Stock expired', message: `${batch.ingredientName} batch ${batch.batchCode} was written off.`,
      })),
      ...stock.map(row => ({
        type: row.type, ingredientId: row.ingredientId, batchId: row.batchId ?? undefined,
        title: row.type === 'EXPIRING' ? 'Stock expiring' : row.type === 'LOW_STOCK' ? 'Low stock' : 'Out of stock',
        message: row.type === 'EXPIRING' ? `${row.ingredientName} batch ${row.batchCode} is approaching expiry.`
          : row.type === 'LOW_STOCK' ? `${row.ingredientName} is at or below its minimum stock.`
          : `${row.ingredientName} has no usable stock.`,
      })),
    ])
  })
}

export async function confirmDisposal(shopId: string, userId: string, notificationId: string): Promise<boolean> {
  return withTransaction(async client => {
    await requireShopPermission(userId, shopId, 'inventory.adjust', client)
    const confirmedAt = await resolveExpiredNotification(client, shopId, notificationId)
    if (!confirmedAt) return false
    await writeAudit(client, {
      shopId, userId, action: 'CONFIRM_EXPIRY_DISPOSAL', tableName: 'notifications', recordId: notificationId,
      before: null, after: { confirmedAt },
    })
    return true
  })
}

export function startStockAlertJob(): () => Promise<void> {
  let active: Promise<void> | undefined
  const run = () => {
    if (active) return
    active = (async () => {
      const shopId = await configuredActiveShopId()
      if (shopId) await checkStockAlerts(shopId)
    })().catch(() => { console.error('Stock alert check failed for the configured shop.') }).finally(() => { active = undefined })
  }
  const timer = setInterval(run, 15 * 60 * 1000)
  timer.unref()
  run()
  return async () => {
    clearInterval(timer)
    await active
  }
}
