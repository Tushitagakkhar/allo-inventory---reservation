import React, { useState } from 'react';
import { Warehouse, Heart, HelpCircle, Package, ArrowRight } from 'lucide-react';
import { ProductWithStock } from '../types';

interface ProductCardProps {
  key?: string;
  product: ProductWithStock;
  onReserve: (productId: string, warehouseId: string, quantity: number) => Promise<void>;
  isReserving: boolean;
}

export default function ProductCard({ product, onReserve, isReserving }: ProductCardProps): React.JSX.Element {
  // Find first warehouse with stock, otherwise default to first warehouse
  const sortedStocks = [...product.stocks].sort((a, b) => b.availableUnits - a.availableUnits);
  const initialWarehouse = sortedStocks[0]?.warehouseId || product.stocks[0]?.warehouseId || '';
  
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string>(initialWarehouse);
  const [quantity, setQuantity] = useState<number>(1);

  const selectedStock = product.stocks.find(s => s.warehouseId === selectedWarehouseId);
  const maxAvailable = selectedStock ? selectedStock.availableUnits : 0;

  // Handle warehouse changes and clamp quantity to new warehouse's available stock
  const handleWarehouseChange = (whId: string) => {
    setSelectedWarehouseId(whId);
    const targetStock = product.stocks.find(s => s.warehouseId === whId);
    const targetMax = targetStock ? targetStock.availableUnits : 0;
    if (quantity > targetMax) {
      setQuantity(Math.max(1, targetMax));
    } else if (quantity < 1 && targetMax > 0) {
      setQuantity(1);
    }
  };

  const handleIncrement = () => {
    if (quantity < maxAvailable) {
      setQuantity(prev => prev + 1);
    }
  };

  const handleDecrement = () => {
    if (quantity > 1) {
      setQuantity(prev => prev - 1);
    }
  };

  const handleReserveClick = () => {
    if (maxAvailable <= 0 || quantity > maxAvailable) return;
    onReserve(product.id, selectedWarehouseId, quantity);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm hover:shadow-md transition-all duration-200 flex flex-col h-full">
      {/* Product Image Panel */}
      <div className="relative aspect-video w-full bg-slate-100 overflow-hidden group">
        <img
          src={product.imageUrl}
          alt={product.name}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover transition-transform duration-550 group-hover:scale-105"
        />
        <div className="absolute top-3 left-3 bg-slate-900/90 backdrop-blur-xs text-white px-2 py-0.5 rounded-md text-[10px] font-mono tracking-wider uppercase shadow-xs">
          {product.sku}
        </div>
        <div className="absolute top-3 right-3 bg-white/95 text-slate-800 px-2.5 py-1 rounded-md text-sm font-bold shadow-xs">
          ${product.price.toFixed(2)}
        </div>
      </div>

      {/* Content Body */}
      <div className="p-5 flex-1 flex flex-col justify-between">
        <div>
          <h3 className="font-display font-semibold text-lg text-slate-950 tracking-tight leading-snug">
            {product.name}
          </h3>
          <p className="text-slate-500 text-xs mt-1.5 leading-relaxed">
            {product.description}
          </p>

          {/* Warehouse Selector Section */}
          <div className="mt-5 space-y-2.5">
            <label className="text-[10px] uppercase font-mono tracking-wider text-slate-400 block font-semibold">
              Multi-Warehouse Distribution
            </label>
            <div className="grid grid-cols-1 gap-2">
              {product.stocks.map((stock) => {
                const isSelected = stock.warehouseId === selectedWarehouseId;
                const isOutOfStock = stock.availableUnits <= 0;
                
                return (
                  <button
                    key={stock.warehouseId}
                    type="button"
                    onClick={() => handleWarehouseChange(stock.warehouseId)}
                    className={`text-left p-2.5 rounded-lg border text-xs transition-all flex items-center justify-between ${
                      isSelected
                        ? 'border-slate-900 bg-slate-50/50 ring-1 ring-slate-900'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <Warehouse className={`w-3.5 h-3.5 ${isSelected ? 'text-slate-900' : 'text-slate-400'}`} />
                      <div>
                        <div className="font-semibold text-slate-800">
                          {stock.warehouseName.split('(')[0].trim()}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          Total: {stock.totalUnits} &bull; Resv: {stock.reservedUnits}
                        </div>
                      </div>
                    </div>

                    <div className="text-right font-semibold">
                      {isOutOfStock ? (
                        <span className="text-[10px] bg-red-50 text-red-700 px-1.5 py-0.5 rounded font-medium border border-red-100">
                          Depleted
                        </span>
                      ) : (
                        <span className={`px-2 py-0.5 rounded text-xs font-mono ${
                          stock.availableUnits <= 3 
                            ? 'bg-amber-50 text-amber-700 border border-amber-100' 
                            : 'bg-slate-100 text-slate-800'
                        }`}>
                          {stock.availableUnits} avail
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Quantity Selection and Call To Action */}
        <div className="mt-6 pt-4 border-t border-slate-100">
          {maxAvailable > 0 ? (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500 font-semibold font-mono">Select Units:</span>
                <div className="flex items-center border border-slate-200 rounded-lg bg-slate-50 overflow-hidden">
                  <button
                    type="button"
                    onClick={handleDecrement}
                    disabled={quantity <= 1 || isReserving}
                    className="w-8 h-8 flex items-center justify-center hover:bg-slate-100 text-slate-600 disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    -
                  </button>
                  <span className="w-10 text-center text-sm font-semibold font-mono text-slate-800">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={handleIncrement}
                    disabled={quantity >= maxAvailable || isReserving}
                    className="w-8 h-8 flex items-center justify-center hover:bg-slate-100 text-slate-600 disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>

              <button
                id={`reserve-btn-${product.id}`}
                type="button"
                onClick={handleReserveClick}
                disabled={isReserving}
                className="w-full bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm py-2.5 px-4 rounded-lg flex items-center justify-center gap-2 transition-all shadow-sm active:scale-[0.98] disabled:opacity-50 cursor-pointer"
              >
                {isReserving ? (
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <>
                    <span>Hold {quantity} {quantity === 1 ? 'Unit' : 'Units'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </div>
          ) : (
            <div className="text-center py-3 bg-slate-50 rounded-lg border border-slate-100">
              <span className="text-xs font-semibold text-slate-400 flex items-center justify-center gap-1.5">
                <Package className="w-4 h-4 text-slate-300" />
                Out of Stock in selected warehouse
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
