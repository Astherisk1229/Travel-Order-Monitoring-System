import React, { useCallback, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { OrderStatus, TravelOrder } from '../types/travelOrder';
import {
  formatMonthLabel,
  formatShortDate,
  formatTravelRange,
  getMonthDays,
  getTodayISO,
} from '../utils/dates';
import { StatusBadge } from './StatusBadge';
import { MonthYearPicker } from './MonthYearPicker';
import { CalendarDayPanel } from './CalendarDayPanel';

interface TimelineViewProps {
  orders: TravelOrder[];
  onEdit: (order: TravelOrder) => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Chips shown in a day cell before "+N more". */
const CHIPS_PER_DAY = 3;

function addDays(iso: string, delta: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + delta);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

/** Orders on one day: trips that start that day first, then by name. */
function ordersOnDay(orders: TravelOrder[], dayIso: string): TravelOrder[] {
  return orders
    .filter((o) => o.travelStartDate <= dayIso && o.travelEndDate >= dayIso)
    .sort((a, b) => {
      const aStarts = a.travelStartDate === dayIso ? 0 : 1;
      const bStarts = b.travelStartDate === dayIso ? 0 : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;
      return a.name.localeCompare(b.name);
    });
}

const CHIP_COLORS: Record<OrderStatus, string> = {
  [OrderStatus.Pending]: 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100/80',
  [OrderStatus.Approved]: 'bg-sky-50 text-sky-900 border-sky-200 hover:bg-sky-100/80',
  [OrderStatus.Travelled]: 'bg-indigo-50 text-indigo-900 border-indigo-200 hover:bg-indigo-100/80',
  [OrderStatus.ReportSubmitted]: 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100/80',
  [OrderStatus.Cancelled]: 'bg-slate-100 text-slate-500 border-slate-200 line-through',
};

export const TimelineView: React.FC<TimelineViewProps> = ({ orders, onEdit }) => {
  const todayIso = getTodayISO();
  const [yearMonth, setYearMonth] = useState<string>(() => todayIso.slice(0, 7));
  const [viewMode, setViewMode] = useState<'calendar' | 'list'>('calendar');
  const [showCancelled, setShowCancelled] = useState(false);
  /** Day open in the side panel, YYYY-MM-DD. */
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const [year, monthNum] = yearMonth.split('-').map(Number);
  const days = useMemo(() => getMonthDays(year, monthNum - 1), [year, monthNum]);
  const monthStart = days[0];
  const monthEnd = days[days.length - 1];
  const firstDayOfWeek = new Date(year, monthNum - 1, 1).getDay();

  const shiftMonth = (delta: number) => {
    const dt = new Date(year, monthNum - 1 + delta, 1);
    setYearMonth(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`);
  };

  const travellingToday = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.status !== OrderStatus.Cancelled &&
          o.travelStartDate <= todayIso &&
          o.travelEndDate >= todayIso
      ),
    [orders, todayIso]
  );

  const visibleOrders = useMemo(
    () => (showCancelled ? orders : orders.filter((o) => o.status !== OrderStatus.Cancelled)),
    [orders, showCancelled]
  );

  /** Orders per month (YYYY-MM). A trip that crosses months counts in each. */
  const monthCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const o of visibleOrders) {
      const start = o.travelStartDate?.slice(0, 7);
      const end = (o.travelEndDate || o.travelStartDate)?.slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(start ?? '') || !/^\d{4}-\d{2}$/.test(end ?? '') || end < start) continue;
      let [y, m] = start.split('-').map(Number);
      // Guard against bad data producing a huge loop.
      for (let i = 0; i < 120; i++) {
        const key = `${y}-${String(m).padStart(2, '0')}`;
        counts.set(key, (counts.get(key) ?? 0) + 1);
        if (key === end) break;
        m += 1;
        if (m > 12) {
          m = 1;
          y += 1;
        }
      }
    }
    return counts;
  }, [visibleOrders]);

  const monthOrders = useMemo(() => {
    return orders
      .filter((o) => {
        if (!showCancelled && o.status === OrderStatus.Cancelled) return false;
        return o.travelStartDate <= monthEnd && o.travelEndDate >= monthStart;
      })
      .sort((a, b) => {
        const startCmp = a.travelStartDate.localeCompare(b.travelStartDate);
        if (startCmp !== 0) return startCmp;
        return a.name.localeCompare(b.name);
      });
  }, [orders, showCancelled, monthStart, monthEnd]);

  const dayOrdersMap = useMemo(() => {
    const map = new Map<string, TravelOrder[]>();
    for (const dayIso of days) map.set(dayIso, ordersOnDay(monthOrders, dayIso));
    return map;
  }, [days, monthOrders]);

  const selectedDayOrders = useMemo(
    () => (selectedDay ? ordersOnDay(visibleOrders, selectedDay) : []),
    [selectedDay, visibleOrders]
  );

  const closeDayPanel = useCallback(() => setSelectedDay(null), []);

  const shiftSelectedDay = (delta: number) => {
    if (!selectedDay) return;
    const next = addDays(selectedDay, delta);
    setSelectedDay(next);
    // Keep the calendar on the month of the day being looked at.
    if (next.slice(0, 7) !== yearMonth) setYearMonth(next.slice(0, 7));
  };

  const calendarCells = useMemo(() => {
    const blanks = Array.from({ length: firstDayOfWeek }, () => null as string | null);
    const total = [...blanks, ...days];
    while (total.length % 7 !== 0) {
      total.push(null);
    }
    return total;
  }, [firstDayOfWeek, days]);

  return (
    <div className="space-y-4">
      {/* Travelling Today */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <h2 className="text-base font-bold text-slate-800">
            Travelling Today ({todayIso})
          </h2>
          <span className="text-sm text-slate-500 tabular-nums">
            {travellingToday.length} {travellingToday.length === 1 ? 'person' : 'people'} scheduled
          </span>
        </div>

        {travellingToday.length === 0 ? (
          <p className="text-sm text-slate-500 mt-2">No staff scheduled to travel today.</p>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2.5">
            {travellingToday.map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => onEdit(o)}
                className="text-left px-3.5 py-2 rounded-xl border border-slate-200 bg-[#FAFBFD] hover:bg-[#EEF3FA] hover:border-[#C7D7ED] transition-colors"
              >
                <div className="text-[14px] font-semibold text-slate-800">
                  {o.name} <span className="text-slate-400 font-normal">·</span>{' '}
                  <span className="font-normal text-slate-600">{o.destination}</span>
                </div>
                <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                  {o.toNumber} · {formatTravelRange(o.travelStartDate, o.travelEndDate)}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            aria-label="Previous month"
            className="p-2 border border-slate-200 rounded-xl hover:bg-slate-50 text-slate-700"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <MonthYearPicker
            value={yearMonth}
            currentMonth={todayIso.slice(0, 7)}
            onChange={setYearMonth}
            monthCounts={monthCounts}
          />
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            aria-label="Next month"
            className="p-2 border border-slate-200 rounded-xl hover:bg-slate-50 text-slate-700"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setYearMonth(todayIso.slice(0, 7))}
            className="sm:ml-2 px-3.5 py-1.5 text-sm font-semibold text-[#2B4C7E] bg-[#EEF3FA] border border-[#D4E0F0] rounded-xl hover:bg-[#E2ECF8] whitespace-nowrap shrink-0"
          >
            Current Month
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showCancelled}
              onChange={(e) => setShowCancelled(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-[#2B4C7E]"
            />
            Show cancelled
          </label>

          <div className="inline-flex items-center p-1 bg-[#F3F5F8] rounded-xl">
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`px-3.5 py-1.5 text-sm font-semibold rounded-lg transition-colors ${
                viewMode === 'calendar'
                  ? 'bg-white text-slate-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Calendar Grid
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`px-3.5 py-1.5 text-sm font-semibold rounded-lg transition-colors ${
                viewMode === 'list'
                  ? 'bg-white text-slate-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Month List ({monthOrders.length})
            </button>
          </div>
        </div>
      </div>

      {/* Main View */}
      {viewMode === 'calendar' ? (
        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
          <div className="grid grid-cols-7 bg-[#F8F9FB] border-b border-slate-200">
            {WEEKDAYS.map((day) => (
              <div
                key={day}
                className="py-2.5 px-3 text-center text-[13px] font-semibold text-slate-500 border-r border-slate-100 last:border-r-0"
              >
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
            {calendarCells.map((dayIso, index) => {
              if (!dayIso) {
                return <div key={`blank-${index}`} className="min-h-[72px] sm:min-h-[132px] bg-[#FAFBFD]" />;
              }

              const dayNum = Number(dayIso.slice(8, 10));
              const isToday = dayIso === todayIso;
              const dayOrders = dayOrdersMap.get(dayIso) ?? [];
              const shown = dayOrders.slice(0, CHIPS_PER_DAY);
              const hidden = dayOrders.length - shown.length;
              const dayLabel = `${formatShortDate(dayIso)}, ${dayOrders.length} ${
                dayOrders.length === 1 ? 'order' : 'orders'
              }`;

              return (
                <div
                  key={dayIso}
                  onClick={() => setSelectedDay(dayIso)}
                  className={`min-h-[72px] sm:min-h-[132px] p-1.5 sm:p-2 flex flex-col gap-1 cursor-pointer transition-colors ${
                    isToday ? 'bg-[#F2F6FC] hover:bg-[#E9F0FA]' : 'bg-white hover:bg-[#FAFBFD]'
                  } ${selectedDay === dayIso ? 'ring-2 ring-inset ring-[#2B4C7E]' : ''}`}
                >
                  <div className="flex flex-col items-start sm:flex-row sm:items-center sm:justify-between gap-0.5 sm:gap-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedDay(dayIso);
                      }}
                      aria-label={`Open ${dayLabel}`}
                      className={`text-xs font-mono tabular-nums px-1.5 py-0.5 rounded-md hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2B4C7E] ${
                        isToday
                          ? 'bg-[#2B4C7E] text-white font-bold'
                          : 'text-slate-500 font-semibold'
                      }`}
                    >
                      {dayNum}
                    </button>
                    {dayOrders.length > 0 && (
                      <span
                        aria-hidden="true"
                        className="min-w-[22px] text-center text-[11px] font-bold tabular-nums px-1 sm:px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-600"
                      >
                        {dayOrders.length}
                      </span>
                    )}
                  </div>

                  <div className="hidden sm:flex flex-col gap-1">
                    {shown.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onEdit(o);
                        }}
                        title={`${o.name} (${o.toNumber}) — ${o.destination} · ${formatTravelRange(
                          o.travelStartDate,
                          o.travelEndDate
                        )} (${o.status}). Click to edit.`}
                        className={`w-full text-left px-2 py-1 rounded-md border text-xs font-medium truncate transition-colors ${CHIP_COLORS[o.status]}`}
                      >
                        {o.name}
                      </button>
                    ))}
                    {hidden > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedDay(dayIso);
                        }}
                        className="self-start px-1.5 py-0.5 text-xs font-semibold text-[#2B4C7E] rounded-md hover:bg-[#EEF3FA]"
                      >
                        +{hidden} more
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
          {monthOrders.length === 0 ? (
            <div className="p-10 text-center text-slate-500 text-[15px]">
              No travel orders scheduled in {formatMonthLabel(yearMonth)}.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {monthOrders.map((order) => (
                <div
                  key={order.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:bg-[#F8FAFC]"
                >
                  <div className="space-y-0.5">
                    <div className="text-[15px] font-semibold text-slate-800">
                      {order.name}{' '}
                      <span className="font-mono text-xs text-slate-400 font-normal ml-1">
                        {order.toNumber}
                      </span>
                    </div>
                    <div className="text-sm text-slate-600 tabular-nums">
                      {formatTravelRange(order.travelStartDate, order.travelEndDate)} ·{' '}
                      {order.destination}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusBadge status={order.status} />
                    <button
                      type="button"
                      onClick={() => onEdit(order)}
                      className="px-3 py-1.5 text-[13px] font-semibold text-slate-600 hover:text-[#2B4C7E] hover:bg-[#EEF3FA] rounded-lg transition-colors"
                    >
                      Edit
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {selectedDay && (
        <CalendarDayPanel
          dayIso={selectedDay}
          orders={selectedDayOrders}
          showCancelled={showCancelled}
          onClose={closeDayPanel}
          onEdit={onEdit}
          onShiftDay={shiftSelectedDay}
        />
      )}
    </div>
  );
};
