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
  /** Destinations (an order to 3 places counts 3). */
  total: number;
  /** Orders whose travel starts in the month. */
  orders: number;
  byClass: Record<Classification, number>;
  byStatus: Record<OrderStatus, number>;
}

function emptyBucket(monthKey: string): MonthBucket {
  return {
    monthKey,
    total: 0,
    orders: 0,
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
      bucket.orders += 1;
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
      agg.orders += b.orders;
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
          <p className="text-[15px] text-slate-700 mt-1 tabular-nums">
            <strong className="text-slate-900">{activeMonthBucket.orders}</strong>{' '}
            {activeMonthBucket.orders === 1 ? 'order' : 'orders'} ·{' '}
            <strong className="text-slate-900">{activeMonthBucket.total}</strong>{' '}
            {activeMonthBucket.total === 1 ? 'destination' : 'destinations'}
          </p>
          <p className="text-sm text-slate-600 mt-0.5">
            Orders count in the month their travel starts (same as All Orders "Travel month" and
            the Calendar). The charts count destinations: an order to 3 places counts as 3.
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
                {formatMonthLabel(b.monthKey)} ({b.orders} {b.orders === 1 ? 'order' : 'orders'})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <BarCard
          title="By Classification"
          total={activeMonthBucket.total}
          rows={CLASSIFICATIONS.map((c) => ({
            label: c,
            count: activeMonthBucket.byClass[c],
            color: CLASS_COLORS[c],
          }))}
        />
        <BarCard
          title="By Status"
          total={activeMonthBucket.total}
          rows={ORDER_STATUSES.map((s) => ({
            label: s,
            count: activeMonthBucket.byStatus[s],
            color: STATUS_COLORS[s],
          }))}
        />
      </div>

      <MonthlyBreakdown
        year={selectedYear}
        buckets={monthlyBuckets}
        yearTotals={yearTotals}
        selectedMonth={activeMonthBucket.monthKey}
        onSelectMonth={setSelectedMonth}
      />
    </div>
  );
};

/* ------------------------------------------------------------------ */

const CLASS_COLORS: Record<Classification, string> = {
  [Classification.Regular]: '#2B4C7E',
  [Classification.Split]: '#4F86C6',
  [Classification.Vista]: '#8FB3DE',
};

/** Same hues as the status badges in the order lists. */
const STATUS_COLORS: Record<OrderStatus, string> = {
  [OrderStatus.Pending]: '#D97706',
  [OrderStatus.Approved]: '#0284C7',
  [OrderStatus.Travelled]: '#4F46E5',
  [OrderStatus.ReportSubmitted]: '#059669',
  [OrderStatus.Cancelled]: '#94A3B8',
};

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

interface BarRow {
  label: string;
  count: number;
  color: string;
}

