/**
 * Tells a dish apart from everything else the menu happens to sell.
 *
 * Mirrors `Backend/src/utils/productClassification.js`. The storefront only needs this when the
 * bestseller endpoint cannot be reached and the page falls back to its curated shelf — the
 * ranking itself is always decided on the server, against real order history.
 *
 * Deliberately a blocklist: a category an admin adds later should be eligible for the shelf the
 * day it starts selling. Only drinks and accompaniments are turned away.
 */

const BEVERAGE_PATTERN =
  /\b(drinks?|beverages?|shakes?|lemonade|juice|coffee|tea|soda|softdrinks?|water|float|frappe|smoothie|milktea|cola|coke|sprite|royal)\b/i

const ACCOMPANIMENT_CATEGORY_PATTERN =
  /\b(add[\s-]?ons?|addons?|sides?|extras?|sauces?|condiments?|packaging|utensils?|cutlery|merch(andise)?|supplies)\b/i

export function isBeverage(product: { name?: string; category?: string }): boolean {
  return BEVERAGE_PATTERN.test(product.category || '') || BEVERAGE_PATTERN.test(product.name || '')
}

export function isAccompaniment(product: { category?: string }): boolean {
  return ACCOMPANIMENT_CATEGORY_PATTERN.test(product.category || '')
}

/** True when the product is a dish in its own right — the only thing eligible to be a bestseller. */
export function isFoodDish(product: { name?: string; category?: string }): boolean {
  return !isBeverage(product) && !isAccompaniment(product)
}
