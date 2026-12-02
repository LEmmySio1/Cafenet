import { createHash } from 'node:crypto'
import { canPerform, requireShopPermission } from '../../auth/shopPermissions.js'
import { decimalUnits, formatDecimalUnits } from '../../database/decimals.js'
import { withTransaction } from '../../database/transaction.js'
import { HttpError } from '../../http/errors.js'
import { writeAudit } from '../models/audit.js'
import { shopBusinessDate } from '../models/restocks.js'
import { lockBatches, lockIngredients, setBatchBalances } from '../models/inventory.js'
import {
  advanceOrder, findCheckout, getOrderDeductions, insertOrder, insertOrderLine, insertOrderPayment, insertOrderReturns,
  lockOrder, lockShopForOrder, lockPayments, lockSellableVariants, markOrderCancelled, nextOrderNumber,
  orderRecipes, readOrderClock, refundOrderPayments, writeOrderStatus, writeOrderUsage, type Disposition, type OrderInput, type StockAllocation,
} from '../models/orders.js'

type Cashier = { shopId: string; userId: string }
const maxMoney = 999_999_999_999n

export async function placeOrder(cashier: Cashier, input: OrderInput): Promise<{ orderId: string; orderNumber: string; warnings: string[] }> {
  return withTransaction(async client => {
    const { shopId, userId } = cashier
    await lockShopForOrder(client, shopId)
    const role = await requireShopPermission(userId, shopId, 'pos.use', client)
    const hash = createHash('sha256').update(JSON.stringify(input)).digest('hex')
    const previous = await findCheckout(shopId, userId, input.checkoutKey, client)
    if (previous) {
      if (previous.checkoutHash !== hash) throw new HttpError(409, 'Checkout details changed. Check the original receipt.')
      return { orderId: previous.orderId, orderNumber: previous.orderNumber, warnings: [] }
    }
    const discount = decimalUnits(input.discountAmount, 2)
    if (discount > 0n) {
      if (!canPerform(role, 'orders.discount')) throw new HttpError(403, 'Only an Owner or Manager can apply a discount.')
      if (!input.discountReason) throw new HttpError(400, 'Enter a reason for the discount.')
    }
    const variantIds = [...new Set(input.lines.map(line => line.variantId))]
    const variants = await lockSellableVariants(client, shopId, variantIds)
    const recipeRows = await orderRecipes(client, shopId, variantIds)
    const recipes = new Map<string, typeof recipeRows>()
    for (const recipe of recipeRows) {
      const items = recipes.get(recipe.variantId) ?? []
      items.push(recipe)
      recipes.set(recipe.variantId, items)
    }

    const requirements = new Map<string, bigint>()
    let subtotal = 0n
    const pricedLines = input.lines.map(line => {
      const variant = variants.find(item => item.variantId === line.variantId)
      if (!variant) throw new HttpError(409, 'A drink size is no longer available.')
      if (!variant.isActive) throw new HttpError(409, `${variant.drinkName} (${variant.variantName}) is no longer available.`)
      const recipe = recipes.get(variant.variantId)
      if (!recipe?.length) throw new HttpError(409, `${variant.drinkName} (${variant.variantName}) has no recipe.`)
      const units = BigInt(line.quantity)
      for (const item of recipe) {
        requirements.set(item.ingredientId, (requirements.get(item.ingredientId) ?? 0n) + decimalUnits(item.quantityRequired, 3) * units)
      }
      const total = decimalUnits(variant.sellingPrice, 2) * units
      subtotal += total
      return { line, variant, recipe, total: formatDecimalUnits(total, 2) }
    })

    if (subtotal > maxMoney || discount > subtotal) throw new HttpError(400, 'Order subtotal or discount is out of range.')
    const total = subtotal - discount
    const tendered = decimalUnits(input.payment.amountTendered, 2)
    if (tendered < total) throw new HttpError(400, 'Amount tendered cannot be less than the total.')
    if (input.payment.method !== 'CASH' && tendered !== total) {
      throw new HttpError(400, 'A non-cash payment must match the order total.')
    }

    const ids = [...requirements.keys()]
    const ingredients = await lockIngredients(client, shopId, ids)
    // Sample the business day after waiting on competing stock operations.
    const clock = await readOrderClock(client, shopId)
    const batches = (await lockBatches(client, shopId, ids, clock.today))
      .map(batch => ({ ...batch, balance: decimalUnits(batch.quantityRemaining, 3) }))
    const stock = new Map<string, bigint>()
    const batchesByIngredient = new Map<string, typeof batches>()
    for (const batch of batches) {
      stock.set(batch.ingredientId, (stock.get(batch.ingredientId) ?? 0n) + batch.balance)
      const entries = batchesByIngredient.get(batch.ingredientId) ?? []
      entries.push(batch)
      batchesByIngredient.set(batch.ingredientId, entries)
    }

    const shortages: string[] = []
    const warnings: string[] = []
    for (const ingredient of ingredients) {
      const needed = requirements.get(ingredient.ingredientId)!
      const have = ingredient.isActive ? stock.get(ingredient.ingredientId) ?? 0n : 0n
      if (have < needed) {
        shortages.push(`${ingredient.name}: ${formatDecimalUnits(needed - have, 3)} ${ingredient.unitSymbol} missing`)
      } else if (have - needed <= decimalUnits(ingredient.minimumStock, 3)) {
        warnings.push(`${ingredient.name}: ${formatDecimalUnits(have - needed, 3)} ${ingredient.unitSymbol} left`)
      }
    }
    if (shortages.length) throw new HttpError(409, `Not enough usable stock. ${shortages.join('; ')}.`)

    const orderNumber = await nextOrderNumber(client, shopId, clock.prefix)
    const totals = {
      subtotal: formatDecimalUnits(subtotal, 2), discountAmount: formatDecimalUnits(discount, 2), totalAmount: formatDecimalUnits(total, 2),
    }
    const orderId = await insertOrder(client, shopId, userId, orderNumber, clock.placedAt, totals)
    const allocations: StockAllocation[] = []
    const updated = new Map<string, string>()
    for (const { line, variant, recipe, total: lineTotal } of pricedLines) {
      const orderItemId = await insertOrderLine(client, shopId, orderId, variant, line, lineTotal)
      for (const item of recipe) {
        let left = decimalUnits(item.quantityRequired, 3) * BigInt(line.quantity)
        for (const batch of batchesByIngredient.get(item.ingredientId) ?? []) {
          if (left === 0n) break
          if (batch.balance === 0n) continue
          const taken = batch.balance < left ? batch.balance : left
          batch.balance -= taken
          left -= taken
          updated.set(batch.batchId, formatDecimalUnits(batch.balance, 3))
          allocations.push({ batchId: batch.batchId, orderItemId, quantityChange: formatDecimalUnits(-taken, 3) })
        }
        if (left !== 0n) throw new Error('Order stock allocation did not reconcile')
      }
    }
    await setBatchBalances(client, shopId, updated)
    await writeOrderUsage(client, shopId, userId, allocations)
    await insertOrderPayment(client, shopId, orderId, userId, input.payment, totals.totalAmount,
      input.payment.method === 'CASH' ? formatDecimalUnits(tendered - total, 2) : null, clock.placedAt)
    await writeOrderStatus(client, shopId, orderId, userId, null, 'PLACED', null)
    await writeAudit(client, {
      ...cashier, action: 'CREATE_ORDER', tableName: 'orders', recordId: orderId, before: null,
      after: { orderNumber, ...totals, paymentMethod: input.payment.method, ...(discount > 0n ? { discountReason: input.discountReason } : {}) },
    })
    await client.query('UPDATE orders SET checkout_key=$2,checkout_hash=$3 WHERE order_id=$1',[orderId,input.checkoutKey,hash])
    return { orderId, orderNumber, warnings }
  })
}

