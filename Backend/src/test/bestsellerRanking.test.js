/**
 * Who the storefront calls a bestseller, and why.
 *
 * Needs a DISPOSABLE Postgres with every migration applied (it commits real rows):
 *   BESTSELLER_TEST_DATABASE_URL=postgresql://postgres:test@localhost:5432/sfb_test \
 *     node --test --test-concurrency=1 src/test/bestsellerRanking.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import pg from 'pg';

const url = process.env.BESTSELLER_TEST_DATABASE_URL;
const skip = url ? false : 'set BESTSELLER_TEST_DATABASE_URL to run';
if (url) process.env.DATABASE_URL = url;
process.env.NODE_ENV = process.env.NODE_ENV || 'test';

// Everything this test writes is tagged, so cleanup never reaches the seeded catalog.
const TAG = 'ZZBEST';

let server;
let base;
let pool;

/** Ranked dishes, most-ordered first. */
async function shelf(queryString = 'limit=50') {
  const res = await fetch(`${base}/api/menu/bestsellers?${queryString}`);
  assert.equal(res.status, 200);
  const payload = await res.json();
  assert.equal(payload.success, true);
  return payload.data;
}

/** Just the dishes this test seeded, in the order the shelf put them. */
const seeded = (dishes) => dishes.filter((d) => d.name.startsWith(TAG));

const nameOf = (dishes) => seeded(dishes).map((d) => d.name.replace(`${TAG} `, ''));

async function categoryId(name) {
  const { rows } = await pool.query(
    `INSERT INTO categories (name) VALUES ($1)
     ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name
     RETURNING id`,
    [name],
  );
  return rows[0].id;
}

async function addProduct(id, name, category, price = 100) {
  await pool.query(
    `INSERT INTO products (id, category_id, name, price, is_available, is_active)
     VALUES ($1, $2, $3, $4, TRUE, TRUE)`,
    [id, await categoryId(category), `${TAG} ${name}`, price],
  );
}

/**
 * Places one order holding the given lines.
 * Each line is [productId, quantity] or [productId, quantity, itemStatus].
 */
async function placeOrder(orderId, status, lines) {
  await pool.query(
    `INSERT INTO orders (id, order_type, status, subtotal, tax, total)
     VALUES ($1, 'ONLINE', $2, 100, 0, 100)`,
    [`${TAG}-${orderId}`, status],
  );
  for (const [productId, quantity, itemStatus = 'ACTIVE'] of lines) {
    await pool.query(
      `INSERT INTO order_items (order_id, product_id, product_name_snapshot, unit_price, quantity, subtotal, item_status)
       VALUES ($1, $2, $3, 100, $4, 100, $5)`,
      [`${TAG}-${orderId}`, productId, productId, quantity, itemStatus],
    );
  }
}

