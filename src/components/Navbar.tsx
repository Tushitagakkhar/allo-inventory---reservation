import { Package, ShieldCheck, Database } from 'lucide-react';

export default function Navbar() {
  return (
    <header className="border-b border-slate-200 bg-white sticky top-0 z-40">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="bg-slate-900 text-white p-2 rounded-lg flex items-center justify-center shadow-sm">
            <Package id="nav-logo" className="w-5 h-5" />
          </div>
          <div className="flex items-center">
            <h1 className="font-display font-bold text-lg tracking-tight text-slate-950 uppercase">allo</h1>
            <span className="ml-3 px-2 py-0.5 bg-slate-100 text-slate-500 rounded text-[10px] font-semibold uppercase tracking-wider font-mono">
              Engineering Exercise
            </span>
          </div>
        </div>
        
        <div className="flex items-center gap-4">
          <div className="hidden sm:flex items-center gap-1.5 bg-emerald-50 text-emerald-800 px-3 py-1 rounded-full text-[11px] font-semibold border border-emerald-100 uppercase tracking-wider">
            <div className="w-2 h-2 rounded-full bg-emerald-500"></div>
            <span>Concurrency Safe IP</span>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-slate-500 font-mono bg-slate-50 px-2.5 py-1 rounded-md border border-slate-100">
            <Database className="w-3 h-3 text-slate-400" />
            <span>Local DB Live</span>
          </div>
        </div>
      </div>
    </header>
  );
}
