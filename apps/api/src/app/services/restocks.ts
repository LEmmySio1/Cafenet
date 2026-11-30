import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { requireShopPermission } from '../../auth/shopPermissions.js'
import { withTransaction } from '../../database/transaction.js'
import { HttpError } from '../../http/errors.js'
import { writeAudit } from '../models/audit.js'
import { lockIngredients, lockSupplier } from '../models/inventory.js'
import { attachRestockToOperation, claimStockOperation } from '../models/stockOperations.js'
import { createShopNotification } from '../models/notifications.js'
import {
  insertRestock, insertRestockBatch, insertRestockRequest, lockRestockRequest, readRestockRequests,
  readRestocks, setRestockReview, shopBusinessDate,
  type RequestInput, type RestockInput, type ReviewStatus,
} from '../models/restocks.js'

type Actor = { shopId: string; userId: string }

async function requireActiveIngredients(client: PoolClient, shopId: string, items: { ingredientId: string }[]): Promise<void> {
  const ids = [...new Set(items.map(item => item.ingredientId))]
  const ingredients = await lockIngredients(client, shopId, ids)
  if (ingredients.length !== ids.length) throw new HttpError(404, 'Ingredient not found.')
  if (ingredients.some(ingredient => !ingredient.isActive)) throw new HttpError(409, 'Choose active ingredients.')
}

export async function receiveRestock(actor: Actor, { operationId, ...input }: RestockInput & { operationId: string }) {
  return withTransaction(async client => {
    const { shopId, userId } = actor
    await requireShopPermission(userId, shopId, 'inventory.receive', client)
    const replay = await claimStockOperation(client, shopId, userId, operationId, 'RESTOCK', input)
    if (replay) {
      if (!replay.restock_id) throw new Error('Saved delivery has no linked restock')
      return (await readRestocks(shopId, replay.restock_id, client))[0]!
    }
    if (input.supplierId) {
      const supplier = await lockSupplier(client, shopId, input.supplierId)
      if (!supplier) throw new HttpError(404, 'Supplier not found.')
      if (!supplier.isActive) throw new HttpError(409, 'Choose an active supplier.')
    }
    await requireActiveIngredients(client, shopId, input.items)
    const today = await shopBusinessDate(client, shopId)
    if (input.items.some(item => item.expiryDate < today)) throw new HttpError(400, 'An expiry date cannot be in the past.')
    const restockId = await insertRestock(client, shopId, userId, input)
    await attachRestockToOperation(client, shopId, userId, operationId, restockId)
    for (const item of input.items) await insertRestockBatch(client, shopId, userId, restockId, item, item.batchCode ?? randomUUID())
    const restock = (await readRestocks(shopId, restockId, client))[0]!
    await createShopNotification(client, shopId, 'notifications.view', {
      type: 'RESTOCK_RECEIVED', title: 'Restock received', message: `Restock ${restockId} added ${input.items.length} stock batch(es).`,
    })
    await writeAudit(client, { ...actor, action: 'RECEIVE_RESTOCK', tableName: 'restocks', recordId: restockId, before: null, after: restock })
    return restock
  })
}

export async function createRestockRequest(actor: Actor, input: RequestInput) {
  return withTransaction(async client => {
    const { shopId, userId } = actor
    await requireShopPermission(userId, shopId, 'restockRequests.create', client)
    await requireActiveIngredients(client, shopId, input.items)
    const requestId = await insertRestockRequest(client, shopId, userId, input)
    const request = (await readRestockRequests(shopId, null, requestId, client))[0]!
    await createShopNotification(client, shopId, 'restockRequests.review', {
      type: 'RESTOCK_REQUEST', title: 'Restock requested', message: `Restock request ${requestId} is ready for review.`,
    })
    await writeAudit(client, { ...actor, action: 'CREATE_RESTOCK_REQUEST', tableName: 'restock_requests', recordId: requestId,
      before: null, after: request })
    return request
  })
}

export async function reviewRestockRequest(actor: Actor, requestId: string, status: ReviewStatus, reviewNotes: string | null) {
  return withTransaction(async client => {
    const { shopId, userId } = actor
    await requireShopPermission(userId, shopId, 'restockRequests.review', client)
    const prior = await lockRestockRequest(client, shopId, requestId)
    if (!prior) throw new HttpError(404, 'Restock request not found.')
    if (prior !== 'PENDING') throw new HttpError(409, 'Only a pending request can be reviewed.')
    await setRestockReview(client, shopId, requestId, userId, status, reviewNotes)
    const request = (await readRestockRequests(shopId, null, requestId, client))[0]!
    await writeAudit(client, { ...actor, action: 'REVIEW_RESTOCK_REQUEST', tableName: 'restock_requests', recordId: requestId,
      before: { status: prior }, after: { status, reviewNotes } })
    return request
  })
}
