import { Pool } from 'pg';
import { Product, Warehouse, Stock, Reservation, IdempotencyRecord, ProductWithStock } from '../types';

// ----------------------------------------------------
// Neon (PostgreSQL) Database Layer
// Replaces the original file-based db.json engine.
// All mutation functions stay synchronous at the JS
// level — Neon runs each mutating query inside an
// explicit transaction so the "check + update" pair
// is atomic from the DB's perspective.
// ----------------------------------------------------

let pool: Pool;

function getPool(): Pool {
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: false }, // Required for Neon
      max: 5, // keep pool small for serverless
    });
  }
  return pool;
}

// ─── Schema Bootstrap ────────────────────────────────
export async function initDb(): Promise<void> {
  const client = await getPool().connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS products (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        sku TEXT NOT NULL,
        price NUMERIC NOT NULL,
        description TEXT NOT NULL,
        image_url TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS warehouses (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        location TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS stocks (
        product_id TEXT NOT NULL REFERENCES products(id),
        warehouse_id TEXT NOT NULL REFERENCES warehouses(id),
        total_units INTEGER NOT NULL DEFAULT 0,
        reserved_units INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (product_id, warehouse_id)
      );

      CREATE TABLE IF NOT EXISTS reservations (
        id TEXT PRIMARY KEY,
        product_id TEXT NOT NULL REFERENCES products(id),
        warehouse_id TEXT NOT NULL REFERENCES warehouses(id),
        quantity INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ NOT NULL
      );

      CREATE TABLE IF NOT EXISTS idempotency_records (
        key TEXT PRIMARY KEY,
        status_code INTEGER NOT NULL,
        response JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    console.log('[DB] Schema ready.');

    // Seed only if products table is empty
    const { rowCount } = await client.query('SELECT 1 FROM products LIMIT 1');
    if (!rowCount) {
      await seedDb(client);
    }
  } finally {
    client.release();
  }
}

async function seedDb(client: any): Promise<void> {
  console.log('[DB] Seeding initial data...');
  await client.query(`
    INSERT INTO products (id, name, sku, price, description, image_url) VALUES
      ('prod-hd1',  'Allo Air Pro Headphones',   'ALLO-AIR-HD-01', 299.00, 'Lossless professional over-ear headphones with active noise cancellation and spatial audio.',                       'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=500&auto=format&fit=crop&q=80'),
      ('prod-chg2', 'Allo Charge Ultra Duo',      'ALLO-CHG-UD-02',  89.00, '140W Dual-port GaN fast charger with intelligent power allocation and real-time status display.',               'https://images.unsplash.com/photo-1583863788434-e58a36330cf0?w=500&auto=format&fit=crop&q=80'),
      ('prod-key3', 'Allo Keylight Matrix',       'ALLO-KEY-MX-03', 149.00, 'Ultra-thin studio-grade keylight with dynamic temperature controls (2900K-7000K) and web app controls.',       'https://images.unsplash.com/photo-1626908013351-800ddd734b8a?w=500&auto=format&fit=crop&q=80'),
      ('prod-mat4', 'Allo Desk Mat Minimalist',   'ALLO-MAT-MN-04',  39.00, 'Full-grain vegan leather water-resistant desk mat crafted with premium stitching and organic non-slip backing.', 'https://images.unsplash.com/photo-1603481588273-2f908a9a7a1b?w=500&auto=format&fit=crop&q=80')
    ON CONFLICT DO NOTHING;

    INSERT INTO warehouses (id, name, location) VALUES
      ('wh-sfo', 'San Francisco East Coast Hub (SFO-1)', 'California, USA'),
      ('wh-ams', 'Amsterdam Logistics Center (AMS-1)',   'Noord-Holland, Netherlands'),
      ('wh-sin', 'Singapore Central Distribution (SIN-1)', 'Central Region, Singapore')
    ON CONFLICT DO NOTHING;

    INSERT INTO stocks (product_id, warehouse_id, total_units, reserved_units) VALUES
      ('prod-hd1',  'wh-sfo', 12, 0),
      ('prod-hd1',  'wh-ams',  5, 0),
      ('prod-hd1',  'wh-sin',  2, 0),
      ('prod-chg2', 'wh-sfo', 20, 0),
      ('prod-chg2', 'wh-ams', 10, 0),
      ('prod-chg2', 'wh-sin',  8, 0),
      ('prod-key3', 'wh-sfo',  1, 0),
      ('prod-key3', 'wh-ams',  4, 0),
      ('prod-key3', 'wh-sin',  3, 0),
      ('prod-mat4', 'wh-sfo', 50, 0),
      ('prod-mat4', 'wh-ams', 25, 0),
      ('prod-mat4', 'wh-sin', 15, 0)
    ON CONFLICT DO NOTHING;
  `);
  console.log('[DB] Seed complete.');
}

// ─── Helpers ─────────────────────────────────────────
function rowToReservation(r: any): Reservation {
  return {
    id: r.id,
    productId: r.product_id,
    warehouseId: r.warehouse_id,
    quantity: r.quantity,
    status: r.status,
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
    expiresAt: r.expires_at instanceof Date ? r.expires_at.toISOString() : r.expires_at,
  };
}

// ─── Expire Reservations ─────────────────────────────
export async function expireReservations(): Promise<boolean> {
  const client = await getPool().connect();
  try {
    const result = await client.query(`
      WITH expired AS (
        UPDATE reservations
        SET status = 'released'
        WHERE status = 'pending' AND expires_at <= NOW()
        RETURNING id, product_id, warehouse_id, quantity
      )
      UPDATE stocks s
      SET reserved_units = GREATEST(0, s.reserved_units - e.quantity)
      FROM expired e
      WHERE s.product_id = e.product_id AND s.warehouse_id = e.warehouse_id
      RETURNING e.id
    `);
    return result.rowCount! > 0;
  } finally {
    client.release();
  }
}

// ─── Warehouses ───────────────────────────────────────
export async function getWarehouses(): Promise<Warehouse[]> {
  const { rows } = await getPool().query('SELECT id, name, location FROM warehouses ORDER BY id');
  return rows.map(r => ({ id: r.id, name: r.name, location: r.location }));
}

// ─── Products + Stock ─────────────────────────────────
export async function getProductsWithStock(): Promise<ProductWithStock[]> {
  await expireReservations();
  const { rows } = await getPool().query(`
    SELECT
      p.id, p.name, p.sku, p.price, p.description, p.image_url,
      s.warehouse_id, w.name AS warehouse_name, w.location,
      s.total_units, s.reserved_units,
      GREATEST(0, s.total_units - s.reserved_units) AS available_units
    FROM products p
    JOIN stocks s ON s.product_id = p.id
    JOIN warehouses w ON w.id = s.warehouse_id
    ORDER BY p.id, s.warehouse_id
  `);

  const map = new Map<string, ProductWithStock>();
  for (const r of rows) {
    if (!map.has(r.id)) {
      map.set(r.id, {
        id: r.id,
        name: r.name,
        sku: r.sku,
        price: parseFloat(r.price),
        description: r.description,
        imageUrl: r.image_url,
        stocks: [],
      });
    }
    map.get(r.id)!.stocks.push({
      warehouseId: r.warehouse_id,
      warehouseName: r.warehouse_name,
      totalUnits: r.total_units,
      reservedUnits: r.reserved_units,
      availableUnits: parseInt(r.available_units),
    });
  }
  return [...map.values()];
}

// ─── Get Reservation ──────────────────────────────────
export async function getReservationById(id: string): Promise<Reservation | undefined> {
  await expireReservations();
  const { rows } = await getPool().query('SELECT * FROM reservations WHERE id = $1', [id]);
  return rows.length ? rowToReservation(rows[0]) : undefined;
}

// ─── Create Reservation ───────────────────────────────
export async function createReservation(
  productId: string,
  warehouseId: string,
  quantity: number,
  expiryMinutes: number = 10,
  idempotencyKey?: string
): Promise<Reservation> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');

    // 1. Idempotency check
    if (idempotencyKey) {
      const { rows } = await client.query(
        'SELECT status_code, response FROM idempotency_records WHERE key = $1',
        [idempotencyKey]
      );
      if (rows.length) {
        await client.query('ROLLBACK');
        const rec = rows[0];
        if (rec.status_code >= 400) {
          const err: any = new Error(rec.response.error || 'Conflict');
          err.status = rec.status_code;
          err.body = rec.response;
          throw err;
        }
        return rec.response as Reservation;
      }
    }

    // 2. Lock the stock row and check availability
    const { rows: stockRows } = await client.query(
      `SELECT total_units, reserved_units
       FROM stocks
       WHERE product_id = $1 AND warehouse_id = $2
       FOR UPDATE`,
      [productId, warehouseId]
    );

    if (!stockRows.length) {
      await client.query('ROLLBACK');
      const err: any = new Error('Stock mapping not found');
      err.status = 404;
      err.body = { error: 'Stock mapping not found' };
      throw err;
    }

    const stock = stockRows[0];
    const available = stock.total_units - stock.reserved_units;

    if (available < quantity) {
      const errBody = { error: 'Insufficient inventory', requested: quantity, available };
      if (idempotencyKey) {
        await client.query(
          `INSERT INTO idempotency_records (key, status_code, response) VALUES ($1, 409, $2)
           ON CONFLICT (key) DO NOTHING`,
          [idempotencyKey, JSON.stringify(errBody)]
        );
      }
      await client.query('ROLLBACK');
      const err: any = new Error('Insufficient inventory');
      err.status = 409;
      err.body = errBody;
      throw err;
    }

    // 3. Reserve units
    await client.query(
      `UPDATE stocks SET reserved_units = reserved_units + $1
       WHERE product_id = $2 AND warehouse_id = $3`,
      [quantity, productId, warehouseId]
    );

    // 4. Create reservation record
    const reservationId = 'res-' + Math.random().toString(36).substring(2, 9).toUpperCase();
    const { rows: resRows } = await client.query(
      `INSERT INTO reservations (id, product_id, warehouse_id, quantity, status, expires_at)
       VALUES ($1, $2, $3, $4, 'pending', NOW() + $5::interval)
       RETURNING *`,
      [reservationId, productId, warehouseId, quantity, `${expiryMinutes} minutes`]
    );
    const reservation = rowToReservation(resRows[0]);

    // 5. Record idempotency
    if (idempotencyKey) {
      await client.query(
        `INSERT INTO idempotency_records (key, status_code, response) VALUES ($1, 201, $2)
         ON CONFLICT (key) DO NOTHING`,
        [idempotencyKey, JSON.stringify(reservation)]
      );
    }

    await client.query('COMMIT');
    console.log(`[DB] Reservation created: ${reservationId}`);
    return reservation;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// ─── Confirm Reservation ──────────────────────────────
export async function confirmReservation(id: string, idempotencyKey?: string): Promise<Reservation> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');

    // Idempotency
    if (idempotencyKey) {
      const { rows } = await client.query(
        'SELECT status_code, response FROM idempotency_records WHERE key = $1',
        [idempotencyKey]
      );
      if (rows.length) {
        await client.query('ROLLBACK');
        const rec = rows[0];
        if (rec.status_code >= 400) {
          const err: any = new Error(rec.response.error || 'Conflict');
          err.status = rec.status_code;
          err.body = rec.response;
          throw err;
        }
        return rec.response as Reservation;
      }
    }

    // Lock reservation
    const { rows } = await client.query(
      'SELECT * FROM reservations WHERE id = $1 FOR UPDATE',
      [id]
    );
    if (!rows.length) {
      await client.query('ROLLBACK');
      const err: any = new Error('Reservation not found');
      err.status = 404;
      err.body = { error: 'Reservation not found' };
      throw err;
    }

    const res = rows[0];

    if (res.status === 'released' || new Date(res.expires_at) <= new Date()) {
      await client.query("UPDATE reservations SET status = 'released' WHERE id = $1", [id]);
      await client.query('ROLLBACK');
      const err: any = new Error('Reservation expired');
      err.status = 410;
      err.body = { error: 'Reservation expired', status: 'released' };
      throw err;
    }

    if (res.status === 'confirmed') {
      await client.query('ROLLBACK');
      return rowToReservation(res);
    }

    // Permanently deduct stock
    await client.query(
      `UPDATE stocks
       SET reserved_units = GREATEST(0, reserved_units - $1),
           total_units    = GREATEST(0, total_units - $1)
       WHERE product_id = $2 AND warehouse_id = $3`,
      [res.quantity, res.product_id, res.warehouse_id]
    );

    const { rows: updated } = await client.query(
      "UPDATE reservations SET status = 'confirmed' WHERE id = $1 RETURNING *",
      [id]
    );
    const reservation = rowToReservation(updated[0]);

    if (idempotencyKey) {
      await client.query(
        `INSERT INTO idempotency_records (key, status_code, response) VALUES ($1, 200, $2)
         ON CONFLICT (key) DO NOTHING`,
        [idempotencyKey, JSON.stringify(reservation)]
      );
    }

    await client.query('COMMIT');
    console.log(`[DB] Reservation confirmed: ${id}`);
    return reservation;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// ─── Release Reservation ─────────────────────────────
export async function releaseReservation(id: string): Promise<Reservation> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      'SELECT * FROM reservations WHERE id = $1 FOR UPDATE',
      [id]
    );
    if (!rows.length) {
      await client.query('ROLLBACK');
      const err: any = new Error('Reservation not found');
      err.status = 404;
      err.body = { error: 'Reservation not found' };
      throw err;
    }

    const res = rows[0];
    if (res.status === 'confirmed') {
      await client.query('ROLLBACK');
      const err: any = new Error('Cannot release a confirmed reservation');
      err.status = 400;
      err.body = { error: 'Reservation already confirmed' };
      throw err;
    }

    if (res.status === 'released') {
      await client.query('ROLLBACK');
      return rowToReservation(res);
    }

    await client.query(
      `UPDATE stocks
       SET reserved_units = GREATEST(0, reserved_units - $1)
       WHERE product_id = $2 AND warehouse_id = $3`,
      [res.quantity, res.product_id, res.warehouse_id]
    );

    const { rows: updated } = await client.query(
      "UPDATE reservations SET status = 'released' WHERE id = $1 RETURNING *",
      [id]
    );

    await client.query('COMMIT');
    console.log(`[DB] Reservation released: ${id}`);
    return rowToReservation(updated[0]);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// ─── Reset / Reseed ───────────────────────────────────
export async function resetDb(): Promise<void> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM idempotency_records');
    await client.query('DELETE FROM reservations');
    await client.query('UPDATE stocks SET reserved_units = 0');
    await client.query(`
      UPDATE stocks SET total_units = v.total_units
      FROM (VALUES
        ('prod-hd1',  'wh-sfo', 12),
        ('prod-hd1',  'wh-ams',  5),
        ('prod-hd1',  'wh-sin',  2),
        ('prod-chg2', 'wh-sfo', 20),
        ('prod-chg2', 'wh-ams', 10),
        ('prod-chg2', 'wh-sin',  8),
        ('prod-key3', 'wh-sfo',  1),
        ('prod-key3', 'wh-ams',  4),
        ('prod-key3', 'wh-sin',  3),
        ('prod-mat4', 'wh-sfo', 50),
        ('prod-mat4', 'wh-ams', 25),
        ('prod-mat4', 'wh-sin', 15)
      ) AS v(product_id, warehouse_id, total_units)
      WHERE stocks.product_id = v.product_id AND stocks.warehouse_id = v.warehouse_id
    `);
    await client.query('COMMIT');
    console.log('[DB] Database reset and reseeded.');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
