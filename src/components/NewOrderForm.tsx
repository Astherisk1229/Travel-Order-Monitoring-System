import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Lock, Plus, RotateCcw, Unlock } from 'lucide-react';
import { Spinner, useDelayedFlag } from './Loading';
import {
  CLASSIFICATIONS,
  Classification,
  ORDER_STATUSES,
  OrderStatus,
  TravelOrder,
  TravelOrderInput,
} from '../types/travelOrder';
import { formatTravelRange, getTodayISO } from '../utils/dates';
import {
  farAheadWarning,
  generateNextToNumber,
  getTwoDigitYear,
  isValidToNumber,
  nextAutoToNumber,
} from '../utils/toNumber';
import { useToCounter } from './useToCounter';
import {
  buildTravellerSummaries,
  findExactTraveller,
  findOverlappingOrders,
  searchTravellerOptions,
} from '../utils/travellers';
import { preloadBarangays, searchDestinations } from '../data/destinations';
import { AutocompleteInput } from './AutocompleteInput';
import { ClassificationTabs, classificationFromShortcut } from './ClassificationTabs';
import { DestinationsInput } from './DestinationsInput';
import {
  MAX_DESTINATIONS,
  collectKnownDestinations,
  countDestinations,
  joinDestinations,
} from '../utils/destinationList';
import { STATUS_STYLES } from './StatusBadge';

interface NewOrderFormProps {
  existingOrders: TravelOrder[];
  /** False while the database has never answered: the next TO # is unknown. */
  numberingReady?: boolean;
  onSave: (input: TravelOrderInput, addAnother: boolean, autoNumber: boolean) => Promise<void>;
  onDirtyChange?: (isDirty: boolean) => void;
}

const CLASSIFICATION_STORAGE_KEY = 'toms_new_order_classification_v1';


function readStickyClassification(): Classification {
  try {
    const saved = localStorage.getItem(CLASSIFICATION_STORAGE_KEY);
    if (saved && (CLASSIFICATIONS as string[]).includes(saved)) return saved as Classification;
  } catch {
    // Storage blocked: fall back to Regular.
  }
  return Classification.Regular;
}

interface FormErrors {
  toNumber?: string;
  entryDate?: string;
  name?: string;
  travelStartDate?: string;
  travelEndDate?: string;
  destination?: string;
}

