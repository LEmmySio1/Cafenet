export type RecipeItem = { ingredientId: string; quantityRequired: string }
export type DrinkVariant = { variantId: string; name: string; sellingPrice: string; isActive: boolean; recipeItems: RecipeItem[] }
export type DrinkInput = { name: string; description: string | null; category: string; isActive?: boolean; imagePath?: string | null }
export type Drink = Omit<DrinkInput, 'isActive'> & { drinkId: string; isActive: boolean; variants: DrinkVariant[] }
export type VariantInput = { name: string; sellingPrice: string; isActive?: boolean }
export type MenuVariant = Pick<DrinkVariant, 'variantId' | 'name' | 'sellingPrice'> & { available: boolean; unavailableReason: string | null }
export type ShopMenu = { timezone: string; currency: string; drinks: (Omit<Drink, 'variants' | 'isActive'> & { variants: MenuVariant[] })[] }
