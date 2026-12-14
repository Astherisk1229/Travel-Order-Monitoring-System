import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { AutocompleteInput, AutocompleteOption } from './AutocompleteInput';
import { MAX_DESTINATIONS } from '../utils/destinationList';

interface DestinationsInputProps {
  idPrefix: string;
  values: string[];
  onChange: (values: string[]) => void;
  suggestions: string[];
  getOptions?: (query: string) => AutocompleteOption[];
  placeholder?: string;
  required?: boolean;
  error?: string;
  compact?: boolean;
}

/** One box per destination, with "Add another destination" below. */
export const DestinationsInput: React.FC<DestinationsInputProps> = ({
  idPrefix,
  values,
  onChange,
  suggestions,
  getOptions,
  placeholder,
  required,
  error,
  compact = false,
}) => {
  const rows = values.length > 0 ? values : [''];
  // The row that was just added gets the cursor.
  const [focusIndex, setFocusIndex] = useState<number | null>(null);

  const setAt = (index: number, value: string) => {
    const next = [...rows];
    next[index] = value;
    onChange(next);
  };

  const removeAt = (index: number) => {
    const next = rows.filter((_, i) => i !== index);
    onChange(next.length > 0 ? next : ['']);
    setFocusIndex(null);
  };

  const addRow = () => {
    setFocusIndex(rows.length);
    onChange([...rows, '']);
  };

  const atLimit = rows.length >= MAX_DESTINATIONS;
  const canAdd = !atLimit && rows[rows.length - 1].trim() !== '';

  return (
    <div className={compact ? 'space-y-3 lg:space-y-2' : 'space-y-3'}>
      {rows.map((value, index) => (
        <div key={index} className="flex items-start gap-2">
          <div className="flex-1 min-w-0">
            <AutocompleteInput
              id={index === 0 ? idPrefix : `${idPrefix}-${index + 1}`}
              label={rows.length > 1 ? `Destination ${index + 1}` : 'Destination'}
              value={value}
              onChange={(val) => setAt(index, val)}
              suggestions={suggestions}
              getOptions={getOptions}
              placeholder={index === 0 ? placeholder : 'Next destination...'}
              required={required && index === 0}
              error={index === 0 ? error : undefined}
              autoFocus={focusIndex === index}
              compact={compact}
            />
          </div>
          {rows.length > 1 && (
            <button
              type="button"
              onClick={() => removeAt(index)}
              aria-label={`Remove destination ${index + 1}`}
              title="Remove this destination"
              className={`${compact ? 'mt-7 lg:mt-6' : 'mt-[30px]'} p-3 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-xl shrink-0 transition-colors`}
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      ))}
      <button
        type="button"
        onClick={addRow}
        disabled={!canAdd}
        title={
          atLimit
            ? `An order can have at most ${MAX_DESTINATIONS} destinations`
            : canAdd
              ? undefined
              : 'Fill in the destination above first'
        }
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2B4C7E] px-2 py-1.5 rounded-lg hover:bg-[#EEF3FA] transition-colors disabled:opacity-40 disabled:hover:bg-transparent disabled:cursor-not-allowed"
      >
        <Plus className="w-4 h-4" />
        Add another destination
      </button>
      {atLimit && (
        <p className="text-xs text-slate-500 px-2">
          Maximum of {MAX_DESTINATIONS} destinations per order.
        </p>
      )}
    </div>
  );
};
