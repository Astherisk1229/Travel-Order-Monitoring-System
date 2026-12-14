import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDialogFocus } from './useDialogFocus';
import { Lock, Trash2, Unlock, X } from 'lucide-react';
import { Spinner, useDelayedFlag } from './Loading';
import {
  Classification,
  ORDER_STATUSES,
  OrderStatus,
  TravelOrder,
  TravelOrderInput,
} from '../types/travelOrder';
import { farAheadWarning, generateNextToNumber, isValidToNumber } from '../utils/toNumber';
import { useToCounter } from './useToCounter';
import {
  buildTravellerSummaries,
  searchTravellerOptions,
} from '../utils/travellers';
import { preloadBarangays, searchDestinations } from '../data/destinations';
import { ClassificationTabs, classificationFromShortcut } from './ClassificationTabs';
import { DestinationsInput } from './DestinationsInput';
import {
  MAX_DESTINATIONS,
  collectKnownDestinations,
  countDestinations,
  joinDestinations,
  splitDestinations,
} from '../utils/destinationList';
import { AutocompleteInput } from './AutocompleteInput';
import { STATUS_STYLES } from './StatusBadge';

interface EditOrderModalProps {
  order: TravelOrder | null;
  existingOrders: TravelOrder[];
  onClose: () => void;
  onSave: (id: string, patch: Partial<TravelOrderInput>) => Promise<void>;
  /** Moves the order to "Recently deleted" (it can be restored for 30 days). */
  onDelete?: (order: TravelOrder) => void;
}