export async function changeOrderStatus(actor: Cashier, orderId: string, next: 'PREPARING' | 'SERVED'): Promise<void> {
  await withTransaction(async client => {
    const { shopId, userId } = actor
    const role = await requireShopPermission(userId, shopId, 'orders.prepare', client)
    const prior = await lockOrder(client, shopId, orderId, userId, canPerform(role, 'orders.cancel'))
    if (!prior) throw new HttpError(404, 'Order not found.')
    if (!((prior === 'PLACED' && next === 'PREPARING') || (prior === 'PREPARING' && next === 'SERVED'))) {
      throw new HttpError(409, 'This order cannot move to the selected status.')
    }
    await advanceOrder(client, shopId, orderId, userId, next)
    await writeOrderStatus(client, shopId, orderId, userId, prior, next, null)
    await writeAudit(client, { ...actor, action: 'UPDATE_ORDER_STATUS', tableName: 'orders', recordId: orderId,
      before: { status: prior }, after: { status: next } })
  })
}

export async function confirmRefund(actor: Cashier, orderId: string, reference: string | null) {
  await withTransaction(async client => {
    const { shopId, userId } = actor
    await requireShopPermission(userId, shopId, 'refunds.approve', client)
    const status = await lockOrder(client, shopId, orderId, userId, true)
    if (status !== 'CANCELLED') throw new HttpError(status ? 409 : 404,'Choose a cancelled order.')
    const payments = await lockPayments(client, shopId, orderId)
    const external = await client.query("SELECT 1 FROM payments WHERE shop_id=$1 AND payment_id=ANY($2::bigint[]) AND payment_method<>'CASH'",[shopId,payments])
    if (external.rowCount && !reference) throw new HttpError(400,'Enter the external refund reference.')
    const recorded = await refundOrderPayments(client, shopId, userId, payments, reference ?? 'Cash returned')
    if (!recorded) throw new HttpError(409,'No refund is outstanding.')
    await writeAudit(client,{...actor,action:'CONFIRM_REFUND',tableName:'orders',recordId:orderId,before:null,after:{reference}})
  })
}

