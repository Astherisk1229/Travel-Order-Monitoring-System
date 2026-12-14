import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { NavView } from '../types/travelOrder';

/** How long a wait must last before a spinner shows, so quick actions do not flash. */
export const SPINNER_DELAY_MS = 300;

/**
 * True once `active` has stayed true for `delayMs`. Goes back to false as soon
 * as `active` does.
 */
export function useDelayedFlag(active: boolean, delayMs = SPINNER_DELAY_MS): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!active) {
      setShown(false);
      return;
    }
    const timer = window.setTimeout(() => setShown(true), delayMs);
    return () => window.clearTimeout(timer);
  }, [active, delayMs]);
  return active && shown;
}

/** Spinning icon. Stops turning when the device asks for reduced motion. */
export const Spinner: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <Loader2 aria-hidden="true" className={`${className} animate-spin motion-reduce:animate-none shrink-0`} />
);

const Bar: React.FC<{ className: string; style?: React.CSSProperties }> = ({ className, style }) => (
  <div style={style} className={`bg-slate-200/70 rounded-lg animate-pulse motion-reduce:animate-none ${className}`} />
);

const FormSkeleton = () => (
  <div className="max-w-3xl mx-auto bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
    <div className="grid sm:grid-cols-2 gap-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="space-y-2">
          <Bar className="h-3.5 w-24" />
          <Bar className="h-11 w-full rounded-xl" />
        </div>
      ))}
    </div>
    <div className="space-y-2">
      <Bar className="h-3.5 w-28" />
      <Bar className="h-11 w-full rounded-xl" />
    </div>
    <div className="space-y-2">
      <Bar className="h-3.5 w-20" />
      <Bar className="h-20 w-full rounded-xl" />
    </div>
    <div className="flex justify-end gap-3">
      <Bar className="h-11 w-44 rounded-xl" />
      <Bar className="h-11 w-40 rounded-xl" />
    </div>
  </div>
);

const TableSkeleton: React.FC<{ rows?: number }> = ({ rows = 8 }) => (
  <div className="space-y-4">
    <div className="flex flex-wrap gap-3">
      <Bar className="h-11 flex-1 min-w-[200px] rounded-xl" />
      <Bar className="h-11 w-36 rounded-xl" />
      <Bar className="h-11 w-36 rounded-xl" />
    </div>
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
      <div className="bg-[#F6F7F9] border-b border-slate-200 px-5 py-3.5 flex gap-6">
        {['w-20', 'w-32', 'w-24', 'w-32', 'w-20', 'w-20'].map((w, i) => (
          <Bar key={i} className={`h-3.5 ${w}`} />
        ))}
      </div>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="px-5 py-4 border-b border-slate-100 last:border-0 flex items-center gap-6">
          <Bar className="h-4 w-20" />
          <Bar className="h-4 w-36" />
          <Bar className="h-4 w-28 hidden sm:block" />
          <Bar className="h-4 w-32 hidden md:block" />
          <Bar className="h-8 w-28 rounded-lg ml-auto" />
        </div>
      ))}
    </div>
  </div>
);

const CalendarSkeleton = () => (
  <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
    <div className="flex items-center justify-between">
      <Bar className="h-6 w-40" />
      <div className="flex gap-2">
        <Bar className="h-10 w-10 rounded-xl" />
        <Bar className="h-10 w-10 rounded-xl" />
      </div>
    </div>
    <div className="grid grid-cols-7 gap-2">
      {Array.from({ length: 7 }).map((_, i) => (
        <Bar key={`h${i}`} className="h-3.5" />
      ))}
      {Array.from({ length: 35 }).map((_, i) => (
        <Bar key={i} className="h-20 rounded-xl" />
      ))}
    </div>
  </div>
);

const SummarySkeleton = () => (
  <div className="space-y-5">
    <div className="flex gap-3">
      <Bar className="h-11 w-36 rounded-xl" />
      <Bar className="h-11 w-28 rounded-xl" />
    </div>
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <Bar className="h-3.5 w-24" />
          <Bar className="h-8 w-16" />
        </div>
      ))}
    </div>
    <div className="grid lg:grid-cols-2 gap-5">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <Bar className="h-5 w-40" />
        {Array.from({ length: 5 }).map((_, i) => (
          <Bar key={i} className="h-6" />
        ))}
      </div>
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <Bar className="h-5 w-48" />
        <div className="flex items-end gap-2 h-40">
          {[40, 65, 30, 80, 55, 70, 45, 60, 35, 75, 50, 65].map((h, i) => (
            <Bar key={i} className="flex-1 rounded-md" style={{ height: `${h}%` }} />
          ))}
        </div>
      </div>
    </div>
  </div>
);

/** Placeholder shaped like the page that is about to appear, while orders load. */
export const PageSkeleton: React.FC<{ view: NavView }> = ({ view }) => (
  <div role="status" aria-live="polite" className="space-y-4">
    <div className="flex items-center justify-center gap-2 text-sm font-semibold text-slate-500">
      <Spinner />
      Loading travel orders…
    </div>
    <div aria-hidden="true">
      {view === 'new' && <FormSkeleton />}
      {view === 'list' && <TableSkeleton />}
      {view === 'open' && <TableSkeleton rows={5} />}
      {view === 'timeline' && <CalendarSkeleton />}
      {view === 'summary' && <SummarySkeleton />}
    </div>
  </div>
);
