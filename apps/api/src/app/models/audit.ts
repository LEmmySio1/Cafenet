import type { PoolClient } from 'pg'

export async function writeAudit(client: PoolClient, entry: {
  shopId: string | null; userId: string | null; action: string; tableName: string; recordId: string
  before: object | null; after: object | null
}): Promise<void> {
  await client.query(
    `INSERT INTO audit_logs (shop_id, user_id, action, table_name, record_id, old_values, new_values)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [entry.shopId, entry.userId, entry.action, entry.tableName, entry.recordId, entry.before, entry.after])
}
