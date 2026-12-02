/**
 * What counts as a dish — the rule that decides who is eligible to be a bestseller.
 *   node --test src/test/productClassification.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { isAccompaniment, isBeverage, isFoodDish } from '../utils/productClassification.js';

// The live menu's own categories, so a rename on either side shows up here.
const MENU_CATEGORIES = [
  'Seafoods',
  'Value Meals',
  'Siomai',
  'Add Ons',
  'Shake & Lemonade',
  'Desserts',
  'Drinks',
];

test('every dish category on the live menu is eligible for the shelf', () => {
  for (const category of ['Seafoods', 'Value Meals', 'Siomai', 'Desserts']) {
    assert.equal(isFoodDish({ name: 'Something', category }), true, `${category} should be eligible`);
  }
});

test('drinks and add-ons are kept off the shelf', () => {
  for (const category of ['Drinks', 'Shake & Lemonade', 'Add Ons']) {
    assert.equal(isFoodDish({ name: 'Something', category }), false, `${category} should be excluded`);
  }
});

test('the live menu is fully classified — no category is left undecided', () => {
  for (const category of MENU_CATEGORIES) {
    const decided = isBeverage({ category }) || isAccompaniment({ category }) || isFoodDish({ category });
    assert.equal(decided, true, `${category} should land somewhere`);
  }
});

test('a drink filed under a food category is still a drink', () => {
  // Miscategorised rows exist; the shelf should not take a lemonade for a dish.
  assert.equal(isFoodDish({ name: 'Cucumber Lemonade (Big)', category: 'Value Meals' }), false);
  assert.equal(isFoodDish({ name: 'Iced Tea Pitcher', category: 'Seafoods' }), false);
  assert.equal(isFoodDish({ name: 'Coke 1.5L', category: 'Value Meals' }), false);
});

test('a dish is not mistaken for a drink or a side by its own wording', () => {
  // "water" and "sauce" appear inside real dish names; only whole words in the category decide.
  assert.equal(isFoodDish({ name: 'Mixed Seafoods Bowl', category: 'Seafoods' }), true);
  assert.equal(isFoodDish({ name: 'Shrimp in Garlic Sauce', category: 'Seafoods' }), true);
  assert.equal(isFoodDish({ name: 'Watermelon Shrimp Salad', category: 'Seafoods' }), true);
  assert.equal(isFoodDish({ name: 'Steamed Fish', category: 'Seafoods' }), true);
});

test('a category an admin adds later is eligible without anyone editing this rule', () => {
  assert.equal(isFoodDish({ name: 'Grilled Bangus', category: 'Grilled Specials' }), true);
  assert.equal(isFoodDish({ name: 'Crispy Pata', category: 'Pork Favourites' }), true);
});

test('a new drink category an admin adds later is still turned away', () => {
  assert.equal(isFoodDish({ name: 'Mango Shake', category: 'Fruit Shakes' }), false);
  assert.equal(isFoodDish({ name: 'Barako', category: 'Hot Coffee' }), false);
});

test('a missing name or category does not crash the rule', () => {
  assert.equal(isFoodDish({}), true);
  assert.equal(isFoodDish({ name: undefined, category: undefined }), true);
  assert.equal(isFoodDish({ name: 'Lemonade' }), false);
});
