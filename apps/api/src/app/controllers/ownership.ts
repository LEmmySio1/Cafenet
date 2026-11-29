import { isPasswordInput } from '../../auth/passwords.js'
import { requireRouteShop, requireShopPermission } from '../../auth/shopPermissions.js'
import { readBearerToken } from '../../auth/sessions.js'
import { isDatabaseId } from '../../database/ids.js'
import { HttpError } from '../../http/errors.js'
import { readJson } from '../../http/json.js'
import type { Route } from '../../routes.js'
import { writeAudit } from '../models/audit.js'
import { lockMember, updateMember } from '../models/staff.js'
import { verifyCurrentPassword, withLockedAccount } from '../services/accountSettings.js'
import { readFields } from './accountInput.js'

export const transferOwnership: Route['handle'] = async (request, response, principal, params) => {
  const token = readBearerToken(request.headers.authorization)
  if (!principal || !token) throw new HttpError(401, 'Authentication required')
  const userId = principal.userId
  const shopId = await requireRouteShop(userId, params, 'ownership.transfer')
  const { membershipId, currentPassword } = readFields(await readJson(request), ['membershipId', 'currentPassword'])
  if (typeof membershipId !== 'string' || !isDatabaseId(membershipId) || !isPasswordInput(currentPassword)) {
    throw new HttpError(400, 'Choose a manager and enter your current password.')
  }
  await withLockedAccount(userId, token, async (client, profile, hash) => {
    const owner = await lockMember(client, shopId, { userId })
    await requireShopPermission(userId, shopId, 'ownership.transfer', client)
    const manager = await lockMember(client, shopId, { membershipId })
    if (!owner || !manager || manager.status !== 'ACTIVE' || manager.role !== 'MANAGER') {
      throw new HttpError(400, 'Choose an active manager from this shop.')
    }
    const active = await client.query('SELECT user_id FROM users WHERE user_id = $1 AND is_active FOR SHARE', [manager.userId])
    if (!active.rowCount) throw new HttpError(400, 'The selected manager account is disabled.')
    await verifyCurrentPassword(profile.email, currentPassword, hash)
    await updateMember(client, shopId, owner.membershipId, 'MANAGER', 'ACTIVE')
    await updateMember(client, shopId, manager.membershipId, 'OWNER', 'ACTIVE')
    await writeAudit(client, { shopId, userId, tableName: 'shops', recordId: shopId, action: 'TRANSFER_OWNERSHIP',
      before: { ownerMembershipId: owner.membershipId }, after: { ownerMembershipId: manager.membershipId } })
  }, shopId)
  response.writeHead(204).end()
}
