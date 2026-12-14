import React from 'react';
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
  return (
    <span className="relative inline-flex items-center">
      <select
        value={status}
        aria-label={ariaLabel}
        aria-busy={busy}
        disabled={busy}
        onChange={(e) => onChange(e.target.value as OrderStatus)}
        className={`min-h-[36px] px-2.5 py-1 rounded-lg border text-[13px] font-semibold cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2B4C7E] disabled:cursor-wait disabled:opacity-70 ${STATUS_STYLES[status]}`}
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
