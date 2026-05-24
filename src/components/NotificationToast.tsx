import React, { useEffect } from 'react';
import { AlertCircle, X, ShieldAlert, Ban } from 'lucide-react';

export interface ToastMessage {
  id: string;
  type: 'error' | 'success' | 'info' | 'warning';
  title: string;
  message: string;
  code?: number | string;
}

interface NotificationToastProps {
  key?: string;
  toast: ToastMessage;
  onDismiss: (id: string) => void;
}

export default function NotificationToast({ toast, onDismiss }: NotificationToastProps): React.JSX.Element {
  useEffect(() => {
    const timer = setTimeout(() => {
      onDismiss(toast.id);
    }, 6000); // Dissmiss after 6 seconds
    return () => clearTimeout(timer);
  }, [toast.id, onDismiss]);

  const isConflict = toast.code === 409;
  const isExpired = toast.code === 410;

  return (
    <div
      role="alert"
      className={`max-w-md w-full bg-white border rounded-xl shadow-lg pointer-events-auto flex overflow-hidden transform transition-all duration-300 translate-y-0 ease-out border-l-4 ${
        isConflict
          ? 'border-l-amber-500 border-slate-200'
          : isExpired
          ? 'border-l-red-500 border-slate-200'
          : toast.type === 'success'
          ? 'border-l-emerald-500 border-slate-200'
          : 'border-l-slate-600 border-slate-200'
      }`}
    >
      <div className="p-4 flex-1">
        <div className="flex items-start gap-3">
          <div className="shrink-0 mt-0.5">
            {isConflict ? (
              <ShieldAlert id="toast-icon" className="w-5 h-5 text-amber-500" />
            ) : isExpired ? (
              <Ban id="toast-icon" className="w-5 h-5 text-red-500" />
            ) : toast.type === 'success' ? (
              <AlertCircle id="toast-icon" className="w-5 h-5 text-emerald-500" />
            ) : (
              <AlertCircle id="toast-icon" className="w-5 h-5 text-slate-500" />
            )}
          </div>
          
          <div className="flex-1 space-y-1">
            <div className="flex items-center gap-2">
              <h4 className="text-sm font-semibold text-slate-900 tracking-tight">
                {toast.title}
              </h4>
              {toast.code && (
                <span className="text-[9px] font-mono font-bold bg-slate-100 text-slate-600 px-1.5 py-0.2 rounded">
                  CODE {toast.code}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 leading-normal font-sans">
              {toast.message}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            className="shrink-0 text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
