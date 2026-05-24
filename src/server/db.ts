import fs from 'fs';
import path from 'path';
import { Product, Warehouse, Stock, Reservation, IdempotencyRecord, ProductWithStock } from '../types';

const DB_FILE_PATH = path.join(process.cwd(), 'db.json');

// Interface for DB schema
interface DbSchema {
  products: Product[];
  warehouses: Warehouse[];
  stocks: Stock[];
  reservations: Reservation[];
  idempotencyRecords: IdempotencyRecord[];
}

// Initial Seed Data
const initialData: DbSchema = {
  products: [
    {
      id: "prod-hd1",
      name: "Allo Air Pro Headphones",
      sku: "ALLO-AIR-HD-01",
      price: 299.00,
      description: "Lossless professional over-ear headphones with active noise cancellation and spatial audio.",
      imageUrl: "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=500&auto=format&fit=crop&q=80"
    },
    {
      id: "prod-chg2",
      name: "Allo Charge Ultra Duo",
      sku: "ALLO-CHG-UD-02",
      price: 89.00,
      description: "140W Dual-port GaN fast charger with intelligent power allocation and real-time status display.",
      imageUrl: "https://images.unsplash.com/photo-1583863788434-e58a36330cf0?w=500&auto=format&fit=crop&q=80"
    },
    {
      id: "prod-key3",
      name: "Allo Keylight Matrix",
      sku: "ALLO-KEY-MX-03",
      price: 149.00,
      description: "Ultra-thin studio-grade keylight with dynamic temperature controls (2900K-7000K) and web app controls.",
      imageUrl: "https://images.unsplash.com/photo-1626908013351-800ddd734b8a?w=500&auto=format&fit=crop&q=80"
    },
    {
      id: "prod-mat4",
      name: "Allo Desk Mat Minimalist",
      sku: "ALLO-MAT-MN-04",
      price: 39.00,
      description: "Full-grain vegan leather water-resistant desk mat crafted with premium stitching and organic non-slip backing.",
      imageUrl: "https://images.unsplash.com/photo-1603481588273-2f908a9a7a1b?w=500&auto=format&fit=crop&q=80"
    }
  ],
  warehouses: [
    {
      id: "wh-sfo",
      name: "San Francisco East Coast Hub (SFO-1)",
      location: "California, USA"
    },
    {
      id: "wh-ams",
      name: "Amsterdam Logistics Center (AMS-1)",
      location: "Noord-Holland, Netherlands"
    },
    {
      id: "wh-sin",
      name: "Singapore Central Distribution (SIN-1)",
      location: "Central Region, Singapore"
    }
  ],
  stocks: [
    // Allo Air Pro Headphones
    { productId: "prod-hd1", warehouseId: "wh-sfo", totalUnits: 12, reservedUnits: 0 },
    { productId: "prod-hd1", warehouseId: "wh-ams", totalUnits: 5, reservedUnits: 0 },
    { productId: "prod-hd1", warehouseId: "wh-sin", totalUnits: 2, reservedUnits: 0 }, // low stock
    
    // Allo Charge Ultra Duo
    { productId: "prod-chg2", warehouseId: "wh-sfo", totalUnits: 20, reservedUnits: 0 },
    { productId: "prod-chg2", warehouseId: "wh-ams", totalUnits: 10, reservedUnits: 0 },
    { productId: "prod-chg2", warehouseId: "wh-sin", totalUnits: 8, reservedUnits: 0 },
    
    // Allo Keylight Matrix
    { productId: "prod-key3", warehouseId: "wh-sfo", totalUnits: 1, reservedUnits: 0 }, // ONLY 1 UNIT! Perfect for testing race conditions
    { productId: "prod-key3", warehouseId: "wh-ams", totalUnits: 4, reservedUnits: 0 },
    { productId: "prod-key3", warehouseId: "wh-sin", totalUnits: 3, reservedUnits: 0 },
    
    // Allo Desk Mat Minimalist
    { productId: "prod-mat4", warehouseId: "wh-sfo", totalUnits: 50, reservedUnits: 0 },
    { productId: "prod-mat4", warehouseId: "wh-ams", totalUnits: 25, reservedUnits: 0 },
    { productId: "prod-mat4", warehouseId: "wh-sin", totalUnits: 15, reservedUnits: 0 }
  ],
  reservations: [],
  idempotencyRecords: []
};

