import React, { useEffect, useRef, useState } from 'react';
import { Spinner, useDelayedFlag } from './Loading';
import { ORDER_STATUSES, OrderStatus } from '../types/travelOrder';

export const STATUS_STYLES: Record<OrderStatus, string> = {
  [OrderStatus.Pending]: 'bg-amber-50/80 text-amber-800 border-amber-200/90',
  [OrderStatus.Approved]: 'bg-sky-50/80 text-sky-800 border-sky-200/90',
  [OrderStatus.Travelled]: 'bg-indigo-50/80 text-indigo-800 border-indigo-200/90',
  [OrderStatus.ReportSubmitted]: 'bg-emerald-50/80 text-emerald-800 border-emerald-200/90',
  [OrderStatus.Cancelled]: 'bg-slate-100 text-slate-600 border-slate-200',
};

interface StatusBadgeProps {
  status: OrderStatus;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status }) => {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-1 rounded-lg border text-[13px] font-semibold whitespace-nowrap shrink-0 ${STATUS_STYLES[status]}`}
    >
      {status}
    </span>
  );
};

interface InlineStatusSelectProps {
  status: OrderStatus;
  onChange: (nextStatus: OrderStatus) => void;
  ariaLabel?: string;
  /** True while a change to this order's status is being saved. */
  busy?: boolean;
}

export const InlineStatusSelect: React.FC<InlineStatusSelectProps> = ({
  status,
  onChange,
  ariaLabel = 'Change status',
  busy = false,
}) => {
  const showBusy = useDelayedFlag(busy);
  // With the keyboard, arrow keys only move the choice; Enter or leaving the
  // field saves it (Escape puts it back). A mouse pick saves at once.
  const [draft, setDraft] = useState<OrderStatus>(status);
  const keyboardRef = useRef(false);
  useEffect(() => setDraft(status), [status]);

  const commit = (next: OrderStatus) => {
    keyboardRef.current = false;
    // Show the saved status until the new one arrives (or a confirm dialog
    // such as "Mark as Cancelled?" is answered).
    setDraft(status);
    if (next !== status && !busy) onChange(next);
  };

  return (
    <span className="relative inline-flex items-center">
      <select
        value={draft}
        aria-label={ariaLabel}
        aria-busy={busy}
        aria-disabled={busy || undefined}
        title="Arrow keys to choose, Enter to save"
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit(draft);
          } else if (e.key === 'Escape' && draft !== status) {
            e.preventDefault();
            keyboardRef.current = false;
            setDraft(status);
          } else if (e.key !== 'Tab' && e.key !== 'Shift') {
            keyboardRef.current = true;
          }
        }}
        onMouseDown={() => {
          keyboardRef.current = false;
        }}
        onBlur={() => commit(draft)}
        onChange={(e) => {
          if (busy) return;
          const next = e.target.value as OrderStatus;
          setDraft(next);
          if (!keyboardRef.current) commit(next);
        }}
        className={`min-h-[36px] px-2.5 py-1 rounded-lg border text-[13px] font-semibold cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2B4C7E] aria-disabled:cursor-wait aria-disabled:opacity-70 ${STATUS_STYLES[draft]}`}
      >
        {ORDER_STATUSES.map((s) => (
          <option key={s} value={s} className="bg-white text-slate-800 font-medium">
            {s}
          </option>
        ))}
      </select>
      {showBusy && (
        // Sits just outside the select, in the cell's padding, so the column does not widen.
        <span role="status" className="absolute left-full ml-1 inline-flex items-center text-slate-500">
          <Spinner className="w-3.5 h-3.5" />
          <span className="sr-only">Saving status…</span>
        </span>
      )}
    </span>
  );
};
