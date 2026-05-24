import { useState, useEffect } from 'react';
import { Clock, CheckCircle2, XCircle, AlertTriangle, ChevronLeft, Building2, Bookmark, CreditCard } from 'lucide-react';
import { Reservation, ProductWithStock } from '../types';

interface CheckoutPanelProps {
  reservation: Reservation;
  products: ProductWithStock[];
  onConfirm: () => Promise<void>;
  onCancel: () => Promise<void>;
  onBack: () => void;
  isConfirming: boolean;
  isCancelling: boolean;
  simulatedIdempotency: boolean; // For showing the optional idempotency-key tag in testing
}

export default function CheckoutPanel({
  reservation,
  products,
  onConfirm,
  onCancel,
  onBack,
  isConfirming,
  isCancelling,
  simulatedIdempotency
}: CheckoutPanelProps) {
  const [secondsLeft, setSecondsLeft] = useState<number>(() => {
    const diff = new Date(reservation.expiresAt).getTime() - Date.now();
    return Math.max(0, Math.floor(diff / 1000));
  });

  const [hasExpired, setHasExpired] = useState<boolean>(secondsLeft <= 0);

  // Core countdown ticker
  useEffect(() => {
    if (reservation.status !== 'pending') return;

    const interval = setInterval(() => {
      const diff = new Date(reservation.expiresAt).getTime() - Date.now();
      const seconds = Math.max(0, Math.floor(diff / 1000));
      
      setSecondsLeft(seconds);
      if (seconds <= 0) {
        setHasExpired(true);
        clearInterval(interval);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [reservation.expiresAt, reservation.status]);

  // Find product detail
  const product = products.find(p => p.id === reservation.productId);
  // Find warehouse stock detail
  const warehouseStock = product?.stocks.find(s => s.warehouseId === reservation.warehouseId);
  const warehouseName = warehouseStock ? warehouseStock.warehouseName : 'Operational Warehouse';

  // Format Helper minutes/seconds
  const mm = Math.floor(secondsLeft / 60).toString().padStart(2, '0');
  const ss = (secondsLeft % 60).toString().padStart(2, '0');

  // Math totals
  const price = product ? product.price : 0;
  const subtotal = price * reservation.quantity;
  const shipping = subtotal > 150 ? 0 : 15.00;
  const estimatedTax = subtotal * 0.0825;
  const grandTotal = subtotal + shipping + estimatedTax;

  // Progress percentage calculation (out of a max 10 minutes = 600s)
  const totalDuration = 600; 
  const progressPercent = Math.min(100, Math.max(0, (secondsLeft / totalDuration) * 100));

  // Determine indicator color theme
  let progressColor = 'bg-slate-900';
  let bannerColor = 'bg-slate-50 border-slate-200 text-slate-800';
  let clockTextColor = 'text-slate-900';

  if (secondsLeft < 120) { // Under 2 mins
    progressColor = 'bg-red-600';
    bannerColor = 'bg-red-50 border-red-200 text-red-900';
    clockTextColor = 'text-red-600 animate-pulse';
  } else if (secondsLeft < 300) { // Under 5 mins
    progressColor = 'bg-amber-500';
    bannerColor = 'bg-amber-50 border-amber-200 text-amber-900';
    clockTextColor = 'text-amber-600';
  }

  return (
    <div className="max-w-3xl mx-auto">
      {/* Return Catalog Breadcrumb */}
      <button 
        type="button"
        onClick={onBack}
        className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-800 transition-colors mb-6 font-mono font-medium tracking-wide cursor-pointer"
      >
        <ChevronLeft className="w-3.5 h-3.5" />
        <span>Return to Catalog Listing</span>
      </button>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        
        {/* Reservation Status & Countdown Timer */}
        <div className="md:col-span-2 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 className="font-display font-semibold text-base text-slate-950">
                  Secured Hold Allocation
                </h2>
                <div className="flex items-center gap-1 text-[11px] font-mono text-slate-450 mt-0.5">
                  <Bookmark className="w-3 h-3 text-slate-400" />
                  <span>REF: {reservation.id}</span>
                  {simulatedIdempotency && (
                    <span className="text-[9px] bg-sky-50 text-sky-700 px-1 py-0.2 rounded ml-1 border border-sky-100 font-semibold uppercase tracking-wider">
                      IDEMPOTENT KEY ACTIVE
                    </span>
                  )}
                </div>
              </div>
              
              <div>
                {reservation.status === 'confirmed' ? (
                  <span className="text-[11px] bg-emerald-50 text-emerald-700 px-2.5 py-1 rounded-full font-bold border border-emerald-100 flex items-center gap-1 uppercase tracking-wider">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Cleared</span>
                  </span>
                ) : reservation.status === 'released' || hasExpired ? (
                  <span className="text-[11px] bg-red-50 text-red-700 px-2.5 py-1 rounded-full font-bold border border-red-100 flex items-center gap-1 uppercase tracking-wider">
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Expired / Released</span>
                  </span>
                ) : (
                  <span className="text-[11px] bg-blue-50 text-blue-700 px-2.5 py-1 rounded-full font-bold border border-blue-100 flex items-center gap-1 animate-pulse uppercase tracking-wider">
                    <Clock className="w-3.5 h-3.5" />
                    <span>Holding Stock</span>
                  </span>
                )}
              </div>
            </div>

            {/* Expired visual pane */}
            {(reservation.status === 'released' || hasExpired) ? (
              <div className="py-8 text-center space-y-3">
                <div className="bg-red-50 text-red-650 w-12 h-12 rounded-full flex items-center justify-center mx-auto border border-red-100">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="font-display font-semibold text-lg text-slate-900">
                    Allocation Period Expired (410)
                  </h4>
                  <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto leading-relaxed">
                    The {reservation.quantity} reserved unit(s) of this item have been returned automatically to the available warehouse stock to preserve inventory turn rates.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onBack}
                  className="inline-flex text-xs bg-slate-900 text-white font-semibold px-4 py-2 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Return and Re-reserve
                </button>
              </div>
            ) : reservation.status === 'confirmed' ? (
              <div className="py-8 text-center space-y-3">
                <div className="bg-emerald-50 text-emerald-600 w-12 h-12 rounded-full flex items-center justify-center mx-auto border border-emerald-100">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="font-display font-semibold text-lg text-slate-900">
                    Order Cleared Successfully!
                  </h4>
                  <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto leading-relaxed">
                    The reservation has been permanently confirmed. Warehouse stock has been decremented, and your receipt details generated.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onBack}
                  className="inline-flex text-xs bg-slate-900 text-white font-semibold px-4 py-2 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Return to Home
                </button>
              </div>
            ) : (
              /* ACTIVE PENDING TIMER DISPLAY */
              <div className="space-y-6 pt-5">
                <div className={`p-4 border rounded-lg flex items-center gap-3.5 ${bannerColor} transition-all`}>
                  <div className="flex-1 space-y-1">
                    <span className="text-[9px] font-mono uppercase tracking-widest block text-slate-400 font-semibold">
                      Reserve Expiration Window
                    </span>
                    <span className="text-xs leading-normal font-sans block">
                      Guaranteed unit allocations exist exclusively during the session window. Clear payment before expiration.
                    </span>
                  </div>
                  <div className="text-right whitespace-nowrap">
                    <span className={`font-mono text-2xl font-bold tracking-tight block reservation-timer ${clockTextColor}`}>
                      {mm}:{ss}
                    </span>
                  </div>
                </div>

                {/* Progress bar representing time elapsed */}
                <div className="space-y-1">
                  <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                    <div 
                      className={`h-full rounded-full transition-all duration-1000 ${progressColor}`}
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[9px] font-mono text-slate-400">
                    <span>Active Hold</span>
                    <span>Elapsed Expiry</span>
                  </div>
                </div>

                {/* Selected Item Segment */}
                {product && (
                  <div className="flex items-center gap-4 bg-slate-50 p-4 rounded-lg border border-slate-200">
                    <img 
                      src={product.imageUrl} 
                      alt={product.name}
                      referrerPolicy="no-referrer"
                      className="w-16 h-16 object-cover rounded-md border border-slate-200"
                    />
                    <div className="flex-1 min-w-0">
                      <h4 className="font-display font-semibold text-sm text-slate-950 truncate">
                        {product.name}
                      </h4>
                      <p className="text-[10px] text-slate-400 font-mono mt-0.5 truncate uppercase">
                        SKU: {product.sku}
                      </p>
                      
                      <div className="flex items-center gap-1.5 mt-2 text-xs text-slate-600">
                        <Building2 className="w-3 h-3 text-slate-400" />
                        <span className="truncate">{warehouseName.split('(')[0]}</span>
                      </div>
                    </div>

                    <div className="text-right">
                      <span className="text-xs font-mono text-slate-500 block">
                        Qty: {reservation.quantity}
                      </span>
                      <span className="text-xs font-mono font-semibold text-slate-900 block mt-0.5">
                        ${product.price.toFixed(2)} ea
                      </span>
                    </div>
                  </div>
                )}

                {/* Action buttons */}
                <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
                  <button
                    id="confirm-checkout-btn"
                    type="button"
                    onClick={onConfirm}
                    disabled={isConfirming || isCancelling}
                    className="w-full sm:flex-1 bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm py-2.5 px-4 rounded-lg shadow-sm flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-50 cursor-pointer"
                  >
                    {isConfirming ? (
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      <>
                        <CreditCard className="w-4 h-4" />
                        <span>Confirm Purchase</span>
                      </>
                    )}
                  </button>

                  <button
                    id="cancel-checkout-btn"
                    type="button"
                    onClick={onCancel}
                    disabled={isConfirming || isCancelling}
                    className="w-full sm:w-auto bg-white hover:bg-slate-50 text-slate-700 font-semibold text-sm py-2.5 px-6 rounded-lg border border-slate-200 flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-50 cursor-pointer"
                  >
                    {isCancelling ? (
                      <div className="w-4 h-4 border-2 border-slate-300 border-t-slate-600 rounded-full animate-spin" />
                    ) : (
                      <span>Cancel Holds</span>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Pricing Summary Sidepanel */}
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
            <h3 className="font-display font-semibold text-sm text-slate-900 border-b border-slate-100 pb-3 uppercase tracking-wider text-[10px]">
              Order Fees Breakdowns
            </h3>
            
            <div className="space-y-2.5 text-xs">
              <div className="flex justify-between items-center text-slate-500">
                <span>Hold quantity</span>
                <span className="font-mono text-slate-800 font-semibold">x{reservation.quantity}</span>
              </div>
              <div className="flex justify-between items-center text-slate-500">
                <span>Reservation subtotal</span>
                <span className="font-mono text-slate-800">${subtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between items-center text-slate-500">
                <span>Secured dispatching (ship)</span>
                <span className="font-mono text-slate-800 font-semibold">
                  {shipping === 0 ? 'FREE' : `$${shipping.toFixed(2)}`}
                </span>
              </div>
              <div className="flex justify-between items-center text-slate-500">
                <span>Estimated VAT / Tax (8.25%)</span>
                <span className="font-mono text-slate-800">${estimatedTax.toFixed(2)}</span>
              </div>

              <div className="border-t border-slate-100 pt-3 flex justify-between items-end">
                <span className="font-semibold text-slate-800 font-sans">Total Allocation Cost</span>
                <span className="font-mono text-lg font-bold text-slate-950">${grandTotal.toFixed(2)}</span>
              </div>
            </div>
            
            <div className="bg-slate-50 rounded-lg p-3 border border-slate-150 text-[10px] text-slate-400 font-mono leading-relaxed">
              * Units are temporally isolated from active market lists. Early cancels are highly recommended if clearing processes are terminated.
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