test.before(async () => {
  if (!url) return;
  pool = new pg.Pool({ connectionString: url, max: 4 });

  // Three dishes, one drink, one add-on, and a dish that still has its pre-migration twin.
  await addProduct(`${TAG}-popular`, 'Popular Dish', 'Seafoods', 500);
  await addProduct(`${TAG}-middling`, 'Middling Dish', 'Seafoods', 400);
  await addProduct(`${TAG}-rare`, 'Rare Dish', 'Seafoods', 300);
  await addProduct(`${TAG}-drink`, 'House Lemonade', 'Shake & Lemonade', 50);
  await addProduct(`${TAG}-addon`, 'Extra Rice Cup', 'Add Ons', 20);
  await addProduct(`${TAG}-dessert`, 'Sweet Pudding', 'Desserts', 60);
  await addProduct(`${TAG}-unsold`, 'Never Ordered Dish', 'Seafoods', 900);
  // Same dish, two catalog rows: the legacy id and the one the storefront renders.
  await addProduct('item-9001', 'Twinned Dish', 'Seafoods', 700);
  await addProduct(`${TAG}-twin`, 'Twinned Dish', 'Seafoods', 700);

  // Popular Dish: 4 orders. The drink and the add-on ride along on every one of them, which is
  // exactly how a raw count would hand them the top of the shelf.
  for (let i = 1; i <= 4; i += 1) {
    await placeOrder(`ok-${i}`, 'COMPLETED', [
      [`${TAG}-popular`, 1],
      [`${TAG}-drink`, 2],
      [`${TAG}-addon`, 3],
    ]);
  }

  // Middling Dish: 2 orders, but 20 plates — frequency decides, not volume. One is still in the
  // kitchen, because an order placed is demand whether or not it has gone out yet.
  await placeOrder('mid-1', 'COMPLETED', [[`${TAG}-middling`, 10]]);
  await placeOrder('mid-2', 'READY', [[`${TAG}-middling`, 10]]);

  // Rare Dish: 1 order that counts, plus three that must not.
  await placeOrder('rare-1', 'COMPLETED', [[`${TAG}-rare`, 1]]);
  await placeOrder('rare-cancelled', 'CANCELLED', [[`${TAG}-rare`, 1]]);
  await placeOrder('rare-rejected', 'KITCHEN_REJECTED', [[`${TAG}-rare`, 1]]);
  await placeOrder('rare-refunded', 'COMPLETED', [[`${TAG}-rare`, 1, 'REFUNDED']]);

  // The legacy row took the sales; its named twin is the one that should carry them.
  await placeOrder('twin-1', 'COMPLETED', [['item-9001', 1]]);
  await placeOrder('twin-2', 'COMPLETED', [['item-9001', 1]]);
  await placeOrder('twin-3', 'COMPLETED', [['item-9001', 1]]);

  const { default: menuRoutes } = await import('../routes/menuRoutes.js');
  const app = express();
  app.use(express.json());
  app.use('/api', menuRoutes);
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  if (!url || !pool) return;
  await pool.query(`DELETE FROM order_items WHERE order_id LIKE $1`, [`${TAG}-%`]);
  await pool.query(`DELETE FROM orders WHERE id LIKE $1`, [`${TAG}-%`]);
  await pool.query(`DELETE FROM order_items WHERE product_id = 'item-9001'`);
  await pool.query(`DELETE FROM products WHERE name LIKE $1`, [`${TAG} %`]);
  await pool.query(`DELETE FROM categories WHERE name = 'Shake & Lemonade' AND NOT EXISTS (
    SELECT 1 FROM products p JOIN categories c ON c.id = p.category_id WHERE c.name = 'Shake & Lemonade'
  )`);
  if (server) await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

test('dishes are ranked by how many orders they appear in', { skip }, async () => {
  const ranked = nameOf(await shelf());
  assert.deepEqual(ranked.slice(0, 2), ['Popular Dish', 'Twinned Dish']);
  assert.ok(ranked.indexOf('Middling Dish') < ranked.indexOf('Rare Dish'));
});

test('a dish ordered more often outranks one that moved more plates', { skip }, async () => {
  const dishes = seeded(await shelf());
  const popular = dishes.find((d) => d.name.endsWith('Popular Dish'));
  const middling = dishes.find((d) => d.name.endsWith('Middling Dish'));

  assert.equal(popular.orderCount, 4);
  assert.equal(popular.unitsSold, 4);
  assert.equal(middling.orderCount, 2);
  assert.equal(middling.unitsSold, 20);
  // Fewer plates, more orders, higher place.
  assert.ok(popular.rank < middling.rank);
});

test('drinks never reach the shelf, however often they are ordered', { skip }, async () => {
  const dishes = await shelf();
  assert.equal(dishes.some((d) => d.name.endsWith('House Lemonade')), false);
  // The drink rode along on all four of the top dish's orders, so a raw count would have tied it
  // for first place.
  const { rows } = await pool.query(
    `SELECT COUNT(DISTINCT order_id)::int AS freq FROM order_items WHERE product_id = $1`,
    [`${TAG}-drink`],
  );
  assert.equal(rows[0].freq, 4);
});

test('add-ons never reach the shelf either', { skip }, async () => {
  const dishes = await shelf();
  assert.equal(dishes.some((d) => d.name.endsWith('Extra Rice Cup')), false);
});

test('a dessert is food, so it stays eligible', { skip }, async () => {
  const dishes = await shelf();
  assert.ok(dishes.some((d) => d.name.endsWith('Sweet Pudding')));
});

test('cancelled orders and refunded lines are not demand', { skip }, async () => {
  const rare = seeded(await shelf()).find((d) => d.name.endsWith('Rare Dish'));
  // Four orders carried this dish; only the one that was served counts.
  assert.equal(rare.orderCount, 1);
  assert.equal(rare.unitsSold, 1);
});

test('a dish duplicated in the catalog is counted once, under the orderable id', { skip }, async () => {
  const dishes = await shelf();
  const twins = dishes.filter((d) => d.name.endsWith('Twinned Dish'));

  assert.equal(twins.length, 1, 'the dish should appear once, not once per catalog row');
  assert.equal(twins[0].id, `${TAG}-twin`, 'the storefront cannot order a legacy item-NNN id');
  assert.equal(twins[0].orderCount, 3, 'the legacy row’s sales belong to the dish');
});

test('legacy item-NNN rows are never featured', { skip }, async () => {
  const dishes = await shelf();
  assert.equal(dishes.some((d) => /^item-\d+$/i.test(d.id)), false);
});

test('unsold dishes pad the shelf but claim no bestseller standing', { skip }, async () => {
  const dishes = await shelf();
  const unsold = dishes.find((d) => d.name.endsWith('Never Ordered Dish'));

  assert.ok(unsold, 'the shelf should still fill out on a quiet menu');
  assert.equal(unsold.orderCount, 0);
  // Everything with sales is ahead of everything without.
  const lastSold = dishes.filter((d) => d.orderCount > 0).at(-1);
  assert.ok(lastSold.rank < unsold.rank);
});

test('the shelf honours its size and hands back a usable rank', { skip }, async () => {
  const dishes = await shelf('limit=3');
  assert.equal(dishes.length, 3);
  assert.deepEqual(dishes.map((d) => d.rank), [1, 2, 3]);
});

test('a time window only counts orders inside it', { skip }, async () => {
  await pool.query(`UPDATE orders SET created_at = NOW() - INTERVAL '90 days' WHERE id LIKE $1`, [`${TAG}-mid-%`]);
  try {
    const recent = seeded(await shelf('limit=50&days=30')).find((d) => d.name.endsWith('Middling Dish'));
    assert.equal(recent.orderCount, 0, 'an order from 90 days ago is outside a 30-day window');

    const allTime = seeded(await shelf()).find((d) => d.name.endsWith('Middling Dish'));
    assert.equal(allTime.orderCount, 2);
  } finally {
    await pool.query(`UPDATE orders SET created_at = NOW() WHERE id LIKE $1`, [`${TAG}-mid-%`]);
  }
});
