import React, { useEffect, useId, useMemo, useRef, useState } from 'react';

export interface AutocompleteOption {
  label: string;
  tag?: string;
}

interface AutocompleteInputProps {
  id?: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  suggestions: string[];
  getOptions?: (query: string) => AutocompleteOption[];
  onFirstFocus?: () => void;
  placeholder?: string;
  required?: boolean;
  error?: string;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  autoFocus?: boolean;
  /** Shorter box on desktop (lg and up); phones keep the 44px+ tap size. */
  compact?: boolean;
}

export const AutocompleteInput: React.FC<AutocompleteInputProps> = ({
  id,
  label,
  value,
  onChange,
  suggestions,
  getOptions,
  onFirstFocus,
  placeholder,
  required,
  error,
  inputRef,
  autoFocus,
  compact = false,
}) => {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const listboxId = `${inputId}-listbox`;

  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const focusedOnceRef = useRef(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const filteredSuggestions = useMemo<AutocompleteOption[]>(() => {
    if (getOptions) {
      return getOptions(value);
    }

    const query = value.trim().toLowerCase();
    const unique = Array.from(new Set(suggestions.map((s) => s.trim()).filter(Boolean)));
    if (!query) {
      return unique.slice(0, 8).map((s) => ({ label: s, tag: 'Previously used' }));
    }
    const startsWith = unique.filter((s) => s.toLowerCase().startsWith(query));
    const contains = unique.filter(
      (s) => !s.toLowerCase().startsWith(query) && s.toLowerCase().includes(query)
    );
    return [...startsWith, ...contains]
      .slice(0, 10)
      .map((s) => ({ label: s, tag: 'Previously used' }));
  }, [getOptions, suggestions, value]);

  const showDropdown =
    isOpen &&
    filteredSuggestions.length > 0 &&
    !(
      filteredSuggestions.length === 1 &&
      filteredSuggestions[0].label.toLowerCase() === value.trim().toLowerCase()
    );

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setHighlightedIndex(-1);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const selectSuggestion = (item: string) => {
    onChange(item);
    setIsOpen(false);
    setHighlightedIndex(-1);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showDropdown) {
      if (e.key === 'ArrowDown' && filteredSuggestions.length > 0) {
        setIsOpen(true);
        setHighlightedIndex(0);
        e.preventDefault();
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        prev < filteredSuggestions.length - 1 ? prev + 1 : 0
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        prev > 0 ? prev - 1 : filteredSuggestions.length - 1
      );
    } else if (e.key === 'Enter' && highlightedIndex >= 0) {
      e.preventDefault();
      selectSuggestion(filteredSuggestions[highlightedIndex].label);
    } else if (e.key === 'Enter') {
      // Nothing highlighted: if the typed text is the start of a suggestion
      // (e.g. "Batangas City" -> "Batangas City, Batangas"), take that
      // suggestion instead of saving the raw text.
      const typed = value.trim().toLowerCase();
      const match = typed
        ? filteredSuggestions.find((o) => o.label.toLowerCase().startsWith(typed))
        : undefined;
      if (match) {
        e.preventDefault();
        selectSuggestion(match.label);
      }
    } else if (e.key === 'Tab' && highlightedIndex >= 0) {
      selectSuggestion(filteredSuggestions[highlightedIndex].label);
      setIsOpen(false);
    } else if (e.key === 'Escape') {
      // Mark Escape as handled so a surrounding dialog does not also close.
      e.preventDefault();
      setIsOpen(false);
      setHighlightedIndex(-1);
    } else if (e.key === 'Tab') {
      setIsOpen(false);
      setHighlightedIndex(-1);
    }
  };

  const renderHighlightedLabel = (text: string) => {
    const tokens = value.trim().split(/[\s,]+/).filter(Boolean);
    if (tokens.length === 0) return <span>{text}</span>;
    const first = tokens[0];
    const idx = text.toLowerCase().indexOf(first.toLowerCase());
    if (idx === -1) return <span>{text}</span>;

    const before = text.slice(0, idx);
    const match = text.slice(idx, idx + first.length);
    const after = text.slice(idx + first.length);
    return (
      <span>
        {before}
        <strong className="font-bold text-[#2B4C7E]">{match}</strong>
        {after}
      </span>
    );
  };

  return (
    <div ref={wrapperRef} className="relative">
      <label
        htmlFor={inputId}
        className={`block text-[14px] font-semibold text-slate-700 mb-1.5 ${compact ? 'lg:mb-1' : ''}`}
      >
        {label}
        {required && <span className="text-rose-600 ml-1" aria-hidden="true">*</span>}
      </label>

      <input
        ref={inputRef}
        id={inputId}
        type="text"
        value={value}
        autoFocus={autoFocus}
        autoComplete="off"
        role="combobox"
        aria-expanded={showDropdown}
        aria-controls={listboxId}
        aria-autocomplete="list"
        aria-activedescendant={
          showDropdown && highlightedIndex >= 0 ? `${listboxId}-opt-${highlightedIndex}` : undefined
        }
        aria-invalid={error ? true : undefined}
        aria-required={required || undefined}
        aria-describedby={error ? `${inputId}-error` : undefined}
        placeholder={placeholder}
        onFocus={() => {
          setIsOpen(true);
          if (!focusedOnceRef.current) {
            focusedOnceRef.current = true;
            onFirstFocus?.();
          }
        }}
        onChange={(e) => {
          onChange(e.target.value);
          setIsOpen(true);
          setHighlightedIndex(-1);
        }}
        onKeyDown={handleKeyDown}
        onBlur={() => {
          // Close the list when focus leaves (options use mousedown, so a
          // click on one is handled before this runs).
          setIsOpen(false);
          setHighlightedIndex(-1);
        }}
        className={`w-full px-4 text-[15px] bg-[#FAFBFD] ${compact ? 'min-h-[44px] py-2.5 lg:min-h-[40px] lg:py-2' : 'min-h-[46px] py-2.5'} focus:bg-white border rounded-xl text-slate-800 placeholder:text-slate-400 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2B4C7E]/30 ${
          error
            ? 'border-rose-400 focus-visible:border-rose-500 focus-visible:ring-rose-500/30'
            : 'border-slate-200 hover:border-slate-300 focus-visible:border-[#2B4C7E]'
        }`}
      />

      {showDropdown && (
        <ul
          id={listboxId}
          role="listbox"
          className="absolute z-30 left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-lg max-h-64 overflow-y-auto py-1.5"
        >
          {filteredSuggestions.map((item, idx) => {
            const active = idx === highlightedIndex;
            return (
              <li
                key={item.label}
                id={`${listboxId}-opt-${idx}`}
                role="option"
                aria-selected={active}
                onMouseDown={(e) => {
                  e.preventDefault();
                  selectSuggestion(item.label);
                }}
                onMouseEnter={() => setHighlightedIndex(idx)}
                className={`px-4 py-2.5 text-[15px] cursor-pointer transition-colors flex items-center justify-between gap-3 ${
                  active
                    ? 'bg-[#EEF3FA] text-[#1E3A63] font-medium'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span className="truncate">{renderHighlightedLabel(item.label)}</span>
                <span className="text-xs text-slate-400 shrink-0">
                  {active ? 'Enter to select' : item.tag ?? ''}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {error && (
        <p id={`${inputId}-error`} className="mt-1.5 text-sm text-rose-700 font-medium" role="alert">
          {error}
        </p>
      )}
    </div>
  );
};
