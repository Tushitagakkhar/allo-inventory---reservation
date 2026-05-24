export interface Product {
  id: string;
  name: string;
  sku: string;
  price: number;
  description: string;
  imageUrl: string;
}

export interface Warehouse {
  id: string;
  name: string;
  location: string;
}

export interface Stock {
  productId: string;
  warehouseId: string;
  totalUnits: number;
  reservedUnits: number; // units currently held in 'pending' reservations
}

export type ReservationStatus = 'pending' | 'confirmed' | 'released';

export interface Reservation {
  id: string;
  productId: string;
  warehouseId: string;
  quantity: number;
  status: ReservationStatus;
  createdAt: string; // ISO string
  expiresAt: string; // ISO string
}

export interface IdempotencyRecord {
  key: string;
  statusCode: number;
  response: any;
  createdAt: string;
}

// API schema definitions
export interface ProductWithStock extends Product {
  stocks: {
    warehouseId: string;
    warehouseName: string;
    totalUnits: number;
    reservedUnits: number;
    availableUnits: number;
  }[];
}
