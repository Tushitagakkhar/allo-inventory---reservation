import express from 'express';
import path from 'path';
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
} from './src/server/db.js';

async function startServer() {
  // Initialize Postgres schema + seed
  await initDb();

  const app = express();
  const PORT = parseInt(process.env.PORT || '3000', 10);

  app.use(express.json());

  // Background sweep every 5 seconds
  const sweepInterval = setInterval(async () => {
    try {
      await expireReservations();
    } catch (err) {
      console.error('Error running background sweep:', err);
    }
  }, 5000);

  // ── API Routes ──────────────────────────────────────

  app.get('/api/products', async (req, res) => {
    try {
      res.json(await getProductsWithStock());
    } catch (error: any) {
      res.status(500).json({ error: 'Failed to retrieve products' });
    }
  });

  app.get('/api/warehouses', async (req, res) => {
    try {
      res.json(await getWarehouses());
    } catch (error: any) {
      res.status(500).json({ error: 'Failed to retrieve warehouses' });
    }
  });

  app.get('/api/reservations/:id', async (req, res) => {
    try {
      const reservation = await getReservationById(req.params.id);
      if (!reservation) return res.status(404).json({ error: 'Reservation not found' });
      res.json(reservation);
    } catch (error: any) {
      res.status(500).json({ error: 'Failed to retrieve reservation details' });
    }
  });

  app.post('/api/reservations', async (req, res) => {
    try {
      const { productId, warehouseId, quantity } = req.body;
      const idempotencyKey = (req.headers['idempotency-key'] || req.headers['x-idempotency-key']) as string | undefined;

      if (!productId || !warehouseId || quantity === undefined) {
        return res.status(400).json({ error: 'Missing required parameters: productId, warehouseId, quantity' });
      }
      const qty = parseInt(quantity, 10);
      if (isNaN(qty) || qty <= 0) {
        return res.status(400).json({ error: 'Quantity must be a positive integer' });
      }

      const reservation = await createReservation(productId, warehouseId, qty, 10, idempotencyKey);
      res.status(201).json(reservation);
    } catch (error: any) {
      res.status(error.status || 500).json(error.body || { error: error.message || 'Failed to establish reservation' });
    }
  });

  app.post('/api/reservations/:id/confirm', async (req, res) => {
    try {
      const idempotencyKey = (req.headers['idempotency-key'] || req.headers['x-idempotency-key']) as string | undefined;
      const reservation = await confirmReservation(req.params.id, idempotencyKey);
      res.json(reservation);
    } catch (error: any) {
      res.status(error.status || 500).json(error.body || { error: error.message });
    }
  });

  app.post('/api/reservations/:id/release', async (req, res) => {
    try {
      const reservation = await releaseReservation(req.params.id);
      res.json(reservation);
    } catch (error: any) {
      res.status(error.status || 500).json(error.body || { error: error.message });
    }
  });

  app.post('/api/test/reset', async (req, res) => {
    try {
      await resetDb();
      res.json({ success: true, message: 'Database reset and re-seeded successfully.' });
    } catch (error: any) {
      res.status(500).json({ error: 'Failed to reset database.' });
    }
  });

  // ── Static frontend (production build) ─────────────
  const distPath = path.join(process.cwd(), 'dist');
  app.use(express.static(distPath));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distPath, 'index.html'));
  });

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Allo Server] Listening on port ${PORT}`);
  });

  const handleShutdown = () => {
    clearInterval(sweepInterval);
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', handleShutdown);
  process.on('SIGINT', handleShutdown);
}

startServer().catch(err => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