// In-memory Database state
let dbState: DbSchema = { ...initialData };

// Load database from file if existing
export function initDb() {
  try {
    if (fs.existsSync(DB_FILE_PATH)) {
      const raw = fs.readFileSync(DB_FILE_PATH, 'utf-8');
      dbState = JSON.parse(raw);
      console.log('Successfully loaded state from file-based DB:', DB_FILE_PATH);
    } else {
      saveDbState();
      console.log('Created fresh file-backed database...');
    }
  } catch (error) {
    console.error('Error reading/writing database file. Falling back to clean memory store.', error);
    dbState = { ...initialData };
  }
}

// Save database state synchronously
function saveDbState() {
  try {
    fs.writeFileSync(DB_FILE_PATH, JSON.stringify(dbState, null, 2), 'utf-8');
  } catch (error) {
    console.error('Failed to persist database changes to disk:', error);
  }
}

// ----------------------------------------------------
// Core Functions (Synchronous to Guarantee Concurrency Safety!)
// Since Node.js runs as a single-threaded event loop, 
// synchronous memory alterations strictly prevent race-conditions
// without requiring complicated distributed locking libraries.
// ----------------------------------------------------

/**
 * Sweeps expired pending reservations and restores the reservedUnits to available stocks.
 * Can be called proactively before any stock check or periodically.
 */
export function expireReservations(): boolean {
  const now = new Date();
  let stateChanged = false;

  dbState.reservations.forEach(reservation => {
    if (reservation.status === 'pending' && new Date(reservation.expiresAt) <= now) {
      reservation.status = 'released';
      
      // Release reserve stock
      const stock = dbState.stocks.find(
        s => s.productId === reservation.productId && s.warehouseId === reservation.warehouseId
      );
      if (stock) {
        stock.reservedUnits = Math.max(0, stock.reservedUnits - reservation.quantity);
      }
      stateChanged = true;
      console.log(`Reservation ${reservation.id} has expired and was released. Stock restored.`);
    }
  });

  if (stateChanged) {
    saveDbState();
  }
  return stateChanged;
}

/**
 * Lists all warehouses
 */
export function getWarehouses(): Warehouse[] {
  return dbState.warehouses;
}

/**
 * Lists products, including available stock calculations per warehouse.
 */
export function getProductsWithStock(): ProductWithStock[] {
  // Always sweep expired items first to ensure returned counts are up-to-date
  expireReservations();

  return dbState.products.map(product => {
    const productStocks = dbState.stocks.filter(s => s.productId === product.id);
    
    const stocksDetail = productStocks.map(stock => {
      const warehouse = dbState.warehouses.find(w => w.id === stock.warehouseId);
      const availableUnits = Math.max(0, stock.totalUnits - stock.reservedUnits);
      
      return {
        warehouseId: stock.warehouseId,
        warehouseName: warehouse ? warehouse.name : 'Unknown Warehouse',
        totalUnits: stock.totalUnits,
        reservedUnits: stock.reservedUnits,
        availableUnits
      };
    });

    return {
      ...product,
      stocks: stocksDetail
    };
  });
}

/**
 * Fetch a specific reservation
 */
export function getReservationById(id: string): Reservation | undefined {
  expireReservations();
  return dbState.reservations.find(r => r.id === id);
}

/**
 * Create a reservation
 * Returns reservation on success.
 * Throws an error object with code indicating state (e.g. 409) on stock depletion.
 */