export async function cancelOrder(
  actor: Cashier, orderId: string, reason: string, requestedReturns: Map<string, string>,
): Promise<void> {
  await withTransaction(async client => {
    const { shopId, userId } = actor
    await requireShopPermission(userId, shopId, 'orders.cancel', client)
    const prior = await lockOrder(client, shopId, orderId, userId, true)
    if (!prior) throw new HttpError(404, 'Order not found.')
    if (prior !== 'PLACED' && prior !== 'PREPARING') throw new HttpError(409, 'This order can no longer be cancelled.')
    if (prior === 'PLACED' && requestedReturns.size) throw new HttpError(400, 'Placed orders return safe unused stock automatically.')


    const original = await getOrderDeductions(shopId, orderId, client)
    const ingredientIds = [...new Set(original.map(row => row.ingredientId))]
    if (ingredientIds.length) await lockIngredients(client, shopId, ingredientIds)
    const deductions = await getOrderDeductions(shopId, orderId, client, true)
    if ([...requestedReturns.keys()].some(id => !deductions.some(row => row.movementId === id))) {
      throw new HttpError(400, 'A requested return does not belong to this order.')
    }
    const today = await shopBusinessDate(client, shopId)
    const balances = new Map<string, string>()
    const additions: StockAllocation[] = []
    const disposition: Disposition[] = []
    for (const row of deductions) {
      const used = decimalUnits(row.quantityUsed, 3)
      const requested = prior === 'PLACED' ? used : decimalUnits(requestedReturns.get(row.movementId) ?? '0', 3)
      const balance = decimalUnits(balances.get(row.batchId) ?? row.quantityRemaining, 3)
      const headroom = decimalUnits(row.quantityReceived, 3) - balance
      const expired = row.expiryDate < today
      if (requested > used) throw new HttpError(409, `Return exceeds the original deduction for ${row.ingredientName}.`)
      if (requested > 0n && prior === 'PREPARING' && (expired || requested > headroom)) {
        throw new HttpError(409, `The requested return for batch ${row.batchCode} is no longer safe.`)
      }
      const returned = expired ? 0n : requested > headroom ? headroom : requested
      const limitedBy = returned < requested ? expired ? 'EXPIRED' : 'CAPACITY' : null
      if (returned > 0n) {
        balances.set(row.batchId, formatDecimalUnits(balance + returned, 3))
        additions.push({ batchId: row.batchId, orderItemId: row.orderItemId, quantityChange: formatDecimalUnits(returned, 3) })
      }
      disposition.push({ movementId: row.movementId, batchId: row.batchId, orderItemId: row.orderItemId,
        ingredientId: row.ingredientId, quantityUsed: row.quantityUsed, quantityReturned: formatDecimalUnits(returned, 3),
        quantityKept: formatDecimalUnits(used - returned, 3), limitedBy })
    }
    if (balances.size) await setBatchBalances(client, shopId, balances)
    await insertOrderReturns(client, shopId, userId, reason, additions)
    await markOrderCancelled(client, shopId, orderId, reason)
    await writeOrderStatus(client, shopId, orderId, userId, prior, 'CANCELLED', reason, disposition)
    await writeAudit(client, { ...actor, action: 'CANCEL_ORDER', tableName: 'orders', recordId: orderId,
      before: { status: prior }, after: { status: 'CANCELLED', reason, disposition } })
  })
}