/** Horizontal bar chart: one bar per category, scaled to the largest count. */
const BarCard: React.FC<{ title: string; total: number; rows: BarRow[] }> = ({
  title,
  total,
  rows,
}) => {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <figure className="bg-white border border-slate-200/90 rounded-2xl p-6 m-0">
      <figcaption className="flex items-baseline justify-between pb-4 mb-4 border-b border-slate-100">
        <h3 className="text-base font-bold text-slate-800">{title}</h3>
        <span className="text-sm tabular-nums text-slate-500">
          Total: <strong className="text-slate-800">{total}</strong>
        </span>
      </figcaption>
      {total === 0 ? (
        <p className="py-8 text-center text-sm text-slate-400">No travel orders this month.</p>
      ) : (
        <ul className="space-y-3.5" role="list">
          {rows.map((r) => {
            const pct = total > 0 ? Math.round((r.count / total) * 100) : 0;
            return (
              <li
                key={r.label}
                className="grid grid-cols-[minmax(0,9.5rem)_1fr_auto] items-center gap-3"
                aria-label={`${r.label}: ${r.count} (${pct}%)`}
              >
                <span className="flex items-center gap-2 text-[14px] font-medium text-slate-700">
                  <span
                    aria-hidden
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: r.color }}
                  />
                  {r.label}
                </span>
                <span className="h-6 bg-slate-100/80 rounded-md overflow-hidden" aria-hidden>
                  <span
                    className="block h-full rounded-md transition-[width] duration-300"
                    style={{
                      width: `${(r.count / max) * 100}%`,
                      minWidth: r.count > 0 ? 4 : 0,
                      backgroundColor: r.color,
                    }}
                  />
                </span>
                <span className="text-right tabular-nums text-[14px] whitespace-nowrap">
                  <strong className={r.count === 0 ? 'text-slate-300' : 'text-slate-800'}>
                    {r.count}
                  </strong>
                  <span className="text-slate-400 text-[12px] ml-1.5 inline-block w-9">{pct}%</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </figure>
  );
};

interface MonthlyBreakdownProps {
  year: string;
  buckets: MonthBucket[];
  yearTotals: MonthBucket;
  selectedMonth: string;
  onSelectMonth: (monthKey: string) => void;
}

/** Whether the table under the chart also lists the five status counts. */
const SHOW_STATUS_COLUMNS = true;

const MonthlyBreakdown: React.FC<MonthlyBreakdownProps> = ({
  year,
  buckets,
  yearTotals,
  selectedMonth,
  onSelectMonth,
}) => {
  const max = Math.max(1, ...buckets.map((b) => b.total));
  const activeMonths = buckets.filter((b) => b.total > 0);

  return (
    <section className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-base font-bold text-slate-800">{year} Monthly Breakdown</h3>
        <span className="text-sm text-slate-500 tabular-nums">
          Year total: <strong className="text-slate-800">{yearTotals.orders}</strong> orders ·{' '}
          <strong className="text-slate-800">{yearTotals.total}</strong> destinations
          <span className="text-slate-400"> · click a month to inspect it above</span>
        </span>
      </div>

      {/* Column chart: total per month */}
      <div className="px-5 pt-6 pb-4">
        <div className="flex items-end gap-1.5 sm:gap-3 h-44" role="group" aria-label={`Orders per month, ${year}`}>
          {buckets.map((b, idx) => {
            const selected = b.monthKey === selectedMonth;
            const h = b.total === 0 ? 0 : Math.max(6, (b.total / max) * 100);
            return (
              <button
                key={b.monthKey}
                type="button"
                onClick={() => onSelectMonth(b.monthKey)}
                aria-pressed={selected}
                aria-label={`${formatMonthLabel(b.monthKey)}: ${b.total}`}
                className="group flex-1 h-full flex flex-col items-center justify-end gap-1 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2B4C7E]/40"
              >
                <span
                  className={`text-[12px] tabular-nums font-semibold ${
                    b.total === 0 ? 'text-transparent' : selected ? 'text-[#2B4C7E]' : 'text-slate-600'
                  }`}
                >
                  {b.total}
                </span>
                <span
                  className={`w-full max-w-[44px] rounded-t-md transition-colors ${
                    b.total === 0
                      ? 'bg-slate-100'
                      : selected
                        ? 'bg-[#2B4C7E]'
                        : 'bg-[#8FB3DE] group-hover:bg-[#4F86C6]'
                  }`}
                  style={{ height: b.total === 0 ? 3 : `${h}%` }}
                />
                <span
                  className={`text-[12px] mt-1 ${
                    selected ? 'font-bold text-[#2B4C7E]' : 'text-slate-500'
                  }`}
                >
                  {SHORT_MONTHS[idx]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Compact table: only months that have orders */}
      {activeMonths.length === 0 ? (
        <p className="px-5 pb-6 text-sm text-slate-400">No travel orders in {year}.</p>
      ) : (
        <div className="overflow-x-auto border-t border-slate-100">
          <table className="w-full text-left border-collapse text-[14px] tabular-nums">
            <thead>
              <tr className="bg-[#F8F9FB] text-[13px] font-semibold text-slate-500">
                <th className="py-2.5 px-5 whitespace-nowrap">Month</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Orders</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Destinations</th>
                {CLASSIFICATIONS.map((c) => (
                  <th key={c} className="py-2.5 px-3 text-right whitespace-nowrap">{c}</th>
                ))}
                {SHOW_STATUS_COLUMNS &&
                  ORDER_STATUSES.map((s, i) => (
                    <th
                      key={s}
                      className={`py-2.5 px-3 text-right whitespace-nowrap ${i === 0 ? 'border-l border-slate-200' : ''}`}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <span aria-hidden className="w-2 h-2 rounded-sm" style={{ backgroundColor: STATUS_COLORS[s] }} />
                        {s}
                      </span>
                    </th>
                  ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {activeMonths.map((b) => {
                const selected = b.monthKey === selectedMonth;
                return (
                  <tr
                    key={b.monthKey}
                    onClick={() => onSelectMonth(b.monthKey)}
                    className={`cursor-pointer ${selected ? 'bg-[#EEF3FA]/75' : 'hover:bg-[#F8FAFC]'}`}
                  >
                    <td className="py-2.5 px-5 font-semibold text-slate-800 whitespace-nowrap">
                      {formatMonthLabel(b.monthKey)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold text-slate-800">{b.orders}</td>
                    <td className="py-2.5 px-3 text-right font-bold text-slate-800">{b.total}</td>
                    {CLASSIFICATIONS.map((c) => (
                      <Cell key={c} value={b.byClass[c]} />
                    ))}
                    {SHOW_STATUS_COLUMNS &&
                      ORDER_STATUSES.map((s, i) => (
                        <Cell key={s} value={b.byStatus[s]} divider={i === 0} />
                      ))}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-[#F8F9FB] border-t border-slate-200 font-bold text-slate-800">
                <td className="py-3 px-5 whitespace-nowrap">Year total</td>
                <td className="py-3 px-3 text-right">{yearTotals.orders}</td>
                <td className="py-3 px-3 text-right">{yearTotals.total}</td>
                {CLASSIFICATIONS.map((c) => (
                  <td key={c} className="py-3 px-3 text-right">{yearTotals.byClass[c]}</td>
                ))}
                {SHOW_STATUS_COLUMNS &&
                  ORDER_STATUSES.map((s, i) => (
                    <td key={s} className={`py-3 px-3 text-right ${i === 0 ? 'border-l border-slate-200' : ''}`}>
                      {yearTotals.byStatus[s]}
                    </td>
                  ))}
              </tr>
            </tfoot>
          </table>
          {activeMonths.length < 12 && (
            <p className="px-5 py-2.5 text-xs text-slate-400 border-t border-slate-100">
              Months with no orders are hidden.
            </p>
          )}
        </div>
      )}
    </section>
  );
};

const Cell: React.FC<{ value: number; divider?: boolean }> = ({ value, divider }) => (
  <td
    className={`py-2.5 px-3 text-right ${value === 0 ? 'text-slate-300' : 'text-slate-700'} ${
      divider ? 'border-l border-slate-200' : ''
    }`}
  >
    {value === 0 ? '–' : value}
  </td>
);