export function createReservation(
  productId: string,
  warehouseId: string,
  quantity: number,
  expiryMinutes: number = 10,
  idempotencyKey?: string
): Reservation {
  // Express check: sweep before making actions
  expireReservations();

  // 1. Check Idempotency First
  if (idempotencyKey) {
    const existing = dbState.idempotencyRecords.find(r => r.key === idempotencyKey);
    if (existing) {
      console.log(`Idempotency hit! Returning cached response for Key: ${idempotencyKey}`);
      if (existing.statusCode >= 400) {
        const errObj = new Error(existing.response.error || 'Conflict');
        (errObj as any).status = existing.statusCode;
        (errObj as any).body = existing.response;
        throw errObj;
      }
      return existing.response as Reservation;
    }
  }

  // 2. Validate product and warehouse existence
  const productExists = dbState.products.some(p => p.id === productId);
  const warehouseExists = dbState.warehouses.some(w => w.id === warehouseId);
  
  if (!productExists || !warehouseExists) {
    const errObj = new Error('Product or Warehouse not found');
    (errObj as any).status = 404;
    (errObj as any).body = { error: 'Product or Warehouse not found' };
    if (idempotencyKey) {
      recordIdempotency(idempotencyKey, 404, (errObj as any).body);
    }
    throw errObj;
  }

  // 3. Find stock
  const stock = dbState.stocks.find(s => s.productId === productId && s.warehouseId === warehouseId);
  if (!stock) {
    const errObj = new Error('Inventory tracking not configured for this product & warehouse');
    (errObj as any).status = 404;
    (errObj as any).body = { error: 'Stock mapping not found' };
    if (idempotencyKey) {
      recordIdempotency(idempotencyKey, 404, (errObj as any).body);
    }
    throw errObj;
  }

  // 4. Calculate available units
  const availableUnits = stock.totalUnits - stock.reservedUnits;
  if (availableUnits < quantity) {
    const errObj = new Error(`Not enough stock available. Requested: ${quantity}, Available: ${availableUnits}`);
    (errObj as any).status = 409;
    (errObj as any).body = { 
      error: 'Insufficient inventory', 
      requested: quantity, 
      available: availableUnits 
    };
    if (idempotencyKey) {
      recordIdempotency(idempotencyKey, 409, (errObj as any).body);
    }
    throw errObj;
  }

  // 5. Build reservation object
  const reservationId = 'res-' + Math.random().toString(36).substring(2, 9).toUpperCase();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + expiryMinutes * 60 * 1000);

  const reservation: Reservation = {
    id: reservationId,
    productId,
    warehouseId,
    quantity,
    status: 'pending',
    createdAt: now.toISOString(),
    expiresAt: expiresAt.toISOString()
  };

  // 6. Mutate Stock state (reserve units)
  stock.reservedUnits += quantity;

  // 7. Store Reservation
  dbState.reservations.push(reservation);

  // 8. Log idempotency if key provided
  if (idempotencyKey) {
    recordIdempotency(idempotencyKey, 201, reservation);
  }

  saveDbState();
  console.log(`Reservation created successfully: ${reservationId}. Reserved ${quantity} of ${productId} at ${warehouseId}`);
  return reservation;
}

/**
 * Confirm reservation (payment success)
 * Returns updated reservation.
 * Throws 410 if expired.
 */
