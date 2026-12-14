import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { OrderStatus, TravelOrder } from '../types/travelOrder';
import {
  daysBetween,
  formatShortDate,
  formatTravelRange,
  getTodayISO,
  isTravelEnded,
} from '../utils/dates';
import { InlineStatusSelect } from './StatusBadge';
import { SyncChip } from './SyncPanel';
import { splitDestinations } from '../utils/destinationList';

interface OpenOrdersViewProps {
  orders: TravelOrder[];
  onStatusChange: (id: string, status: OrderStatus) => Promise<void>;
  /** Orders whose status change is being saved. */
  savingStatusIds?: ReadonlySet<string>;
  onEdit: (order: TravelOrder) => void;
}

export const OpenOrdersView: React.FC<OpenOrdersViewProps> = ({
  orders,
  onStatusChange,
  savingStatusIds,
  onEdit,
}) => {
  const [onlyEnded, setOnlyEnded] = useState(false);
  const today = getTodayISO();

  const openOrders = useMemo(() => {
    return orders
      .filter(
        (o) =>
          o.status !== OrderStatus.ReportSubmitted && o.status !== OrderStatus.Cancelled
      )
      .sort((a, b) => {
        const endCmp = a.travelEndDate.localeCompare(b.travelEndDate);
        if (endCmp !== 0) return endCmp;
        const startCmp = a.travelStartDate.localeCompare(b.travelStartDate);
        if (startCmp !== 0) return startCmp;
        return a.entryDate.localeCompare(b.entryDate);
      });
  }, [orders]);

  const endedCount = useMemo(
    () => openOrders.filter((o) => isTravelEnded(o.travelEndDate, today)).length,
    [openOrders, today]
  );

  const visibleOrders = useMemo(
    () => (onlyEnded ? openOrders.filter((o) => isTravelEnded(o.travelEndDate, today)) : openOrders),
    [openOrders, onlyEnded, today]
  );

  if (openOrders.length === 0) {
    return (
      <div className="bg-white border border-slate-200/90 rounded-2xl p-10 text-center max-w-xl mx-auto mt-6">
        <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto mb-3" />
        <h2 className="text-xl font-bold text-slate-800">All orders are closed</h2>
        <p className="text-[15px] text-slate-500 mt-1.5">
          Every travel order has either a submitted report or been cancelled.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-5 text-[15px]">
          <span className="text-slate-600 tabular-nums">
            Total open: <strong className="text-slate-800">{openOrders.length}</strong>
          </span>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-2 text-rose-700 font-semibold tabular-nums">
            <AlertTriangle className="w-4 h-4 text-rose-600" />
            Travel already ended: <strong>{endedCount}</strong>
          </span>
        </div>

        <div className="inline-flex items-center p-1 bg-[#F3F5F8] rounded-xl self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setOnlyEnded(false)}
            className={`px-3.5 py-1.5 text-[14px] font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              !onlyEnded
                ? 'bg-white text-slate-800 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All Open ({openOrders.length})
          </button>
          <button
            type="button"
            onClick={() => setOnlyEnded(true)}
            className={`px-3.5 py-1.5 text-[14px] font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              onlyEnded
                ? 'bg-white text-rose-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Ended &amp; Unreported ({endedCount})
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
        {visibleOrders.length === 0 ? (
          <div className="p-10 text-center text-slate-500 text-[15px]">
            No open orders with ended travel dates.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8F9FB] border-b border-slate-200 text-[13px] font-semibold text-slate-500">
                  <th className="py-3.5 px-5 whitespace-nowrap">Follow-Up</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">TO #</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Traveller</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Travel Dates</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Destination</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3.5 px-5 text-right whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[15px]">
                {visibleOrders.map((order) => {
                  const ended = isTravelEnded(order.travelEndDate, today);
                  const daysPast = ended ? daysBetween(order.travelEndDate, today) : 0;
                  const ongoing =
                    order.travelStartDate <= today && order.travelEndDate >= today;

                  return (
                    <tr
                      key={order.id}
                      className={`transition-colors ${
                        ended ? 'bg-rose-50/45 hover:bg-rose-50/75' : 'hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <td className="py-3.5 px-5 whitespace-nowrap align-top">
                        {ended ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-100/80 text-rose-800 border border-rose-200 text-[13px] font-semibold tabular-nums">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            Ended {daysPast}d ago
                          </span>
                        ) : ongoing ? (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-sky-50 text-sky-800 border border-sky-200 text-[13px] font-semibold">
                            Travelling now
                          </span>
                        ) : (
                          <span className="text-[13px] text-slate-500 font-medium tabular-nums">
                            Starts {formatShortDate(order.travelStartDate)}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap align-top">
                        <div className="font-mono tabular-nums font-semibold text-slate-800">
                          {order.toNumber}
                        </div>
                        <SyncChip state={order.syncState} />
                        <div className="text-xs text-slate-400 mt-0.5">{order.classification}</div>
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-slate-800 whitespace-nowrap align-top">
                        {order.name}
                      </td>
                      <td className="py-3.5 px-4 tabular-nums text-slate-700 whitespace-nowrap align-top">
                        {formatTravelRange(order.travelStartDate, order.travelEndDate)}
                      </td>
                      <td className="py-3.5 px-4 align-top max-w-[240px]">
                        {splitDestinations(order.destination).map((d, i) => (
                          <div key={i} className="text-slate-800 truncate" title={d}>
                            {d}
                          </div>
                        ))}
                        {order.remarks && (
                          <div className="text-xs text-slate-500 truncate mt-0.5" title={order.remarks}>
                            {order.remarks}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap align-top">
                        <InlineStatusSelect
                          status={order.status}
                          ariaLabel={`Update status for ${order.toNumber}`}
                          busy={savingStatusIds?.has(order.id)}
                          onChange={(next) => void onStatusChange(order.id, next)}
                        />
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap align-top">
                        <button
                          type="button"
                          onClick={() => onEdit(order)}
                          className="px-2.5 py-1.5 text-[13px] font-semibold text-slate-600 hover:text-[#2B4C7E] hover:bg-white rounded-lg transition-colors"
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
