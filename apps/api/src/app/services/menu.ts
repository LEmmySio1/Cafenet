import type { PoolClient } from 'pg'
import { requireShopPermission } from '../../auth/shopPermissions.js'
import { withTransaction } from '../../database/transaction.js'
import { HttpError } from '../../http/errors.js'
import { writeAudit } from '../models/audit.js'
import { lockIngredients } from '../models/inventory.js'
import {
  insertDrink, insertVariant, listDrinks, lockDrink, replaceRecipe, saveDrink, saveVariant,
  type DrinkFields, type RecipeItem, type Variant, type VariantFields,
} from '../models/menu.js'

type Actor = { shopId: string; userId: string }

function duplicateName(label: string) {
  return (error: unknown): never => {
    if (error && typeof error === 'object' && 'code' in error && error.code === '23505') {
      throw new HttpError(409, `A ${label} with this name already exists.`)
    }
    throw error
  }
}

async function requireRecipeIngredients(client: PoolClient, shopId: string, recipes: RecipeItem[][]): Promise<void> {
  if (recipes.some(recipe => recipe.length === 0)) {
    throw new HttpError(409, 'An active size must have at least one recipe ingredient.')
  }
  await validateRecipeIngredients(client, shopId, recipes.flat())
}

async function validateRecipeIngredients(client: PoolClient, shopId: string, recipe: RecipeItem[]): Promise<void> {
  const ids = [...new Set(recipe.map(item => item.ingredientId))]
  if (!ids.length) return
  const ingredients = await lockIngredients(client, shopId, ids)
  if (ingredients.length !== ids.length) throw new HttpError(404, 'Recipe ingredient not found.')
  const archived = ingredients.filter(ingredient => !ingredient.isActive).map(ingredient => ingredient.name)
  if (archived.length) throw new HttpError(409, `Recipe ingredients are archived: ${archived.join(', ')}.`)
}

export async function createDrink(actor: Actor, input: DrinkFields) {
  return withTransaction(async client => {
    await requireShopPermission(actor.userId, actor.shopId, 'menu.manage', client)
    const drink = await insertDrink(client, actor.shopId, input).catch(duplicateName('drink'))
    await writeAudit(client, { ...actor, action: 'CREATE_DRINK', tableName: 'drinks', recordId: drink.drinkId, before: null, after: drink })
    return { ...drink, variants: [] }
  })
}

export async function editDrink(actor: Actor, drinkId: string, input: Partial<DrinkFields> | null) {
  return withTransaction(async client => {
    await requireShopPermission(actor.userId, actor.shopId, 'menu.manage', client)
    const drink = await lockDrink(client, actor.shopId, drinkId)
    if (!drink) throw new HttpError(404, 'Drink not found.')
    if (!input && !drink.isActive) return null
    const next = { ...drink, ...input, isActive: input ? input.isActive ?? drink.isActive : false }
    if (!drink.isActive && next.isActive) {
      const current = (await listDrinks(actor.shopId, drinkId, client))[0]!
      await requireRecipeIngredients(client, actor.shopId, current.variants.filter(variant => variant.isActive).map(variant => variant.recipeItems))
    }
    const updated = await saveDrink(client, actor.shopId, next).catch(duplicateName('drink'))
    await writeAudit(client, { ...actor, action: next.isActive === false && drink.isActive ? 'ARCHIVE_DRINK' : 'UPDATE_DRINK',
      tableName: 'drinks', recordId: drinkId, before: drink, after: updated })
    return input ? (await listDrinks(actor.shopId, drinkId, client))[0]! : null
  })
}

async function withDrink<T>(actor: Actor, drinkId: string, operation: (client: PoolClient) => Promise<T>): Promise<T> {
  return withTransaction(async client => {
    await requireShopPermission(actor.userId, actor.shopId, 'menu.manage', client)
    if (!await lockDrink(client, actor.shopId, drinkId)) throw new HttpError(404, 'Drink not found.')
    return operation(client)
  })
}

async function findVariant(client: PoolClient, actor: Actor, drinkId: string, variantId: string): Promise<Variant> {
  const [drink] = await listDrinks(actor.shopId, drinkId, client)
  const variant = drink?.variants.find(item => item.variantId === variantId)
  if (!variant) throw new HttpError(404, 'Size not found.')
  return variant
}

export async function createVariant(actor: Actor, drinkId: string, input: VariantFields): Promise<Variant> {
  return withDrink(actor, drinkId, async client => {
    if (input.isActive) throw new HttpError(409, 'An active size must have at least one recipe ingredient.')
    const variant = await insertVariant(client, actor.shopId, drinkId, input).catch(duplicateName('size'))
    await writeAudit(client, { ...actor, action: 'CREATE_VARIANT', tableName: 'drink_variants', recordId: variant.variantId,
      before: null, after: variant })
    return variant
  })
}

export async function editVariant(actor: Actor, drinkId: string, variantId: string, input: Partial<VariantFields> | null): Promise<Variant> {
  return withDrink(actor, drinkId, async client => {
    const variant = await findVariant(client, actor, drinkId, variantId)
    if (!input && !variant.isActive) return variant
    const next = { ...variant, ...input, isActive: input ? input.isActive ?? variant.isActive : false }
    if (!variant.isActive && next.isActive) await requireRecipeIngredients(client, actor.shopId, [variant.recipeItems])
    const updated = await saveVariant(client, actor.shopId, drinkId, next).catch(duplicateName('size'))
    await writeAudit(client, { ...actor, action: !next.isActive && variant.isActive ? 'ARCHIVE_VARIANT' : 'UPDATE_VARIANT',
      tableName: 'drink_variants', recordId: variantId, before: variant, after: updated })
    return updated
  })
}

export async function editRecipe(actor: Actor, drinkId: string, variantId: string, items: RecipeItem[]): Promise<Variant> {
  return withDrink(actor, drinkId, async client => {
    const variant = await findVariant(client, actor, drinkId, variantId)
    if (variant.isActive) await requireRecipeIngredients(client, actor.shopId, [items])
    else await validateRecipeIngredients(client, actor.shopId, items)
    const recipeItems = await replaceRecipe(client, actor.shopId, variantId, items)
    await writeAudit(client, { ...actor, action: 'UPDATE_RECIPE', tableName: 'drink_variants', recordId: variantId,
      before: { recipeItems: variant.recipeItems }, after: { recipeItems } })
    return { ...variant, recipeItems }
  })
}
