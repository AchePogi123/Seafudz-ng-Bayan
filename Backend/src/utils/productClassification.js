/**
 * Tells a dish apart from everything else the menu happens to sell.
 *
 * The storefront ranks its bestsellers by how often guests order something, and a raw count
 * answers that question badly: a cup of rice rides along with almost every platter, and a
 * lemonade outsells any single tray simply because it is cheap. Neither is the dish the
 * kitchen is known for, so neither belongs on a bestseller shelf.
 *
 * The rule is deliberately a blocklist, not an allowlist: admins add categories over time, and
 * a new "Grilled Specials" should earn its place on the shelf the day it starts selling,
 * without anybody remembering to extend a list here first. Only drinks and accompaniments are
 * turned away.
 */

// Anything poured into a cup. Matched against the category and, as a safety net, the product
// name — a lemonade filed by mistake under Value Meals is still a lemonade.
const BEVERAGE_PATTERN =
  /\b(drinks?|beverages?|shakes?|lemonade|juice|coffee|tea|soda|softdrinks?|water|float|frappe|smoothie|milktea|cola|coke|sprite|royal)\b/i;

// Extras that only exist alongside a dish: rice cups, sauces, a few more mussels. Category-level
// only, so a dish whose own name says "with garlic sauce" is not mistaken for a condiment.
const ACCOMPANIMENT_CATEGORY_PATTERN =
  /\b(add[\s-]?ons?|addons?|sides?|extras?|sauces?|condiments?|packaging|utensils?|cutlery|merch(andise)?|supplies)\b/i;

export function isBeverage({ name = '', category = '' } = {}) {
  return BEVERAGE_PATTERN.test(String(category)) || BEVERAGE_PATTERN.test(String(name));
}

export function isAccompaniment({ category = '' } = {}) {
  return ACCOMPANIMENT_CATEGORY_PATTERN.test(String(category));
}

/**
 * True when the product is a dish in its own right — the only thing eligible to be a bestseller.
 */
export function isFoodDish(product = {}) {
  return !isBeverage(product) && !isAccompaniment(product);
}

export const PRODUCT_CLASSIFICATION_PATTERNS = {
  BEVERAGE_PATTERN,
  ACCOMPANIMENT_CATEGORY_PATTERN,
};