export function confirmReservation(id: string, idempotencyKey?: string): Reservation {
  // First, always check and run the sweep so that expiration values are correct in database
  expireReservations();

  // 1. Check Idempotency First
  if (idempotencyKey) {
    const existing = dbState.idempotencyRecords.find(r => r.key === idempotencyKey);
    if (existing) {
      console.log(`Idempotency hit for confirmation! Key: ${idempotencyKey}`);
      if (existing.statusCode >= 400) {
        const errObj = new Error(existing.response.error || 'Conflict');
        (errObj as any).status = existing.statusCode;
        (errObj as any).body = existing.response;
        throw errObj;
      }
      return existing.response as Reservation;
    }
  }

  // 2. Fetch reservation
  const reservation = dbState.reservations.find(r => r.id === id);
  if (!reservation) {
    const errObj = new Error('Reservation not found');
    (errObj as any).status = 404;
    (errObj as any).body = { error: 'Reservation not found' };
    if (idempotencyKey) {
      recordIdempotency(idempotencyKey, 404, (errObj as any).body);
    }
    throw errObj;
  }

  // 3. Handle status-based transitions
  if (reservation.status === 'released') {
    const errObj = new Error('Reservation has expired or was already released');
    (errObj as any).status = 410; // GONE / EXPIRED
    (errObj as any).body = { error: 'Reservation expired', status: 'released' };
    if (idempotencyKey) {
      recordIdempotency(idempotencyKey, 410, (errObj as any).body);
    }
    throw errObj;
  }

  if (reservation.status === 'confirmed') {
    // Already confirmed, return immediately (graceful/idempotent-like behavior)
    if (idempotencyKey) {
      recordIdempotency(idempotencyKey, 200, reservation);
    }
    return reservation;
  }

  // Double check real-time expiry (just in case sweep missed it)
  if (new Date(reservation.expiresAt) <= new Date()) {
    reservation.status = 'released';
    const stock = dbState.stocks.find(
      s => s.productId === reservation.productId && s.warehouseId === reservation.warehouseId
    );
    if (stock) {
      stock.reservedUnits = Math.max(0, stock.reservedUnits - reservation.quantity);
    }
    saveDbState();

    const errObj = new Error('Reservation has expired');
    (errObj as any).status = 410;
    (errObj as any).body = { error: 'Reservation expired', status: 'released' };
    if (idempotencyKey) {
      recordIdempotency(idempotencyKey, 410, (errObj as any).body);
    }
    throw errObj;
  }

  // 4. Perform positive confirmation
  const stock = dbState.stocks.find(
    s => s.productId === reservation.productId && s.warehouseId === reservation.warehouseId
  );
  if (!stock) {
    const errObj = new Error('Inventory tracking map not found for this product & warehouse');
    (errObj as any).status = 500;
    (errObj as any).body = { error: 'Inventory details corrupted' };
    if (idempotencyKey) {
      recordIdempotency(idempotencyKey, 500, (errObj as any).body);
    }
    throw errObj;
  }

  // Progress the mutation:
  // Convert currently reserved units into solid physical deductions
  stock.reservedUnits = Math.max(0, stock.reservedUnits - reservation.quantity);
  stock.totalUnits = Math.max(0, stock.totalUnits - reservation.quantity);
  reservation.status = 'confirmed';

  if (idempotencyKey) {
    recordIdempotency(idempotencyKey, 200, reservation);
  }

  saveDbState();
  console.log(`Reservation ${id} is fully CONFIRMED. Inventory permanently deducted.`);
  return reservation;
}

/**
 * Release early (user cancel or payment failed)
 * Returns updated reservation.
 */
export function releaseReservation(id: string): Reservation {
  expireReservations();

  const reservation = dbState.reservations.find(r => r.id === id);
  if (!reservation) {
    const errObj = new Error('Reservation not found');
    (errObj as any).status = 404;
    (errObj as any).body = { error: 'Reservation not found' };
    throw errObj;
  }

  if (reservation.status === 'confirmed') {
    const errObj = new Error('Cannot release a confirmed order reservation');
    (errObj as any).status = 400;
    (errObj as any).body = { error: 'Reservation already confirmed' };
    throw errObj;
  }

  if (reservation.status === 'released') {
    // Gracefully handle or return success
    return reservation;
  }

  // Perform release
  const stock = dbState.stocks.find(
    s => s.productId === reservation.productId && s.warehouseId === reservation.warehouseId
  );
  if (stock) {
    stock.reservedUnits = Math.max(0, stock.reservedUnits - reservation.quantity);
  }
  reservation.status = 'released';

  saveDbState();
  console.log(`Reservation ${id} released early by shopper instruction. Stock restored.`);
  return reservation;
}

// Private helper to log idempotency responses
function recordIdempotency(key: string, statusCode: number, response: any) {
  const record: IdempotencyRecord = {
    key,
    statusCode,
    response,
    createdAt: new Date().toISOString()
  };
  // Prevent unbounded growth of idempotency cache by taking the last 100 entries
  if (dbState.idempotencyRecords.length > 200) {
    dbState.idempotencyRecords.shift();
  }
  dbState.idempotencyRecords.push(record);
}

/**
 * Resets database state back to the original mock seed configuration.
 */
export function resetDb(): void {
  dbState = JSON.parse(JSON.stringify(initialData));
  saveDbState();
  console.log('Database has been fully reset and reseeded.');
}
