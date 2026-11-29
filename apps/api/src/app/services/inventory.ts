import { requireShopPermission } from '../../auth/shopPermissions.js'
import { withTransaction } from '../../database/transaction.js'
import { HttpError } from '../../http/errors.js'
import { writeAudit } from '../models/audit.js'
import {
  activeRecipeDrinks, ingredientHasHistory, insertIngredient, insertSupplier, listIngredients,
  lockIngredient, lockSupplier, saveIngredient, saveSupplier, type IngredientInput, type SupplierInput,
} from '../models/inventory.js'

type StaffScope = { shopId: string; userId: string }

function rethrowIngredientError(error: unknown): never {
  if (error && typeof error === 'object' && 'code' in error) {
    if (error.code === '23505') throw new HttpError(409, 'An ingredient with this name already exists.')
    if (error.code === '23503') throw new HttpError(400, 'Choose an existing unit.')
    if (error.code === '23514') throw new HttpError(400, 'Target stock must be at least the minimum stock.')
  }
  throw error
}

export async function createIngredient(scope: StaffScope, input: IngredientInput) {
  return withTransaction(async client => {
    await requireShopPermission(scope.userId, scope.shopId, 'inventory.manage', client)
    const ingredient = await insertIngredient(client, scope.shopId, input).catch(rethrowIngredientError)
    await writeAudit(client, {
      ...scope, action: 'CREATE_INGREDIENT', tableName: 'ingredients', recordId: ingredient.ingredientId,
      before: null, after: ingredient,
    })
    return (await listIngredients(scope.shopId, true, ingredient.ingredientId, client))[0]!
  })
}

export async function editIngredient(scope: StaffScope, ingredientId: string, input: Partial<IngredientInput> | null) {
  return withTransaction(async client => {
    await requireShopPermission(scope.userId, scope.shopId, 'inventory.manage', client)
    const current = await lockIngredient(client, scope.shopId, ingredientId)
    if (!current) throw new HttpError(404, 'Ingredient not found.')
    if (!input && !current.isActive) return null
    if (!input) {
      // Menu writes must lock the ingredient before adding or activating a recipe that uses it.
      const drinks = await activeRecipeDrinks(client, scope.shopId, ingredientId)
      if (drinks.length) throw new HttpError(409, `This ingredient is used by active recipes for: ${drinks.join(', ')}.`)
    } else if (input.unitId && input.unitId !== current.unitId && await ingredientHasHistory(client, scope.shopId, ingredientId)) {
      throw new HttpError(409, 'The base unit cannot change after this ingredient is used in a restock, request, or recipe.')
    }
    const updated = await saveIngredient(client, scope.shopId, { ...current, ...input, isActive: input ? current.isActive : false })
      .catch(rethrowIngredientError)
    await writeAudit(client, {
      ...scope, action: input ? 'UPDATE_INGREDIENT' : 'ARCHIVE_INGREDIENT', tableName: 'ingredients', recordId: ingredientId,
      before: current, after: updated,
    })
    return input ? (await listIngredients(scope.shopId, true, ingredientId, client))[0]! : null
  })
}

export async function createSupplier(scope: StaffScope, input: SupplierInput) {
  return withTransaction(async client => {
    await requireShopPermission(scope.userId, scope.shopId, 'suppliers.manage', client)
    const supplier = await insertSupplier(client, scope.shopId, input)
    await writeAudit(client, {
      ...scope, action: 'CREATE_SUPPLIER', tableName: 'suppliers', recordId: supplier.supplierId,
      before: null, after: supplier,
    })
    return supplier
  })
}

export async function editSupplier(scope: StaffScope, supplierId: string, input: Partial<SupplierInput> | null) {
  return withTransaction(async client => {
    await requireShopPermission(scope.userId, scope.shopId, 'suppliers.manage', client)
    const current = await lockSupplier(client, scope.shopId, supplierId)
    if (!current) throw new HttpError(404, 'Supplier not found.')
    if (!input && !current.isActive) return current
    const supplier = await saveSupplier(client, scope.shopId, { ...current, ...input, isActive: input ? current.isActive : false })
    await writeAudit(client, {
      ...scope, action: input ? 'UPDATE_SUPPLIER' : 'ARCHIVE_SUPPLIER', tableName: 'suppliers', recordId: supplierId,
      before: current, after: supplier,
    })
    return supplier
  })
}