export const EditOrderModal: React.FC<EditOrderModalProps> = ({
  order,
  existingOrders,
  onClose,
  onSave,
  onDelete,
}) => {
  const [overrideToNumber, setOverrideToNumber] = useState(false);
  const [toNumber, setToNumber] = useState('');
  const [entryDate, setEntryDate] = useState('');
  const [name, setName] = useState('');
  const [travelStartDate, setTravelStartDate] = useState('');
  const [travelEndDate, setTravelEndDate] = useState('');
  const [destinations, setDestinations] = useState<string[]>(['']);
  const [classification, setClassification] = useState<Classification>(Classification.Regular);
  const [status, setStatus] = useState<OrderStatus>(OrderStatus.Pending);
  const [remarks, setRemarks] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const showSaving = useDelayedFlag(saving);
  const [barangaysLoaded, setBarangaysLoaded] = useState(false);
  // "Discard changes?" question shown inside the dialog.
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  // A typed TO # far above the last one needs a second Save to confirm.
  const [farAheadConfirmed, setFarAheadConfirmed] = useState('');
  const typedYy = /^\d{2}-/.test(toNumber.trim()) ? toNumber.trim().slice(0, 2) : '';
  const counterLast = useToCounter(typedYy);
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogFocus(panelRef, Boolean(order), '#edit-name');

  useEffect(() => {
    void preloadBarangays().then(() => setBarangaysLoaded(true));
  }, []);

  useEffect(() => {
    if (!order) return;
    setOverrideToNumber(false);
    setToNumber(order.toNumber);
    setEntryDate(order.entryDate);
    setName(order.name);
    setTravelStartDate(order.travelStartDate);
    setTravelEndDate(order.travelEndDate);
    const parts = splitDestinations(order.destination);
    setDestinations(parts.length > 0 ? parts : ['']);
    setClassification(order.classification);
    setStatus(order.status);
    setRemarks(order.remarks);
    setError('');
    setConfirmDiscard(false);
    setFarAheadConfirmed('');
  }, [order]);

  const isDirty = Boolean(
    order &&
      (toNumber.trim() !== order.toNumber ||
        entryDate !== order.entryDate ||
        name.trim() !== order.name.trim() ||
        travelStartDate !== order.travelStartDate ||
        travelEndDate !== order.travelEndDate ||
        joinDestinations(destinations) !== joinDestinations(splitDestinations(order.destination)) ||
        classification !== order.classification ||
        status !== order.status ||
        remarks.trim() !== order.remarks.trim())
  );

  // Close, but ask first when something was changed.
  const requestClose = useCallback(() => {
    if (saving) return;
    if (isDirty) {
      setConfirmDiscard(true);
      requestAnimationFrame(() =>
        document.getElementById('edit-keep-editing')?.focus()
      );
    } else {
      onClose();
    }
  }, [saving, isDirty, onClose]);

  useEffect(() => {
    if (!order) return;
    const onKey = (e: KeyboardEvent) => {
      // Ignore Escape that a suggestion list already used to close itself.
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (confirmDiscard) {
        setConfirmDiscard(false);
      } else {
        requestClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [order, requestClose, confirmDiscard]);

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

  const knownDestinations = useMemo(
    () =>
      collectKnownDestinations(existingOrders),
    [existingOrders]
  );

  const getDestinationOptions = useCallback(
    (q: string) => {
      void barangaysLoaded;
      return searchDestinations(q, knownDestinations);
    },
    [knownDestinations, barangaysLoaded]
  );

  if (!order) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTo = toNumber.trim();
    if (!isValidToNumber(trimmedTo)) {
      setError('TO Number must follow YY-NNNN format (e.g. 26-5341).');
      return;
    }
    // Only check for duplicates when the TO # itself was changed, so an order
    // that already shares its number with another can still be corrected.
    const toNumberChanged = trimmedTo.toUpperCase() !== order.toNumber.trim().toUpperCase();
    const duplicate =
      toNumberChanged &&
      existingOrders.some(
        (o) => o.id !== order.id && o.toNumber.trim().toUpperCase() === trimmedTo.toUpperCase()
      );
    if (duplicate) {
      setError(`TO # ${trimmedTo} already exists on another order.`);
      return;
    }
    if (toNumberChanged && farAheadConfirmed !== trimmedTo) {
      const others = existingOrders.filter((o) => o.id !== order.id);
      const reference =
        counterLast ??
        Number.parseInt(generateNextToNumber(others, `20${typedYy}-01-01`).slice(3), 10) - 1;
      const warning = farAheadWarning(trimmedTo, reference);
      if (warning) {
        setFarAheadConfirmed(trimmedTo);
        setError(warning);
        return;
      }
    }
    if (!name.trim()) {
      setError('Traveller name is required.');
      return;
    }
    if (!travelStartDate || !travelEndDate) {
      setError('Travel start and end dates are required.');
      return;
    }
    if (travelEndDate < travelStartDate) {
      setError('Travel end date must be on or after start date.');
      return;
    }
    const destination = joinDestinations(destinations);
    if (!destination) {
      setError('Destination is required.');
      return;
    }
    if (countDestinations(destination) > MAX_DESTINATIONS) {
      setError(`An order can have at most ${MAX_DESTINATIONS} destinations.`);
      return;
    }

    setSaving(true);
    try {
      await onSave(order.id, {
        toNumber: trimmedTo,
        entryDate,
        name: name.trim(),
        travelStartDate,
        travelEndDate,
        destination,
        classification,
        status,
        remarks: remarks.trim(),
      });
      onClose();
    } catch {
      // The error was already shown; keep the dialog open with the edits.
    } finally {
      setSaving(false);
    }
  };

  const fieldCls =
    'w-full min-h-[44px] px-3.5 py-2 text-[15px] bg-[#FAFBFD] focus:bg-white border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2B4C7E]/30';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-order-title"
    >
      <div
        ref={panelRef}
        className="bg-white border border-slate-200 rounded-2xl w-full max-w-2xl shadow-xl overflow-hidden my-auto"
      >
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 id="edit-order-title" className="text-lg font-bold text-slate-800">
            Edit Travel Order <span className="font-mono text-[#2B4C7E]">{order.toNumber}</span>
          </h2>
          <button
            type="button"
            onClick={requestClose}
            disabled={saving}
            aria-label="Close edit dialog"
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          onKeyDown={(e) => {
            const tab = classificationFromShortcut(e);
            if (tab) {
              e.preventDefault();
              setClassification(tab);
            }
          }}
          className="p-6 space-y-5"
        >
          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-sm font-medium text-rose-800"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="edit-to-number"
                  className="block text-[14px] font-semibold text-slate-700"
                >
                  TO Number
                </label>
                <button
                  type="button"
                  onClick={() => {
                    if (overrideToNumber) setToNumber(order.toNumber);
                    setOverrideToNumber(!overrideToNumber);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#2B4C7E] hover:underline"
                >
                  {overrideToNumber ? (
                    <>
                      <Lock className="w-3.5 h-3.5" /> Keep Original
                    </>
                  ) : (
                    <>
                      <Unlock className="w-3.5 h-3.5" /> Edit TO #
                    </>
                  )}
                </button>
              </div>
              <input
                id="edit-to-number"
                type="text"
                value={toNumber}
                readOnly={!overrideToNumber}
                onChange={(e) => setToNumber(e.target.value)}
                className={`w-full min-h-[44px] px-3.5 py-2 text-[15px] font-mono tabular-nums border rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2B4C7E]/30 ${
                  overrideToNumber
                    ? 'bg-white border-slate-300 text-slate-800'
                    : 'bg-[#F3F5F8] border-slate-200 text-slate-600'
                }`}
              />
            </div>

            <div>
              <label
                htmlFor="edit-entry-date"
                className="block text-[14px] font-semibold text-slate-700 mb-1.5"
              >
                Entry Date
              </label>
              <input
                id="edit-entry-date"
                type="date"
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                className={`${fieldCls} font-mono tabular-nums`}
              />
            </div>
          </div>

          <AutocompleteInput
            id="edit-name"
            label="Traveller Name"
            value={name}
            onChange={setName}
            suggestions={knownNames}
            getOptions={getTravellerOptions}
            placeholder="Start typing name..."
            required
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="edit-start-date"
                className="block text-[14px] font-semibold text-slate-700 mb-1.5"
              >
                Travel Start Date <span className="text-rose-600">*</span>
              </label>
              <input
                id="edit-start-date"
                type="date"
                value={travelStartDate}
                onChange={(e) => {
                  const val = e.target.value;
                  setTravelStartDate(val);
                  if (val && travelEndDate < val) setTravelEndDate(val);
                }}
                className={`${fieldCls} font-mono tabular-nums`}
              />
            </div>

            <div>
              <label
                htmlFor="edit-end-date"
                className="block text-[14px] font-semibold text-slate-700 mb-1.5"
              >
                Travel End Date <span className="text-rose-600">*</span>
              </label>
              <input
                id="edit-end-date"
                type="date"
                value={travelEndDate}
                min={travelStartDate || undefined}
                onChange={(e) => setTravelEndDate(e.target.value)}
                className={`${fieldCls} font-mono tabular-nums`}
              />
            </div>
          </div>

          <DestinationsInput
            idPrefix="edit-destination"
            values={destinations}
            onChange={setDestinations}
            suggestions={knownDestinations}
            getOptions={getDestinationOptions}
            placeholder="Type barangay, municipality, city, or province..."
            required
          />

          <ClassificationTabs
            labelId="edit-classification-label"
            value={classification}
            onChange={setClassification}
            hint="Alt+1 / Alt+2 / Alt+3"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="edit-status"
                className="block text-[14px] font-semibold text-slate-700 mb-1.5"
              >
                Status
              </label>
              <select
                id="edit-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as OrderStatus)}
                className={`w-full min-h-[44px] px-3.5 py-2 text-[15px] font-semibold border rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2B4C7E]/30 ${STATUS_STYLES[status]}`}
              >
                {ORDER_STATUSES.map((s) => (
                  <option key={s} value={s} className="bg-white text-slate-800 font-normal">
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="edit-remarks"
              className="block text-[14px] font-semibold text-slate-700 mb-1.5"
            >
              Remarks
            </label>
            <input
              id="edit-remarks"
              type="text"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              className={fieldCls}
            />
          </div>

          {confirmDiscard ? (
            <div
              role="alertdialog"
              aria-labelledby="edit-discard-question"
              className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
            >
              <p id="edit-discard-question" className="text-[14px] font-semibold text-slate-800">
                Discard your changes to {order.toNumber}?
              </p>
              <div className="flex items-center justify-end gap-3">
                <button
                  id="edit-keep-editing"
                  type="button"
                  onClick={() => setConfirmDiscard(false)}
                  className="min-h-[42px] px-4 py-2 text-[14px] font-semibold text-white bg-[#2B4C7E] rounded-xl hover:bg-[#223D66]"
                >
                  Keep Editing
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[42px] px-4 py-2 text-[14px] font-semibold text-rose-700 bg-white border border-rose-300 rounded-xl hover:bg-rose-50"
                >
                  Discard Changes
                </button>
              </div>
            </div>
          ) : (
            <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-end gap-3">
              {onDelete && (
                <button
                  type="button"
                  onClick={() => onDelete(order)}
                  disabled={saving}
                  className="mr-auto inline-flex items-center gap-1.5 min-h-[42px] px-3 py-2 text-[14px] font-semibold text-rose-700 hover:bg-rose-50 rounded-xl disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" />
                  Delete Order
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                className="min-h-[42px] px-4 py-2 text-[14px] font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 disabled:opacity-50"
              >
                {isDirty ? 'Discard Changes' : 'Close'}
              </button>
              <button
                type="submit"
                disabled={saving}
                aria-busy={saving}
                className="inline-flex items-center justify-center gap-2 min-h-[42px] px-5 py-2 text-[14px] font-semibold text-white bg-[#2B4C7E] rounded-xl hover:bg-[#223D66] disabled:opacity-80 disabled:cursor-wait"
              >
                {showSaving && <Spinner />}
                {showSaving ? 'Saving…' : 'Save Changes'}
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );
};
