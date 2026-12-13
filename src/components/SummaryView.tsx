import React, { useMemo, useState } from 'react';
import {
  CLASSIFICATIONS,
  Classification,
  ORDER_STATUSES,
  OrderStatus,
  TravelOrder,
} from '../types/travelOrder';
import { formatMonthLabel, getTodayISO } from '../utils/dates';
import { countDestinations } from '../utils/destinationList';

interface SummaryViewProps {
  orders: TravelOrder[];
}

interface MonthBucket {
  monthKey: string;
  total: number;
  byClass: Record<Classification, number>;
  byStatus: Record<OrderStatus, number>;
}

function emptyBucket(monthKey: string): MonthBucket {
  return {
    monthKey,
    total: 0,
    byClass: {
      [Classification.Regular]: 0,
      [Classification.Split]: 0,
      [Classification.Vista]: 0,
    },
    byStatus: {
      [OrderStatus.Pending]: 0,
      [OrderStatus.Approved]: 0,
      [OrderStatus.Travelled]: 0,
      [OrderStatus.ReportSubmitted]: 0,
      [OrderStatus.Cancelled]: 0,
    },
  };
}

export const SummaryView: React.FC<SummaryViewProps> = ({ orders }) => {
  const currentYear = getTodayISO().slice(0, 4);

  const availableYears = useMemo(() => {
    const set = new Set<string>([currentYear]);
    for (const o of orders) {
      if (o.travelStartDate.length >= 4) set.add(o.travelStartDate.slice(0, 4));
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [orders, currentYear]);

  const [selectedYear, setSelectedYear] = useState<string>(currentYear);
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getTodayISO().slice(0, 7));

  const monthlyBuckets = useMemo(() => {
    const map = new Map<string, MonthBucket>();
    for (let m = 1; m <= 12; m++) {
      const key = `${selectedYear}-${String(m).padStart(2, '0')}`;
      map.set(key, emptyBucket(key));
    }

    for (const o of orders) {
      const key = o.travelStartDate.slice(0, 7);
      if (!key.startsWith(`${selectedYear}-`)) continue;
      const bucket = map.get(key) ?? emptyBucket(key);
      // Each destination counts separately: an order to 3 places counts as 3.
      const n = Math.max(1, countDestinations(o.destination));
      bucket.total += n;
      bucket.byClass[o.classification] = (bucket.byClass[o.classification] ?? 0) + n;
      bucket.byStatus[o.status] = (bucket.byStatus[o.status] ?? 0) + n;
      map.set(key, bucket);
    }

    return Array.from(map.values());
  }, [orders, selectedYear]);

  const yearTotals = useMemo(() => {
    const agg = emptyBucket(selectedYear);
    for (const b of monthlyBuckets) {
      agg.total += b.total;
      for (const c of CLASSIFICATIONS) agg.byClass[c] += b.byClass[c];
      for (const s of ORDER_STATUSES) agg.byStatus[s] += b.byStatus[s];
    }
    return agg;
  }, [monthlyBuckets, selectedYear]);

  const activeMonthBucket = useMemo(() => {
    const found = monthlyBuckets.find((b) => b.monthKey === selectedMonth);
    return found ?? monthlyBuckets[0];
  }, [monthlyBuckets, selectedMonth]);

  return (
    <div className="space-y-6">
      {/* Filter Header */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-800">
            {formatMonthLabel(activeMonthBucket.monthKey)} Overview
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Select a year or month to inspect classification and status counts. Each destination
            counts separately, so an order to 3 places counts as 3.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Select year"
            value={selectedYear}
            onChange={(e) => {
              const yr = e.target.value;
              setSelectedYear(yr);
              setSelectedMonth(`${yr}-${selectedMonth.slice(5, 7)}`);
            }}
            className="min-h-[42px] px-3.5 py-2 text-[14px] font-semibold bg-[#FAFBFD] border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2B4C7E]/30"
          >
            {availableYears.map((yr) => (
              <option key={yr} value={yr}>
                {yr}
              </option>
            ))}
          </select>

          <select
            aria-label="Select month"
            value={activeMonthBucket.monthKey}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="min-h-[42px] px-3.5 py-2 text-[14px] font-medium bg-[#FAFBFD] border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2B4C7E]/30"
          >
            {monthlyBuckets.map((b) => (
              <option key={b.monthKey} value={b.monthKey}>
                {formatMonthLabel(b.monthKey)} ({b.total})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Two clean breakdown cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-6">
          <div className="flex items-baseline justify-between pb-4 mb-3 border-b border-slate-100">
            <h3 className="text-base font-bold text-slate-800">By Classification</h3>
            <span className="text-sm font-mono tabular-nums text-slate-500">
              Total: <strong className="text-slate-800">{activeMonthBucket.total}</strong>
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {CLASSIFICATIONS.map((c) => {
              const count = activeMonthBucket.byClass[c];
              const pct =
                activeMonthBucket.total > 0
                  ? Math.round((count / activeMonthBucket.total) * 100)
                  : 0;
              return (
                <div key={c} className="py-3 flex items-center justify-between gap-4">
                  <span className="text-[15px] font-medium text-slate-700">{c}</span>
                  <div className="flex items-center gap-4">
                    <div className="w-28 h-2 bg-slate-100 rounded-full overflow-hidden hidden sm:block">
                      <div
                        className="h-full bg-[#2B4C7E] rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span
                      className={`font-mono tabular-nums text-[15px] font-semibold w-8 text-right ${
                        count === 0 ? 'text-slate-300' : 'text-slate-800'
                      }`}
                    >
                      {count}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-6">
          <div className="flex items-baseline justify-between pb-4 mb-3 border-b border-slate-100">
            <h3 className="text-base font-bold text-slate-800">By Status</h3>
            <span className="text-sm font-mono tabular-nums text-slate-500">
              Total: <strong className="text-slate-800">{activeMonthBucket.total}</strong>
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {ORDER_STATUSES.map((s) => {
              const count = activeMonthBucket.byStatus[s];
              const pct =
                activeMonthBucket.total > 0
                  ? Math.round((count / activeMonthBucket.total) * 100)
                  : 0;
              return (
                <div key={s} className="py-2.5 flex items-center justify-between gap-4">
                  <span className="text-[15px] font-medium text-slate-700">{s}</span>
                  <div className="flex items-center gap-4">
                    <div className="w-28 h-2 bg-slate-100 rounded-full overflow-hidden hidden sm:block">
                      <div
                        className="h-full bg-slate-500 rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span
                      className={`font-mono tabular-nums text-[15px] font-semibold w-8 text-right ${
                        count === 0 ? 'text-slate-300' : 'text-slate-800'
                      }`}
                    >
                      {count}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Annual Table */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-800">{selectedYear} Monthly Breakdown</h3>
          <span className="text-xs text-slate-400">Click any month to inspect above</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F8F9FB] border-b border-slate-200 text-[13px] font-semibold text-slate-500">
                <th className="py-3 px-5 whitespace-nowrap">Month</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Total</th>
                {CLASSIFICATIONS.map((c) => (
                  <th key={c} className="py-3 px-4 text-right whitespace-nowrap">
                    {c}
                  </th>
                ))}
                {ORDER_STATUSES.map((s) => (
                  <th key={s} className="py-3 px-4 text-right whitespace-nowrap">
                    {s}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[14px] tabular-nums">
              {monthlyBuckets.map((b) => {
                const isSelected = b.monthKey === activeMonthBucket.monthKey;
                return (
                  <tr
                    key={b.monthKey}
                    onClick={() => setSelectedMonth(b.monthKey)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-[#EEF3FA]/75' : 'hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <td className="py-3 px-5 font-semibold text-slate-800 whitespace-nowrap">
                      {formatMonthLabel(b.monthKey)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono font-bold ${
                        b.total === 0 ? 'text-slate-300' : 'text-slate-800'
                      }`}
                    >
                      {b.total}
                    </td>
                    {CLASSIFICATIONS.map((c) => (
                      <td
                        key={c}
                        className={`py-3 px-4 text-right font-mono ${
                          b.byClass[c] === 0 ? 'text-slate-300' : 'text-slate-700'
                        }`}
                      >
                        {b.byClass[c]}
                      </td>
                    ))}
                    {ORDER_STATUSES.map((s) => (
                      <td
                        key={s}
                        className={`py-3 px-4 text-right font-mono ${
                          b.byStatus[s] === 0 ? 'text-slate-300' : 'text-slate-700'
                        }`}
                      >
                        {b.byStatus[s]}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-[#F8F9FB] border-t border-slate-200 text-[14px] font-bold text-slate-800 tabular-nums">
                <td className="py-3.5 px-5">Year Total ({selectedYear})</td>
                <td className="py-3.5 px-4 text-right font-mono">{yearTotals.total}</td>
                {CLASSIFICATIONS.map((c) => (
                  <td key={c} className="py-3.5 px-4 text-right font-mono">
                    {yearTotals.byClass[c]}
                  </td>
                ))}
                {ORDER_STATUSES.map((s) => (
                  <td key={s} className="py-3.5 px-4 text-right font-mono">
                    {yearTotals.byStatus[s]}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
};
