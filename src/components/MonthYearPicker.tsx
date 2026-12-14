import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { formatMonthLabel } from '../utils/dates';

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

interface MonthYearPickerProps {
  /** Selected month as YYYY-MM. */
  value: string;
  /** Month of today, as YYYY-MM, outlined in the grid. */
  currentMonth: string;
  onChange: (yearMonth: string) => void;
  /** Orders per month, keyed YYYY-MM. Months with none are left out. */
  monthCounts: Map<string, number>;
}

/**
 * The month title doubles as a button. It opens a small popover with a year
 * switcher and a 12-month grid that shows how many orders each month has.
 */
export const MonthYearPicker: React.FC<MonthYearPickerProps> = ({
  value,
  currentMonth,
  onChange,
  monthCounts,
}) => {
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(() => Number(value.slice(0, 4)));
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const selectedRef = useRef<HTMLButtonElement>(null);

  // Opening always starts on the selected month's year.
  useEffect(() => {
    if (open) setViewYear(Number(value.slice(0, 4)));
  }, [open, value]);

  useEffect(() => {
    if (!open) return;
    selectedRef.current?.focus();
    const onPointer = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointer);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const yearTotal = MONTHS_SHORT.reduce(
    (sum, _m, i) => sum + (monthCounts.get(`${viewYear}-${String(i + 1).padStart(2, '0')}`) ?? 0),
    0
  );

  const pick = (key: string) => {
    onChange(key);
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${formatMonthLabel(value)}. Choose month and year`}
        className="inline-flex items-center justify-center gap-1.5 min-w-[170px] px-2 sm:px-3 py-1.5 rounded-xl text-lg font-bold text-slate-800 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2B4C7E]"
      >
        {formatMonthLabel(value)}
        <ChevronDown
          className={`w-4 h-4 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Choose month and year"
          className="absolute z-30 left-1/2 -translate-x-1/2 mt-2 w-[300px] bg-white border border-slate-200 rounded-2xl shadow-lg p-3"
        >
          <div className="flex items-center justify-between mb-2">
            <button
              type="button"
              onClick={() => setViewYear((y) => y - 1)}
              aria-label="Previous year"
              className="p-2 rounded-lg hover:bg-slate-50 text-slate-700"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="text-center">
              <div className="text-base font-bold text-slate-800 tabular-nums">{viewYear}</div>
              <div className="text-xs text-slate-500 tabular-nums">
                {yearTotal} {yearTotal === 1 ? 'order' : 'orders'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setViewYear((y) => y + 1)}
              aria-label="Next year"
              className="p-2 rounded-lg hover:bg-slate-50 text-slate-700"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {MONTHS_SHORT.map((label, i) => {
              const key = `${viewYear}-${String(i + 1).padStart(2, '0')}`;
              const count = monthCounts.get(key) ?? 0;
              const selected = key === value;
              const isCurrent = key === currentMonth;
              return (
                <button
                  key={key}
                  ref={selected ? selectedRef : undefined}
                  type="button"
                  onClick={() => pick(key)}
                  aria-current={selected ? 'date' : undefined}
                  aria-label={`${formatMonthLabel(key)}, ${count} ${count === 1 ? 'order starts' : 'orders start'} this month`}
                  title="Orders whose travel starts in this month (all statuses)"
                  className={`flex flex-col items-center py-2 rounded-xl border text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2B4C7E] ${
                    selected
                      ? 'bg-[#2B4C7E] border-[#2B4C7E] text-white'
                      : isCurrent
                      ? 'border-[#2B4C7E] text-slate-800 hover:bg-[#EEF3FA]'
                      : 'border-transparent text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="font-semibold">{label}</span>
                  <span
                    className={`text-[11px] tabular-nums ${
                      selected ? 'text-white/85' : count ? 'text-slate-500' : 'text-slate-300'
                    }`}
                  >
                    {count || '–'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
