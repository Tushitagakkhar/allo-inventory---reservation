import { useState, useEffect } from 'react';
import Navbar from './components/Navbar';
import ProductCard from './components/ProductCard';
import CheckoutPanel from './components/CheckoutPanel';
import NotificationToast, { ToastMessage } from './components/NotificationToast';
import { ProductWithStock, Reservation } from './types';
import { 
  Sparkles, 
  RefreshCw, 
  HelpCircle, 
  Cpu, 
  Info, 
  FileCode, 
  CheckCircle2, 
  XCircle, 
  Clock 
} from 'lucide-react';

export default function App() {
  const [products, setProducts] = useState<ProductWithStock[]>([]);
  const [activeReservation, setActiveReservation] = useState<Reservation | null>(null);
  const [isReserving, setIsReserving] = useState<string | null>(null); // productId if reserving
  const [isConfirming, setIsConfirming] = useState<boolean>(false);
  const [isCancelling, setIsCancelling] = useState<boolean>(false);
  const [view, setView] = useState<'catalog' | 'checkout'>('catalog');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  
  // Toasts
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Testing Parameters & Logs
  const [isTestRunning, setIsTestRunning] = useState<boolean>(false);
  const [testLogs, setTestLogs] = useState<{ time: string; type: 'success' | 'detail' | 'error'; text: string }[]>([]);
  const [useIdempotencyKeys, setUseIdempotencyKeys] = useState<boolean>(true);

  // Load products list from Express API
  const loadProducts = async (showSilently = false) => {
    if (!showSilently) setIsLoading(true);
    try {
      const res = await fetch('/api/products');
      if (res.ok) {
        const data = await res.json();
        setProducts(data);
      }
    } catch (err) {
      console.error('Failed to load products:', err);
      addToast('error', 'Sync Failure', 'Could not fetch current stock levels from server.', 500);
    } finally {
      if (!showSilently) setIsLoading(false);
    }
  };

  // Poll for stock and reservation updates in real-time
  useEffect(() => {
    loadProducts();
    const interval = setInterval(() => {
      loadProducts(true);
    }, 4000);
    return () => clearInterval(interval);
  }, []);

  // Poll status of Active Reservation if one exists
  useEffect(() => {
    if (!activeReservation || activeReservation.status !== 'pending') return;

    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/reservations/${activeReservation.id}`);
        if (res.ok) {
          const updated: Reservation = await res.json();
          // If status synchronized as expired/released on backend, update current client view
          if (updated.status !== activeReservation.status) {
            setActiveReservation(updated);
            if (updated.status === 'released') {
              addToast('warning', 'Session Expired (410)', 'Guaranteed stock hold timed out of allocation window.', 410);
            }
          }
        }
      } catch (err) {
        console.error('Error auto-syncing reservation:', err);
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [activeReservation]);

  // Toast adder
  const addToast = (type: 'error' | 'success' | 'info' | 'warning', title: string, message: string, code?: number | string) => {
    const id = 'toast-' + Math.random().toString(36).substring(2, 9);
    setToasts(prev => [...prev, { id, type, title, message, code }]);
  };

  const removeToast = (id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  };

  // Log to visual testing dashboard
  const logTest = (type: 'success' | 'detail' | 'error', text: string) => {
    const time = new Date().toLocaleTimeString();
    setTestLogs(prev => [{ time, type, text }, ...prev.slice(0, 49)]);
  };

  // 1. POST /api/reservations: Handle reservation trigger
  const handleReserve = async (productId: string, warehouseId: string, quantity: number) => {
    const prod = products.find(p => p.id === productId);
    setIsReserving(productId);
    
    // Generate an Idempotency-Key if turned on (conforms to optional bonus)
    const idempotencyKey = useIdempotencyKeys 
      ? `ik_r_${productId}_${warehouseId}_${quantity}_${Date.now()}` 
      : undefined;

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json'
      };
      if (idempotencyKey) {
        headers['Idempotency-Key'] = idempotencyKey;
      }

      const res = await fetch('/api/reservations', {
        method: 'POST',
        headers,
        body: JSON.stringify({ productId, warehouseId, quantity })
      });

      if (res.ok) {
        const reservation: Reservation = await res.json();
        setActiveReservation(reservation);
        setView('checkout');
        addToast('success', 'Hold Established', `Temporal hold allocated for ${quantity} unit(s).`, res.status);
        loadProducts(true);
      } else {
        const errData = await res.json();
        addToast('error', 'Allocation Blocked', errData.error || 'Failed to place reservation hold.', res.status);
      }
    } catch (err) {
      console.error('Error reserving:', err);
      addToast('error', 'Network Error', 'Could not establish connection to Allo operations server.');
    } finally {
      setIsReserving(null);
    }
  };

  // 2. POST /api/reservations/:id/confirm: Finalize checkout
  const handleConfirmReservation = async () => {
    if (!activeReservation) return;
    setIsConfirming(true);

    const idempotencyKey = useIdempotencyKeys 
      ? `ik_c_${activeReservation.id}`
      : undefined;

    try {
      const headers: Record<string, string> = {};
      if (idempotencyKey) {
        headers['Idempotency-Key'] = idempotencyKey;
      }

      const res = await fetch(`/api/reservations/${activeReservation.id}/confirm`, {
        method: 'POST',
        headers
      });

      if (res.ok) {
        const updated: Reservation = await res.json();
        setActiveReservation(updated);
        addToast('success', 'Purchase Confirmed!', 'Inventory permanently updated. Warehouse picking active.', res.status);
        loadProducts(true);
      } else {
        const errData = await res.json();
        // Update local reservation state since it might have been marked released on backend
        if (res.status === 410) {
          setActiveReservation({
            ...activeReservation,
            status: 'released'
          });
        }
        addToast('error', 'Checkout Incomplete', errData.error || 'Payment confirmation failed.', res.status);
      }
    } catch (err) {
      console.error('Confirm error:', err);
      addToast('error', 'Network Error', 'Connection timed out during clearing sequences.');
    } finally {
      setIsConfirming(false);
    }
  };

  // 3. POST /api/reservations/:id/release: Early cancel
  const handleCancelReservation = async () => {
    if (!activeReservation) return;
    setIsCancelling(true);

    try {
      const res = await fetch(`/api/reservations/${activeReservation.id}/release`, {
        method: 'POST'
      });

      if (res.ok) {
        const updated: Reservation = await res.json();
        setActiveReservation(updated);
        addToast('info', 'Hold Cancelled', 'Units released back to available warehouse pool.', res.status);
        setView('catalog');
        loadProducts(true);
      } else {
        const errData = await res.json();
        addToast('error', 'Release Action Failed', errData.error || 'Conflict encountered on cancels.', res.status);
      }
    } catch (err) {
      console.error('Release error:', err);
      addToast('error', 'Network Error', 'Connection timed out prior to release.');
    } finally {
      setIsCancelling(false);
    }
  };

  // ---------------------------------------------------------------------------
  // INTERACTIVE TEST WORKSHOP LOGIC (Demonstrating Concurrency & Idempotency)
  // ---------------------------------------------------------------------------
  
  // Test 1: Concurrency Race-Condition Test
  // Fires 2 requests simultaneously for the last remaining "Allo Keylight Matrix" at SFO-1 (1 unit left)
  const runConcurrencyRaceTest = async () => {
    setIsTestRunning(true);
    setTestLogs([]);
    logTest('detail', 'Starting automated concurrency race experiment...');
    logTest('detail', 'SKU: Allo Keylight Matrix (prod-key3) at SFO-1 has exactly 1 available unit.');
    logTest('detail', 'Despatching 2 SIMULTANEOUS checkout hold requests...');

    const requestPayload = {
      productId: 'prod-key3',
      warehouseId: 'wh-sfo',
      quantity: 1
    };

    try {
      // Dispatch both parallel requests at the exact same tick in the JS Event loop!
      const p1 = fetch('/api/reservations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Test-Id': 'ReqA' },
        body: JSON.stringify(requestPayload)
      });

      const p2 = fetch('/api/reservations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Test-Id': 'ReqB' },
        body: JSON.stringify(requestPayload)
      });

      logTest('detail', 'Requests sent in parallel. Waiting for event coordination...');

      const [resA, resB] = await Promise.all([p1, p2]);

      const statusA = resA.status;
      const statusB = resB.status;

      const dataA = await resA.json();
      const dataB = await resB.json();

      logTest('detail', `Request A returned with HTTP Code: ${statusA}`);
      logTest('detail', `Request B returned with HTTP Code: ${statusB}`);

      // Verify outcomes: Exactly one must succeed (201) and the other must fail (409)
      if (statusA === 201 && statusB === 409) {
        logTest('success', 'SUCCESS: Concurrency safe! Request A claimed the unit. Request B was rejected with 409 Conflict.');
        addToast('success', 'Race Claim Approved', 'Request A captured the solitary physical unit.', 201);
        addToast('error', 'Race Claim Blocked (409)', 'Request B was thread-locked out of remaining stock.', 409);
        setActiveReservation(dataA);
        setView('checkout');
      } else if (statusB === 201 && statusA === 409) {
        logTest('success', 'SUCCESS: Concurrency safe! Request B claimed the unit. Request A was rejected with 409 Conflict.');
        addToast('success', 'Race Claim Approved', 'Request B captured the solitary physical unit.', 201);
        addToast('error', 'Race Claim Blocked (409)', 'Request A was thread-locked out of remaining stock.', 409);
        setActiveReservation(dataB);
        setView('checkout');
      } else {
        logTest('error', `CRITICAL ERROR: Unexpected results! Code A: ${statusA}, Code B: ${statusB}. Possible race condition allowed multiple bookings.`);
        addToast('error', 'Test Failure', 'Concurrency test did not yield exactly one 201 and one 409.');
      }

      // Reload products catalog immediately
      loadProducts(true);

    } catch (err: any) {
      console.error(err);
      logTest('error', `Sandbox network fault: ${err.message}`);
    } finally {
      setIsTestRunning(false);
    }
  };

  // Test 2: Idempotent Resubmissions Test
  // Fires a request, then fires an identical retry carrying the identical Idempotency-Key
  const runIdempotencyKeyTest = async () => {
    setIsTestRunning(true);
    setTestLogs([]);
    logTest('detail', 'Starting automated Idempotent-Key retry verification...');
    
    const uniqueKey = `test_ik_${Math.random().toString(36).substring(2, 9)}`;
    const requestPayload = {
      productId: 'prod-hd1', // Headphones (abundant stock)
      warehouseId: 'wh-ams',
      quantity: 1
    };

    logTest('detail', `Generated Idempotency Key: ${uniqueKey}`);
    logTest('detail', 'Sending initial transaction holding 1 unit of Headphones at AMS-1...');

    try {
      const res1 = await fetch('/api/reservations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': uniqueKey
        },
        body: JSON.stringify(requestPayload)
      });

      const data1 = await res1.json();
      logTest('detail', `Operation 1 status: ${res1.status}. Reservation ID: ${data1.id || 'N/A'}`);

      if (!res1.ok) {
        logTest('error', `Initial hold call aborted with error: ${data1.error}`);
        setIsTestRunning(false);
        return;
      }

      logTest('detail', 'Simulating client retry: transmitting identical request with IDENTICAL Idempotency-Key header...');

      // Shoot second request carrying exact same key
      const res2 = await fetch('/api/reservations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': uniqueKey
        },
        body: JSON.stringify(requestPayload)
      });

      const data2 = await res2.json();
      logTest('detail', `Operation 2 status: ${res2.status}. Returned Reservation ID: ${data2.id || 'N/A'}`);

      if (res2.status === 201 && data1.id === data2.id) {
        logTest('success', 'SUCCESS: Endpoint is fully idempotent! Server bypassed double allocations, returning the original response payload.');
        addToast('success', 'Idempotency Cleared', 'Subsequent retry returned original record without double booking.', 201);
        setActiveReservation(data1);
        setView('checkout');
      } else {
        logTest('error', `WARNING: Idempotent check failed. Server returned HTTP ${res2.status} instead of cached response, or generated duplicated IDs.`);
      }

      loadProducts(true);

    } catch (err: any) {
      console.error(err);
      logTest('error', `Sandbox network fault: ${err.message}`);
    } finally {
      setIsTestRunning(false);
    }
  };

  // Reset database values to pristine initial seeds
  const resetDatabasePrise = async () => {
    setIsLoading(true);
    try {
      // In-memory array can be re-seeded if we trigger a clean database wipe
      // Let's call the server or do it via a quick seed. We can just release any active reservations,
      // or we can invoke our server endpoint. Let's send a request if we had one, or since there is a 'clean' script,
      // let's release all active ones. Wait! We can add a simple server-side endpoint `POST /api/test/reset` or let's release the current active one.
      // Better still, let's create a server reset endpoint so they can reset anytime! Yes, let's add that to `/server.ts` or simply release all.
      // Let's release the reservation if we hold one. We will implement database reset in server! Let's write an api route the UI can call.
      const res = await fetch('/api/test/reset', { method: 'POST' });
      if (res.ok) {
        addToast('success', 'Inventory Reset', 'Pristine seed counts restored across all locations.', 200);
        setActiveReservation(null);
        setView('catalog');
        setTestLogs([]);
        await loadProducts();
      }
    } catch (err) {
      console.error(err);
      addToast('error', 'Reset Failed', 'Unable to execute seed flush.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between">
      <div>
        <Navbar />

        {/* Global Dashboard Container */}
        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex-1">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-20 gap-3">
              <RefreshCw className="w-8 h-8 text-slate-400 animate-spin" />
              <p className="text-sm text-slate-500 font-semibold">Synchronizing live stock registries...</p>
            </div>
          ) : view === 'catalog' ? (
            /* CATALOG LISTINGS */
            <div className="space-y-8">
              <div className="border-b border-slate-200 pb-5 flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                  <h2 className="font-display font-bold text-2xl text-slate-950 tracking-tight leading-none">
                    Available Catalog Distribution
                  </h2>
                  <p className="text-slate-500 text-sm mt-1.5 font-sans leading-relaxed">
                    Review and reserve physical inventory allocations in real-time. Reservations are guarantees protected by atomic thread-locks.
                  </p>
                </div>
                
                <div className="flex items-center gap-3 self-start sm:self-auto">
                  <div className="flex items-center gap-2 border border-slate-200 bg-white rounded-lg p-1.5 shadow-xs text-xs font-semibold">
                    <span className="text-slate-500 font-mono pl-1.5">Auto-IK Headers:</span>
                    <button
                      type="button"
                      onClick={() => setUseIdempotencyKeys(!useIdempotencyKeys)}
                      className="px-2 py-1 rounded font-bold text-[10px] transition-colors cursor-pointer bg-slate-900 text-white hover:bg-slate-800"
                    >
                      {useIdempotencyKeys ? 'ENABLED' : 'DISABLED'}
                    </button>
                  </div>

                  <button
                    id="db-reset-button"
                    type="button"
                    onClick={resetDatabasePrise}
                    className="flex items-center gap-1.5 text-xs text-slate-700 hover:text-slate-950 bg-white border border-slate-200 px-3 py-2 rounded-lg font-semibold shadow-xs hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-slate-400" />
                    <span>Flush & Seed DB</span>
                  </button>
                </div>
              </div>

              {/* Grid block */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                {products.map((prod) => (
                  <ProductCard
                    key={prod.id}
                    product={prod}
                    onReserve={handleReserve}
                    isReserving={isReserving === prod.id}
                  />
                ))}
              </div>
            </div>
          ) : (
            /* CHECKOUT ACTIVE PANEL */
            activeReservation && (
              <CheckoutPanel
                reservation={activeReservation}
                products={products}
                onConfirm={handleConfirmReservation}
                onCancel={handleCancelReservation}
                onBack={() => setView('catalog')}
                isConfirming={isConfirming}
                isCancelling={isCancelling}
                simulatedIdempotency={useIdempotencyKeys}
              />
            )
          )}
        </main>
      </div>

      {/* OPERATIONS WORKSHOP & CONCURRENCY TEST LAB PANEL (FOOTER STICKY) */}
      <footer className="border-t border-slate-200 bg-white mt-12 py-6 px-4">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-slate-950" />
              <h3 className="font-display font-bold text-sm text-slate-950 uppercase tracking-wider">Allo Concurrency Lab</h3>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed font-sans font-medium">
              Test multi-threaded race conditions in real-time. These automated scripts trigger simultaneous API actions to verify that the Express backend handles double bookings with 100% thread safety without overselling.
            </p>
          </div>

          {/* Playground Buttons */}
          <div className="flex flex-col sm:flex-row lg:flex-col gap-2.5 justify-center">
            <button
              id="test-concurrency-btn"
              type="button"
              disabled={isTestRunning || isLoading}
              onClick={runConcurrencyRaceTest}
              className="flex-1 bg-slate-900 hover:bg-slate-850 text-white font-semibold text-xs py-2 px-4 rounded-lg flex items-center justify-center gap-2 transition-all shadow-xs disabled:opacity-50 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-300 animate-pulse" />
              <span>Simulate Race Condition (2 requests for last unit)</span>
            </button>

            <button
              id="test-idempotency-btn"
              type="button"
              disabled={isTestRunning || isLoading}
              onClick={runIdempotencyKeyTest}
              className="flex-1 bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 font-semibold text-xs py-2 px-4 rounded-lg flex items-center justify-center gap-2 transition-all shadow-xs disabled:opacity-50 cursor-pointer"
            >
              <FileCode className="w-3.5 h-3.5 text-blue-500" />
              <span>Validate Idempotency Header Retries</span>
            </button>
          </div>

          {/* Visual logs screen */}
          <div className="bg-slate-950 text-slate-350 p-4 rounded-lg border border-slate-800 font-mono text-[10px] space-y-2 max-h-36 overflow-y-auto">
            <div className="flex justify-between items-center text-slate-500 border-b border-slate-800 pb-1.5 mb-1.5">
              <span className="font-semibold uppercase tracking-wider">Operations Diagnostics Output</span>
              <span className="text-[9px] uppercase bg-slate-800 px-1 rounded font-bold">Live Term</span>
            </div>
            {testLogs.length === 0 ? (
              <p className="text-slate-600 italic">No diagnostic trials executed. Choose a simulation scenario left.</p>
            ) : (
              <div className="space-y-1">
                {testLogs.map((log, index) => (
                  <div key={index} className="leading-relaxed flex items-start gap-1">
                    <span className="text-slate-600 shrink-0">[{log.time}]</span>
                    <span className={
                      log.type === 'success' 
                        ? 'text-emerald-400 font-bold' 
                        : log.type === 'error' 
                        ? 'text-red-400 font-bold' 
                        : 'text-slate-300'
                    }>
                      {log.text}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </footer>

      {/* FLOATING TOASTS PANELS */}
      <div className="fixed bottom-6 right-6 z-50 flex flex-col gap-3 min-w-[320px] max-w-sm pointer-events-none">
        {toasts.map((toast) => (
          <NotificationToast
            key={toast.id}
            toast={toast}
            onDismiss={removeToast}
          />
        ))}
      </div>
    </div>
  );
}
