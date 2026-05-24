import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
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
} from './src/server/db.ts';

async function startServer() {
  // Initialize the database (load seed or existing db.json)
  initDb();

  const app = express();
  const PORT = 3000;

  // Express middleware to parse json bodies
  app.use(express.json());

  // Active Background Worker: sweeps expired reservations every 5 seconds
  // so the counting and release events happen visually and programmatically
  // without needing any page reload or lazy triggers.
  const sweepInterval = setInterval(() => {
    try {
      expireReservations();
    } catch (err) {
      console.error('Error running background sweep:', err);
    }
  }, 5000);

  // API Endpoints
  
  // 1. GET /api/products: List products with available stock per warehouse
  app.get('/api/products', (req, res) => {
    try {
      const products = getProductsWithStock();
      res.json(products);
    } catch (error: any) {
      console.error('Error listing products:', error);
      res.status(500).json({ error: 'Failed to retrieve products' });
    }
  });

  // 2. GET /api/warehouses: List warehouses
  app.get('/api/warehouses', (req, res) => {
    try {
      const warehouses = getWarehouses();
      res.json(warehouses);
    } catch (error: any) {
      console.error('Error listing warehouses:', error);
      res.status(500).json({ error: 'Failed to retrieve warehouses' });
    }
  });

  // 3. GET /api/reservations/:id: Fetch details of a specific reservation (helper for client-side routing/refreshing)
  app.get('/api/reservations/:id', (req, res) => {
    try {
      const { id } = req.params;
      const reservation = getReservationById(id);
      if (!reservation) {
        return res.status(404).json({ error: 'Reservation not found' });
      }
      res.json(reservation);
    } catch (error: any) {
      console.error('Error fetching reservation:', error);
      res.status(500).json({ error: 'Failed to retrieve reservation details' });
    }
  });

  // 4. POST /api/reservations: Create a temporary stock reservation
  app.post('/api/reservations', (req, res) => {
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

      // Perform reservation atomically/synchronously inside our single-threaded event loop
      const reservation = createReservation(productId, warehouseId, qty, 10, idempotencyKey);
      res.status(201).json(reservation); // Returns created content
    } catch (error: any) {
      const statusCode = error.status || 500;
      const responseBody = error.body || { error: error.message || 'Failed to establish reservation' };
      res.status(statusCode).json(responseBody);
    }
  });

  // 5. POST /api/reservations/:id/confirm: Finalize the checkout (payment succeeded)
  app.post('/api/reservations/:id/confirm', (req, res) => {
    try {
      const { id } = req.params;
      const idempotencyKey = (req.headers['idempotency-key'] || req.headers['x-idempotency-key']) as string | undefined;

      const reservation = confirmReservation(id, idempotencyKey);
      res.json(reservation);
    } catch (error: any) {
      const statusCode = error.status || 500;
      const responseBody = error.body || { error: error.message || 'Failed to confirm reservation' };
      res.status(statusCode).json(responseBody);
    }
  });

  // 6. POST /api/reservations/:id/release: Release early (user cancel, drawer close)
  app.post('/api/reservations/:id/release', (req, res) => {
    try {
      const { id } = req.params;
      const reservation = releaseReservation(id);
      res.json(reservation);
    } catch (error: any) {
      const statusCode = error.status || 500;
      const responseBody = error.body || { error: error.message || 'Failed to release reservation' };
      res.status(statusCode).json(responseBody);
    }
  });

  // 7. POST /api/test/reset: Flush database and reseed initial quantities (helper for concurrency tests)
  app.post('/api/test/reset', (req, res) => {
    try {
      resetDb();
      res.json({ success: true, message: 'Database reset and re-seeded successfully.' });
    } catch (error: any) {
      res.status(500).json({ error: 'Failed to reset database.' });
    }
  });

  // Vite Integration for Front-End Previewing
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // Bind server listener
  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Allo Server] Active on port ${PORT} in ${process.env.NODE_ENV || 'development'} mode.`);
  });

  // Graceful shutdown handling
  const handleShutdown = () => {
    console.log('Stopping application server gracefully...');
    clearInterval(sweepInterval);
    server.close(() => {
      console.log('Application server stopped.');
      process.exit(0);
    });
  };

  process.on('SIGTERM', handleShutdown);
  process.on('SIGINT', handleShutdown);
}

startServer();
