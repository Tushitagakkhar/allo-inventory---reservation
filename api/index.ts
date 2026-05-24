import express from 'express';
import {
  initDb,
  getProductsWithStock,
  getWarehouses,
  getReservationById,
  createReservation,
  confirmReservation,
  releaseReservation,
  expireReservations,
  resetDb
} from '../src/server/db.js';

const app = express();
app.use(express.json());

let dbReady = false;
async function ensureDb() {
  if (!dbReady) {
    await initDb();
    dbReady = true;
  }
}

// ── API Routes ──────────────────────────────────────

app.get('/api/products', async (req, res) => {
  await ensureDb();
  try { res.json(await getProductsWithStock()); }
  catch { res.status(500).json({ error: 'Failed to retrieve products' }); }
});

app.get('/api/warehouses', async (req, res) => {
  await ensureDb();
  try { res.json(await getWarehouses()); }
  catch { res.status(500).json({ error: 'Failed to retrieve warehouses' }); }
});

app.get('/api/reservations/:id', async (req, res) => {
  await ensureDb();
  try {
    const reservation = await getReservationById(req.params.id);
    if (!reservation) return res.status(404).json({ error: 'Reservation not found' });
    res.json(reservation);
  } catch { res.status(500).json({ error: 'Failed to retrieve reservation' }); }
});

app.post('/api/reservations', async (req, res) => {
  await ensureDb();
  try {
    const { productId, warehouseId, quantity } = req.body;
    const idempotencyKey = (req.headers['idempotency-key'] || req.headers['x-idempotency-key']) as string | undefined;
    if (!productId || !warehouseId || quantity === undefined)
      return res.status(400).json({ error: 'Missing required parameters: productId, warehouseId, quantity' });
    const qty = parseInt(quantity, 10);
    if (isNaN(qty) || qty <= 0)
      return res.status(400).json({ error: 'Quantity must be a positive integer' });
    const reservation = await createReservation(productId, warehouseId, qty, 10, idempotencyKey);
    res.status(201).json(reservation);
  } catch (error: any) {
    res.status(error.status || 500).json(error.body || { error: error.message });
  }
});

app.post('/api/reservations/:id/confirm', async (req, res) => {
  await ensureDb();
  try {
    const idempotencyKey = (req.headers['idempotency-key'] || req.headers['x-idempotency-key']) as string | undefined;
    res.json(await confirmReservation(req.params.id, idempotencyKey));
  } catch (error: any) {
    res.status(error.status || 500).json(error.body || { error: error.message });
  }
});

app.post('/api/reservations/:id/release', async (req, res) => {
  await ensureDb();
  try { res.json(await releaseReservation(req.params.id)); }
  catch (error: any) { res.status(error.status || 500).json(error.body || { error: error.message }); }
});

app.post('/api/test/reset', async (req, res) => {
  await ensureDb();
  try {
    await resetDb();
    res.json({ success: true, message: 'Database reset and re-seeded successfully.' });
  } catch { res.status(500).json({ error: 'Failed to reset database.' }); }
});

// Lazy expiration sweep on every request (replaces the setInterval background worker)
app.use(async (_req, _res, next) => {
  try { await expireReservations(); } catch {}
  next();
});

export default app;
