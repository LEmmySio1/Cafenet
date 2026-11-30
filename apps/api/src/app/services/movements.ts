import { requireShopPermission } from '../../auth/shopPermissions.js'
import { decimalUnits, formatDecimalUnits } from '../../database/decimals.js'
import { withTransaction } from '../../database/transaction.js'
import { HttpError } from '../../http/errors.js'
import { writeAudit } from '../models/audit.js'
import { lockBatches, lockIngredients, setBatchBalances } from '../models/inventory.js'
import { addStockMovements, getStockBatch, type WasteType } from '../models/movements.js'
import { claimStockOperation } from '../models/stockOperations.js'
import { shopBusinessDate } from '../models/restocks.js'

type Actor = { shopId: string; userId: string }

export async function recordWaste(actor: Actor, ingredientId: string, quantity: string, type: WasteType, reason: string, operationId: string): Promise<void> {
  await withTransaction(async client => {
    await requireShopPermission(actor.userId, actor.shopId, 'inventory.recordWaste', client)
    const amount = decimalUnits(quantity, 3)
    if (await claimStockOperation(client, actor.shopId, actor.userId, operationId, 'WASTE',
      [ingredientId, amount.toString(), type, reason])) return
    const [ingredient] = await lockIngredients(client, actor.shopId, [ingredientId])
    if (!ingredient) throw new HttpError(404, 'Ingredient not found.')
    if (!ingredient.isActive) throw new HttpError(409, 'Choose an active ingredient.')
    const today = await shopBusinessDate(client, actor.shopId)
    const batches = await lockBatches(client, actor.shopId, [ingredientId], today)
    let remaining = amount
    const balances = new Map<string, string>()
    const changes = new Map<string, string>()
    for (const batch of batches) {
      if (remaining === 0n) break
      const onHand = decimalUnits(batch.quantityRemaining, 3)
      const discarded = remaining < onHand ? remaining : onHand
      remaining -= discarded
      balances.set(batch.batchId, formatDecimalUnits(onHand - discarded, 3))
      changes.set(batch.batchId, formatDecimalUnits(-discarded, 3))
    }
    if (remaining !== 0n) throw new HttpError(409, `Not enough usable stock. ${formatDecimalUnits(remaining, 3)} ${ingredient.unitSymbol} is missing.`)
    await setBatchBalances(client, actor.shopId, balances)
    const records = await addStockMovements(client, actor.shopId, actor.userId, type, reason, changes)
    await writeAudit(client, { ...actor, action: 'RECORD_STOCK_WASTE', tableName: 'stock_movements', recordId: records[0]!,
      before: null, after: { ingredientId, quantity, type, reason, movementIds: records } })
  })
}

export async function adjustStock(actor: Actor, batchId: string, quantityChange: string, reason: string, operationId: string): Promise<void> {
  await withTransaction(async client => {
    await requireShopPermission(actor.userId, actor.shopId, 'inventory.adjust', client)
    const change = decimalUnits(quantityChange, 3)
    if (await claimStockOperation(client, actor.shopId, actor.userId, operationId, 'ADJUSTMENT',
      [batchId, change.toString(), reason])) return
    const link = await getStockBatch(client, actor.shopId, batchId)
    if (!link) throw new HttpError(404, 'Batch not found.')
    await lockIngredients(client, actor.shopId, [link.ingredientId])
    const batch = await getStockBatch(client, actor.shopId, batchId, true)
    if (!batch) throw new HttpError(404, 'Batch not found.')
    const quantity = decimalUnits(batch.quantityRemaining, 3) + change
    if (quantity < 0n || quantity > decimalUnits(batch.quantityReceived, 3)) {
      throw new HttpError(409, 'Adjustment would take stock outside the batch limits.')
    }
    if (change > 0n && batch.expiryDate < await shopBusinessDate(client, actor.shopId)) {
      throw new HttpError(409, 'Expired stock cannot be increased.')
    }
    const remaining = formatDecimalUnits(quantity, 3)
    await setBatchBalances(client, actor.shopId, new Map([[batchId, remaining]]))
    const [movementId] = await addStockMovements(client, actor.shopId, actor.userId, 'ADJUSTMENT', reason, new Map([[batchId, quantityChange]]))
    await writeAudit(client, { ...actor, action: 'ADJUST_STOCK', tableName: 'stock_movements', recordId: movementId!,
      before: { quantityRemaining: batch.quantityRemaining }, after: { batchId, quantityRemaining: remaining, quantityChange, reason } })
  })
}
