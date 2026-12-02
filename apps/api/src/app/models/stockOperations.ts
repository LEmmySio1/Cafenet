import { createHash } from 'node:crypto'
import type { PoolClient } from 'pg'
import { HttpError } from '../../http/errors.js'

type StockOperation = { input_hash: string; restock_id: string | null }

export async function claimStockOperation(
  client: PoolClient, shopId: string, userId: string, operationId: string,
  kind: 'WASTE' | 'ADJUSTMENT' | 'RESTOCK', details: object,
): Promise<StockOperation | undefined> {
  const identity = [shopId, userId, operationId, kind]
  const hash = createHash('sha256').update(JSON.stringify(details)).digest('hex')
  const inserted = await client.query(
    `INSERT INTO stock_operations (shop_id, user_id, operation_id, kind, input_hash)
     VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING`, [...identity, hash],
  )
  if (inserted.rowCount === 1) return
  const { rows: [saved] } = await client.query<StockOperation>(
    'SELECT input_hash, restock_id FROM stock_operations WHERE shop_id=$1 AND user_id=$2 AND operation_id=$3 AND kind=$4',
    identity,
  )
  if (saved?.input_hash !== hash) throw new HttpError(409, 'The details changed after this operation was saved. Check the history before submitting again.')
  return saved
}

export async function attachRestockToOperation(
  client: PoolClient, shopId: string, userId: string, operationId: string, restockId: string,
): Promise<void> {
  await client.query(
    "UPDATE stock_operations SET restock_id=$4 WHERE shop_id=$1 AND user_id=$2 AND operation_id=$3 AND kind='RESTOCK'",
    [shopId, userId, operationId, restockId],
  )
}