export const NewOrderForm: React.FC<NewOrderFormProps> = ({
  existingOrders,
  numberingReady = true,
  onSave,
  onDirtyChange,
}) => {
  const nameInputRef = useRef<HTMLInputElement>(null);

  const [entryDate, setEntryDate] = useState<string>(getTodayISO);
  const [overrideToNumber, setOverrideToNumber] = useState<boolean>(false);
  // The preview follows the shared counter (only auto numbers move it), so a
  // mistyped manual number far ahead does not change the next auto number.
  const entryYy = getTwoDigitYear(entryDate);
  const counterLast = useToCounter(entryYy);
  const autoToNumber = useMemo(
    () => nextAutoToNumber(existingOrders, entryDate, counterLast),
    [existingOrders, entryDate, counterLast]
  );
  // A typed number far above the last one needs a second Save to confirm.
  const [farAheadConfirmed, setFarAheadConfirmed] = useState<string>('');
  const [manualToNumber, setManualToNumber] = useState<string>(autoToNumber);

  const [name, setName] = useState<string>('');
  const [travelStartDate, setTravelStartDate] = useState<string>('');
  const [travelEndDate, setTravelEndDate] = useState<string>('');
  const [destinations, setDestinations] = useState<string[]>(['']);
  // The classification tab stays selected between entries (and reloads), so
  // a batch of Split or Vista orders needs only one click.
  const [classification, setClassificationState] = useState<Classification>(
    readStickyClassification
  );
  const setClassification = (next: Classification) => {
    setClassificationState(next);
    try {
      localStorage.setItem(CLASSIFICATION_STORAGE_KEY, next);
    } catch {
      // Ignore: the choice still holds for this visit.
    }
  };
  const destination = joinDestinations(destinations);
  const [status, setStatus] = useState<OrderStatus>(OrderStatus.Pending);
  const [remarks, setRemarks] = useState<string>('');

  const [errors, setErrors] = useState<FormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  // Which save button was pressed, so only that one shows "Saving…".
  const [submitMode, setSubmitMode] = useState<'addAnother' | 'viewList'>('viewList');
  const showSaving = useDelayedFlag(isSubmitting);
  const [barangaysLoaded, setBarangaysLoaded] = useState<boolean>(false);

  useEffect(() => {
    void preloadBarangays().then(() => setBarangaysLoaded(true));
  }, []);

  const isDirty = Boolean(
    name.trim() ||
      travelStartDate ||
      travelEndDate ||
      destination ||
      remarks.trim() ||
      overrideToNumber
  );

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const travellerSummaries = useMemo(
    () => buildTravellerSummaries(existingOrders),
    [existingOrders]
  );

  const knownNames = useMemo(
    () => travellerSummaries.map((s) => s.displayName),
    [travellerSummaries]
  );

  const getTravellerOptions = useCallback(
    (q: string) => searchTravellerOptions(q, travellerSummaries),
    [travellerSummaries]
  );

  const matchedTraveller = useMemo(
    () => findExactTraveller(name, travellerSummaries),
    [name, travellerSummaries]
  );

  const overlappingOrders = useMemo(
    () => findOverlappingOrders(matchedTraveller, travelStartDate, travelEndDate),
    [matchedTraveller, travelStartDate, travelEndDate]
  );

  const knownDestinations = useMemo(
    () => collectKnownDestinations(existingOrders),
    [existingOrders]
  );

  const getDestinationOptions = useCallback(
    (q: string) => {
      void barangaysLoaded;
      return searchDestinations(q, knownDestinations);
    },
    [knownDestinations, barangaysLoaded]
  );

  useEffect(() => {
    if (!overrideToNumber) {
      setManualToNumber(autoToNumber);
    }
  }, [autoToNumber, overrideToNumber]);

  const effectiveToNumber = overrideToNumber ? manualToNumber.trim() : autoToNumber;

  const validate = (): boolean => {
    const nextErrors: FormErrors = {};

    if (!effectiveToNumber) {
      nextErrors.toNumber = 'TO Number is required.';
    } else if (!isValidToNumber(effectiveToNumber)) {
      nextErrors.toNumber = 'Format must be YY-NNNN (e.g. 26-5341).';
    } else if (
      existingOrders.some(
        (o) => o.toNumber.trim().toUpperCase() === effectiveToNumber.toUpperCase()
      )
    ) {
      nextErrors.toNumber = `TO # ${effectiveToNumber} already exists.`;
    } else if (overrideToNumber && effectiveToNumber.startsWith(`${entryYy}-`)) {
      const reference =
        counterLast ??
        Number.parseInt(generateNextToNumber(existingOrders, entryDate).slice(3), 10) - 1;
      const warning = farAheadWarning(effectiveToNumber, reference);
      if (warning && farAheadConfirmed !== effectiveToNumber) {
        nextErrors.toNumber = warning;
        setFarAheadConfirmed(effectiveToNumber);
      }
    }

    if (!entryDate) nextErrors.entryDate = 'Entry date is required.';
    if (!name.trim()) nextErrors.name = 'Traveller name is required.';
    if (!travelStartDate) nextErrors.travelStartDate = 'Travel start date is required.';
    if (!travelEndDate) {
      nextErrors.travelEndDate = 'Travel end date is required.';
    } else if (travelStartDate && travelEndDate < travelStartDate) {
      nextErrors.travelEndDate = 'End date must be on or after start date.';
    }
    if (!destination) nextErrors.destination = 'Destination is required.';
    else if (countDestinations(destination) > MAX_DESTINATIONS) {
      nextErrors.destination = `An order can have at most ${MAX_DESTINATIONS} destinations.`;
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const resetForNext = () => {
    setOverrideToNumber(false);
    setFarAheadConfirmed('');
    setName('');
    setTravelStartDate('');
    setTravelEndDate('');
    setDestinations(['']);
    setStatus(OrderStatus.Pending);
    setRemarks('');
    setErrors({});
    requestAnimationFrame(() => {
      nameInputRef.current?.focus();
    });
  };

  const submitForm = async (addAnother: boolean) => {
    if (isSubmitting) return;
    if (!validate()) return;

    setSubmitMode(addAnother ? 'addAnother' : 'viewList');
    setIsSubmitting(true);
    try {
      await onSave(
        {
          toNumber: effectiveToNumber,
          entryDate,
          name: name.trim(),
          travelStartDate,
          travelEndDate,
          destination,
          classification,
          status,
          remarks: remarks.trim(),
        },
        addAnother,
        !overrideToNumber
      );
      resetForNext();
    } catch {
      // The error was already shown to the user; keep the form as typed.
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStartDateChange = (val: string) => {
    setTravelStartDate(val);
    if (val && (!travelEndDate || travelEndDate < val)) {
      setTravelEndDate(val);
    }
    if (errors.travelStartDate || errors.travelEndDate) {
      setErrors((prev) => ({ ...prev, travelStartDate: undefined, travelEndDate: undefined }));
    }
  };

  const handleFormKeyDown = (e: React.KeyboardEvent<HTMLFormElement>) => {
    const tab = classificationFromShortcut(e);
    if (tab) {
      e.preventDefault();
      setClassification(tab);
    } else if (e.altKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      void submitForm(false);
    } else if (e.altKey && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      void submitForm(true);
    }
  };

  // Desktop (lg+) uses shorter boxes so the whole form fits a laptop screen;
  // phones keep the 44px+ tap size.
  const inputBase =
    'w-full min-h-[44px] px-4 py-2.5 lg:min-h-[40px] lg:py-2 text-[15px] bg-[#FAFBFD] focus:bg-white border rounded-xl text-slate-800 placeholder:text-slate-400 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2B4C7E]/30';
  const labelBase = 'block text-[14px] font-semibold text-slate-700 mb-1.5 lg:mb-1';

  return (
    <div className="max-w-3xl mx-auto">
      <div className="bg-white border border-slate-200/90 rounded-2xl shadow-xs">
        <form
          onSubmit={(e) => {
            // Enter saves and keeps the form open for the next order.
            e.preventDefault();
            void submitForm(true);
          }}
          onKeyDown={handleFormKeyDown}
          noValidate
        >
          <div className="px-6 pt-5 pb-5 sm:px-8 lg:pt-4 space-y-4 lg:space-y-3">
            <p className="text-xs text-slate-500">
              Fields marked with <span className="text-rose-600 font-semibold">*</span> are required.
            </p>

            {/* Classification, TO Number & Entry Date share one row on wide screens */}
            <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)_minmax(0,1fr)] gap-4">
              <ClassificationTabs
                labelId="classification-label"
                value={classification}
                onChange={setClassification}
                hint="stays for the next order"
                compact
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:contents gap-4">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5 lg:mb-1">
                    <label
                      htmlFor="to-number-input"
                      className="block text-[14px] font-semibold text-slate-700 whitespace-nowrap"
                    >
                      TO Number <span className="text-rose-600" aria-hidden="true">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !overrideToNumber;
                        setOverrideToNumber(next);
                        if (!next) {
                          setManualToNumber(autoToNumber);
                          setErrors((prev) => ({ ...prev, toNumber: undefined }));
                        }
                      }}
                      title={overrideToNumber ? `Go back to the automatic number (${autoToNumber})` : 'Type a TO number yourself'}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#2B4C7E] hover:underline whitespace-nowrap shrink-0"
                    >
                      {overrideToNumber ? (
                        <>
                          <Lock className="w-3.5 h-3.5" />
                          Use auto #
                        </>
                      ) : (
                        <>
                          <Unlock className="w-3.5 h-3.5" />
                          Edit TO #
                        </>
                      )}
                    </button>
                  </div>
                  <input
                    id="to-number-input"
                    type="text"
                    value={numberingReady || overrideToNumber ? effectiveToNumber : ''}
                    placeholder={numberingReady ? '26-0001' : 'Given when connected'}
                    readOnly={!overrideToNumber}
                    onChange={(e) => {
                      setManualToNumber(e.target.value);
                      if (errors.toNumber) setErrors((prev) => ({ ...prev, toNumber: undefined }));
                    }}
                    className={`w-full min-h-[44px] px-4 py-2.5 lg:min-h-[40px] lg:py-2 text-[15px] font-mono tabular-nums border rounded-xl transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2B4C7E]/30 ${
                      overrideToNumber
                        ? 'bg-white border-slate-300 text-slate-800'
                        : 'bg-[#F3F5F8] border-slate-200 text-slate-600 cursor-default'
                    } ${errors.toNumber ? 'border-rose-400 focus-visible:ring-rose-500/30' : ''}`}
                  />
                  {overrideToNumber && numberingReady && (
                    <p className="mt-1 text-xs text-slate-500">
                      Auto number: <span className="font-mono">{autoToNumber}</span>
                    </p>
                  )}
                  {errors.toNumber && (
                    <p className="mt-1.5 text-sm text-rose-700 font-medium" role="alert">
                      {errors.toNumber}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="entry-date-input" className={labelBase}>
                    Entry Date <span className="text-rose-600" aria-hidden="true">*</span>
                  </label>
                  <input
                    id="entry-date-input"
                    type="date"
                    value={entryDate}
                    onChange={(e) => {
                      setEntryDate(e.target.value);
                      if (errors.entryDate) setErrors((prev) => ({ ...prev, entryDate: undefined }));
                    }}
                    className={`${inputBase} font-mono tabular-nums border-slate-200 hover:border-slate-300`}
                  />
                  {errors.entryDate && (
                    <p className="mt-1.5 text-sm text-rose-700 font-medium" role="alert">
                      {errors.entryDate}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/*
              On md+ screens Status sits beside the travel dates, but it stays after
              Destination in the page order so Tab still goes
              Name → Start → End → Destination → Status → Remarks.
            */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-x-4 gap-y-4 lg:gap-y-3">
              {/* Name */}
              <div className="space-y-1.5 md:col-span-3 md:row-start-1">
                <AutocompleteInput
                  id="traveller-name-input"
                  label="Traveller Name"
                  value={name}
                  onChange={(val) => {
                    setName(val);
                    if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
                  }}
                  suggestions={knownNames}
                  getOptions={getTravellerOptions}
                  placeholder="Start typing name (suggests existing travellers)..."
                  required
                  error={errors.name}
                  inputRef={nameInputRef}
                  autoFocus
                  compact
                />
                {matchedTraveller && (
                  <p className="text-xs text-slate-500">
                    In records: <strong className="text-slate-700">{matchedTraveller.totalCount}</strong>{' '}
                    {matchedTraveller.totalCount === 1 ? 'order' : 'orders'}
                    {matchedTraveller.openCount > 0 && (
                      <span className="text-amber-700 font-medium">
                        {' '}({matchedTraveller.openCount} open)
                      </span>
                    )}{' '}
                    · Latest: <span className="font-mono">{matchedTraveller.latestOrder.toNumber}</span> ({matchedTraveller.latestOrder.destination})
                  </p>
                )}
                {overlappingOrders.length > 0 && (
                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 font-medium">
                    Heads-up: {matchedTraveller?.displayName} already has{' '}
                    <span className="font-mono">{overlappingOrders[0].toNumber}</span> (
                    {formatTravelRange(
                      overlappingOrders[0].travelStartDate,
                      overlappingOrders[0].travelEndDate
                    )}{' '}
                    to {overlappingOrders[0].destination}) overlapping these dates.
                  </p>
                )}
              </div>

              {/* Travel Start */}
              <div className="md:row-start-2 md:col-start-1">
                <label htmlFor="travel-start-input" className={labelBase}>
                  Travel Start Date <span className="text-rose-600" aria-hidden="true">*</span>
                </label>
                <input
                  id="travel-start-input"
                  type="date"
                  value={travelStartDate}
                  onChange={(e) => handleStartDateChange(e.target.value)}
                  className={`${inputBase} font-mono tabular-nums ${
                    errors.travelStartDate
                      ? 'border-rose-400 focus-visible:ring-rose-500/30'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                />
                {errors.travelStartDate && (
                  <p className="mt-1.5 text-sm text-rose-700 font-medium" role="alert">
                    {errors.travelStartDate}
                  </p>
                )}
              </div>

              {/* Travel End */}
              <div className="md:row-start-2 md:col-start-2">
                <label htmlFor="travel-end-input" className={labelBase}>
                  Travel End Date <span className="text-rose-600" aria-hidden="true">*</span>
                </label>
                <input
                  id="travel-end-input"
                  type="date"
                  value={travelEndDate}
                  min={travelStartDate || undefined}
                  onChange={(e) => {
                    setTravelEndDate(e.target.value);
                    if (errors.travelEndDate) {
                      setErrors((prev) => ({ ...prev, travelEndDate: undefined }));
                    }
                  }}
                  className={`${inputBase} font-mono tabular-nums ${
                    errors.travelEndDate
                      ? 'border-rose-400 focus-visible:ring-rose-500/30'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                />
                {errors.travelEndDate && (
                  <p className="mt-1.5 text-sm text-rose-700 font-medium" role="alert">
                    {errors.travelEndDate}
                  </p>
                )}
              </div>

              {/* Destinations */}
              <div className="md:col-span-3 md:row-start-3">
                <DestinationsInput
                  idPrefix="destination-input"
                  values={destinations}
                  onChange={(vals) => {
                    setDestinations(vals);
                    if (errors.destination) setErrors((prev) => ({ ...prev, destination: undefined }));
                  }}
                  suggestions={knownDestinations}
                  getOptions={getDestinationOptions}
                  placeholder="Type barangay, municipality, city, or province (e.g. Ned, Lake Sebu)..."
                  required
                  error={errors.destination}
                  compact
                />
              </div>

              {/* Status (shown beside the dates, reached by Tab after Destination) */}
              <div className="md:row-start-2 md:col-start-3">
                <label htmlFor="status-select" className={labelBase}>
                  Status
                </label>
                <select
                  id="status-select"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as OrderStatus)}
                  className={`w-full min-h-[44px] px-4 py-2.5 lg:min-h-[40px] lg:py-2 text-[15px] font-semibold border rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2B4C7E]/30 ${STATUS_STYLES[status]}`}
                >
                  {ORDER_STATUSES.map((s) => (
                    <option key={s} value={s} className="bg-white text-slate-800 font-normal">
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              {/* Remarks */}
              <div className="md:col-span-3 md:row-start-4">
                <label htmlFor="remarks-input" className={labelBase}>
                  Remarks <span className="text-slate-400 font-normal">(optional)</span>
                </label>
                <input
                  id="remarks-input"
                  type="text"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Purpose, flight notes, or follow-up reminder..."
                  className={`${inputBase} border-slate-200 hover:border-slate-300`}
                />
              </div>
            </div>
          </div>

          {/* Save bar: on tablets and computers it stays at the bottom of the window while the form is longer than the screen */}
          <div className="md:sticky md:bottom-0 z-10 px-6 py-3 sm:px-8 bg-white/95 backdrop-blur-xs border-t border-slate-200 rounded-b-2xl shadow-[0_-4px_12px_-6px_rgba(15,23,42,0.12)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {isDirty ? (
                <button
                  type="button"
                  onClick={resetForNext}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-800 px-2 py-1.5 rounded-lg hover:bg-slate-100 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Clear Form
                </button>
              ) : (
                <span className="text-xs text-slate-400">
                  Keyboard: Enter or Alt+A Save &amp; Add Another · Alt+S Save &amp; View List · Alt+1/2/3 Classification
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                disabled={isSubmitting}
                aria-busy={isSubmitting && submitMode === 'viewList'}
                onClick={() => void submitForm(false)}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] lg:min-h-[40px] px-5 py-2 text-[14px] font-semibold text-[#2B4C7E] bg-[#EEF3FA] border border-[#D4E0F0] rounded-xl hover:bg-[#E2ECF8] transition-colors whitespace-nowrap shrink-0 disabled:opacity-80 disabled:cursor-wait"
              >
                {showSaving && submitMode === 'viewList' ? <Spinner /> : <Check className="w-4 h-4" />}
                {showSaving && submitMode === 'viewList' ? 'Saving…' : <>Save &amp; View List</>}
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                aria-busy={isSubmitting && submitMode === 'addAnother'}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] lg:min-h-[40px] px-5 py-2 text-[14px] font-semibold text-white bg-[#2B4C7E] rounded-xl hover:bg-[#223D66] transition-colors whitespace-nowrap shrink-0 disabled:opacity-80 disabled:cursor-wait"
              >
                {showSaving && submitMode === 'addAnother' ? <Spinner /> : <Plus className="w-4 h-4" />}
                {showSaving && submitMode === 'addAnother' ? 'Saving…' : <>Save &amp; Add Another</>}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
