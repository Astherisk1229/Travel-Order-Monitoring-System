import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw, Trash2, X } from 'lucide-react';
import { TravelOrder } from '../types/travelOrder';
import { formatTravelRange } from '../utils/dates';
import { Spinner } from './Loading';
import { useDialogFocus } from './useDialogFocus';

interface RecentlyDeletedDialogProps {
  isOpen: boolean;
  orders: TravelOrder[];
  keepDays: number;
  onClose: () => void;
  onRestore: (order: TravelOrder) => Promise<void>;
  onPurge: (order: TravelOrder) => void;
}

function daysLeft(deletedAt: string | undefined, keepDays: number): number {
  if (!deletedAt) return keepDays;
  const ageMs = Date.now() - new Date(deletedAt).getTime();
  return Math.max(0, keepDays - Math.floor(ageMs / 86_400_000));
}

/** Orders moved to "Recently deleted", with Restore and Delete forever. */
export const RecentlyDeletedDialog: React.FC<RecentlyDeletedDialogProps> = ({
  isOpen,
  orders,
  keepDays,
  onClose,
  onRestore,
  onPurge,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogFocus(panelRef, isOpen);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      // A confirm dialog on top handles its own Escape.
      if (document.querySelectorAll('[role="dialog"][aria-modal="true"]').length > 1) return;
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const sorted = [...orders].sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? ''));

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="recently-deleted-title"
    >
      <div
        ref={panelRef}
        className="bg-white border border-slate-200 rounded-2xl w-full max-w-2xl max-h-[90vh] shadow-xl flex flex-col"
      >
        <div className="px-6 pt-5 pb-4 flex items-start justify-between gap-4 border-b border-slate-100">
          <div>
            <h2 id="recently-deleted-title" className="text-lg font-bold text-slate-800">
              Recently Deleted
            </h2>
            <p className="text-sm text-slate-600 mt-0.5">
              Deleted orders stay here for {keepDays} days and keep their TO #. Restore puts an
              order back exactly as it was.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Recently Deleted"
            className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto">
          {sorted.length === 0 ? (
            <p className="p-8 text-center text-[15px] text-slate-600">No deleted orders.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {sorted.map((order) => {
                const left = daysLeft(order.deletedAt, keepDays);
                return (
                  <li
                    key={order.id}
                    className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-800 break-words">
                        <span className="font-mono">{order.toNumber}</span> · {order.name}
                      </div>
                      <div className="text-[13px] text-slate-600">
                        {formatTravelRange(order.travelStartDate, order.travelEndDate)} ·{' '}
                        {order.destination}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        Removed for good in {left} {left === 1 ? 'day' : 'days'}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() => {
                          setBusyId(order.id);
                          void onRestore(order).finally(() => setBusyId(null));
                        }}
                        aria-label={`Restore ${order.toNumber} ${order.name}`}
                        className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 text-sm font-semibold text-white bg-[#2B4C7E] hover:bg-[#223D66] rounded-xl disabled:opacity-70"
                      >
                        {busyId === order.id ? <Spinner /> : <RotateCcw className="w-4 h-4" />}
                        Restore
                      </button>
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() => onPurge(order)}
                        aria-label={`Delete ${order.toNumber} ${order.name} forever`}
                        className="inline-flex items-center gap-1.5 min-h-[40px] px-3 text-sm font-semibold text-rose-700 hover:bg-rose-50 rounded-xl disabled:opacity-50"
                      >
                        <Trash2 className="w-4 h-4" />
                        Delete Forever
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
