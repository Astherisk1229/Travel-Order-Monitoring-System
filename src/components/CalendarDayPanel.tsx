import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { OrderStatus, ORDER_STATUSES, TravelOrder } from '../types/travelOrder';
import { formatTravelRange, parseISODate } from '../utils/dates';
import { splitDestinations } from '../utils/destinationList';
import { StatusBadge } from './StatusBadge';

interface CalendarDayPanelProps {
  /** The day shown, YYYY-MM-DD. */
  dayIso: string;
  /** Orders on that day, already sorted (trips starting that day first). */
  orders: TravelOrder[];
  /** Whether cancelled orders are included (follows "Show cancelled"). */
  showCancelled: boolean;
  onClose: () => void;
  onEdit: (order: TravelOrder) => void;
  /** Moves the panel one day back or forward. */
  onShiftDay: (delta: number) => void;
}

function formatLongDay(iso: string): string {
  const dt = parseISODate(iso);
  if (!dt) return iso;
  return dt.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

/** Side panel listing every order on one calendar day. */
export const CalendarDayPanel: React.FC<CalendarDayPanelProps> = ({
  dayIso,
  orders,
  showCancelled,
  onClose,
  onEdit,
  onShiftDay,
}) => {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<OrderStatus | 'ALL'>('ALL');
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  // Focus the panel when it opens; give focus back to what opened it when it closes.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    return () => {
      if (opener && document.contains(opener)) opener.focus();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      // The Edit dialog opens on top of this panel; Escape there closes only the dialog.
      const dialogs = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
      if (dialogs.length > 1) return;
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const statusOptions = showCancelled
    ? ORDER_STATUSES
    : ORDER_STATUSES.filter((s) => s !== OrderStatus.Cancelled);

  const statusCounts = useMemo(() => {
    const counts = new Map<OrderStatus, number>();
    for (const o of orders) counts.set(o.status, (counts.get(o.status) ?? 0) + 1);
    return counts;
  }, [orders]);

  const startingCount = useMemo(
    () => orders.filter((o) => o.travelStartDate === dayIso).length,
    [orders, dayIso]
  );

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (status !== 'ALL' && o.status !== status) return false;
      if (!q) return true;
      return (
        o.name.toLowerCase().includes(q) ||
        o.toNumber.toLowerCase().includes(q) ||
        o.destination.toLowerCase().includes(q)
      );
    });
  }, [orders, search, status]);

  const filtered = search.trim() !== '' || status !== 'ALL';

  return (
    <div className="fixed inset-0 z-[45]" role="presentation">
      <div className="absolute inset-0 bg-slate-900/25" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="day-panel-title"
        className="absolute right-0 top-0 h-full w-full sm:w-[440px] bg-white border-l border-slate-200 shadow-xl flex flex-col"
      >
        <div className="px-5 pt-4 pb-3 border-b border-slate-100 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id="day-panel-title" className="text-base font-bold text-slate-800">
                {formatLongDay(dayIso)}
              </h2>
              <p className="text-sm text-slate-500 tabular-nums mt-0.5">
                {orders.length} {orders.length === 1 ? 'order' : 'orders'}
                {startingCount > 0 && ` · ${startingCount} starting this day`}
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => onShiftDay(-1)}
                aria-label="Previous day"
                className="p-2 rounded-lg hover:bg-slate-50 text-slate-600"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onShiftDay(1)}
                aria-label="Next day"
                className="p-2 rounded-lg hover:bg-slate-50 text-slate-600"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                ref={closeRef}
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="p-2 rounded-lg hover:bg-slate-50 text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {orders.length > 0 && (
            <div className="flex gap-2">
              <label className="relative flex-1 min-w-0">
                <span className="sr-only">Search this day</span>
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Name, TO # or place"
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2B4C7E]/30 focus:border-[#2B4C7E]"
                />
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as OrderStatus | 'ALL')}
                aria-label="Filter by status"
                className="px-2.5 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#2B4C7E]/30"
              >
                <option value="ALL">All statuses ({orders.length})</option>
                {statusOptions.map((s) => (
                  <option key={s} value={s}>
                    {s} ({statusCounts.get(s) ?? 0})
                  </option>
                ))}
              </select>
            </div>
          )}
          {filtered && (
            <p className="text-xs text-slate-500 tabular-nums" aria-live="polite">
              Showing {visible.length} of {orders.length}
            </p>
          )}
        </div>

        <div className="flex-1 overflow-y-auto">
          {orders.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">No travel orders on this day.</p>
          ) : visible.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 space-y-3">
              <p>No orders match.</p>
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setStatus('ALL');
                }}
                className="px-3 py-1.5 text-[13px] font-semibold text-[#2B4C7E] bg-[#EEF3FA] rounded-lg hover:bg-[#E2ECF8]"
              >
                Clear search and filter
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {visible.map((o) => (
                <li key={o.id}>
                  <button
                    type="button"
                    onClick={() => onEdit(o)}
                    className="w-full text-left px-5 py-3 hover:bg-[#F8FAFC] focus:outline-none focus-visible:bg-[#EEF3FA] flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-[15px] font-semibold text-slate-800">
                        {o.name}{' '}
                        <span className="font-mono text-xs text-slate-400 font-normal ml-1">{o.toNumber}</span>
                      </div>
                      <div className="text-sm text-slate-600">
                        {splitDestinations(o.destination).map((d, i) => (
                          <div key={i}>{d}</div>
                        ))}
                      </div>
                      <div className="text-xs text-slate-500 tabular-nums flex items-center gap-2">
                        {formatTravelRange(o.travelStartDate, o.travelEndDate)}
                        {o.travelStartDate === dayIso && (
                          <span className="px-1.5 py-0.5 rounded-md bg-[#EEF3FA] text-[#2B4C7E] font-semibold">
                            Starts this day
                          </span>
                        )}
                      </div>
                    </div>
                    <StatusBadge status={o.status} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
