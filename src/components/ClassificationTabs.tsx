import React from 'react';
import { CLASSIFICATIONS, Classification } from '../types/travelOrder';

export const CLASSIFICATION_HINTS: Record<Classification, string> = {
  [Classification.Regular]: 'Alt+1',
  [Classification.Split]: 'Alt+2',
  [Classification.Vista]: 'Alt+3',
};

/** Alt+1 / Alt+2 / Alt+3 → Regular / Split / Vista, or null for any other key. */
export function classificationFromShortcut(e: React.KeyboardEvent): Classification | null {
  if (!e.altKey || e.ctrlKey || e.metaKey) return null;
  const index = ['1', '2', '3'].indexOf(e.key);
  return index >= 0 ? CLASSIFICATIONS[index] ?? null : null;
}

interface ClassificationTabsProps {
  labelId: string;
  value: Classification;
  onChange: (next: Classification) => void;
  hint?: string;
  className?: string;
  compact?: boolean;
}

/** Regular / Split / Vista as one row of tabs instead of a dropdown. */
export const ClassificationTabs: React.FC<ClassificationTabsProps> = ({
  labelId,
  value,
  onChange,
  hint,
  className = '',
  compact = false,
}) => (
  <div className={className}>
    <p
      id={labelId}
      className={`text-[14px] font-semibold text-slate-700 mb-1.5 ${compact ? 'lg:mb-1' : ''}`}
    >
      Classification
      {hint && <span className="ml-2 text-xs font-normal text-slate-400">{hint}</span>}
    </p>
    <div
      role="radiogroup"
      aria-labelledby={labelId}
      className="grid grid-cols-3 gap-1 p-1 bg-[#F3F5F8] border border-slate-200/80 rounded-xl"
    >
      {CLASSIFICATIONS.map((c) => {
        const active = value === c;
        return (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(c)}
            title={`${c} (${CLASSIFICATION_HINTS[c]})`}
            className={`px-3 rounded-lg text-[15px] ${
              compact ? 'min-h-[44px] py-2 lg:min-h-[30px] lg:py-1 lg:text-[14px]' : 'min-h-[44px] py-2'
            } font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2B4C7E]/40 ${
              active
                ? 'bg-[#2B4C7E] text-white shadow-sm'
                : 'text-slate-600 hover:bg-white hover:text-slate-900'
            }`}
          >
            {c}
          </button>
        );
      })}
    </div>
  </div>
);
