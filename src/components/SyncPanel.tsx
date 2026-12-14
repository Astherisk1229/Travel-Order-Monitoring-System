import React, { useEffect, useRef } from 'react';
import { useDialogFocus } from './useDialogFocus';
import { AlertTriangle, CloudOff, RefreshCw, X } from 'lucide-react';
import { TravelOrder, TravelOrderInput } from '../types/travelOrder';
import { QueuedChange } from '../services/offlineQueue';
import { discardChange, keepMine, useNextFreeNumber } from '../services/offlineSync';
import { formatTravelRange } from '../utils/dates';

/* ------------------------------------------------------------------ */
/* Header pill                                                         */
/* ------------------------------------------------------------------ */

interface SyncStatusPillProps {
  online: boolean;
  pending: number;
  attention: number;
  syncing: boolean;
  onOpen: () => void;
}

export const SyncStatusPill: React.FC<SyncStatusPillProps> = ({
  online,
  pending,
  attention,
  syncing,
  onOpen,
}) => {
  if (attention > 0) {
    return (
      <button
        type="button"
        onClick={onOpen}
        className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 text-sm font-semibold rounded-xl border border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100"
      >
        <AlertTriangle className="w-4 h-4" />
        {attention} {attention === 1 ? 'change needs' : 'changes need'} review
      </button>
    );
  }
  if (!online) {
    return (
      <button
        type="button"
        onClick={onOpen}
        role="status"
        className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 text-sm font-semibold rounded-xl border border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100"
      >
        <CloudOff className="w-4 h-4" />
        Offline{pending > 0 ? ` · ${pending} waiting to sync` : ''}
      </button>
    );
  }
  if (pending > 0) {
    return (
      <span
        role="status"
        className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 text-sm font-semibold rounded-xl border border-sky-200 bg-sky-50 text-sky-900"
      >
        <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
        Syncing {pending} {pending === 1 ? 'change' : 'changes'}…
      </span>
    );
  }
  return null;
};

/* ------------------------------------------------------------------ */
/* Chip shown next to an order's TO #                                  */
/* ------------------------------------------------------------------ */

export const SyncChip: React.FC<{ state?: TravelOrder['syncState'] }> = ({ state }) => {
  if (!state) return null;
  return state === 'pending' ? (
    <span
      title="Saved on this device. Sent to the database when you are back online."
      className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap"
    >
      Not synced
    </span>
  ) : (
    <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap">
      Needs review
    </span>
  );
};

/* ------------------------------------------------------------------ */
/* Panel                                                               */
/* ------------------------------------------------------------------ */

interface SyncPanelProps {
  isOpen: boolean;
  changes: QueuedChange[];
  online: boolean;
  onClose: () => void;
  onEdit: (orderId: string) => void;
}

const FIELDS: { key: keyof TravelOrderInput; label: string }[] = [
  { key: 'toNumber', label: 'TO #' },
  { key: 'name', label: 'Name' },
  { key: 'entryDate', label: 'Entry date' },
  { key: 'travelStartDate', label: 'Travel start' },
  { key: 'travelEndDate', label: 'Travel end' },
  { key: 'destination', label: 'Destination' },
  { key: 'classification', label: 'Classification' },
  { key: 'status', label: 'Status' },
  { key: 'remarks', label: 'Remarks' },
];

function describe(change: QueuedChange): string {
  const o = change.kind === 'delete' ? change.base : change.input;
  return `${o.toNumber} · ${o.name} · ${formatTravelRange(o.travelStartDate, o.travelEndDate)}`;
}

export const SyncPanel: React.FC<SyncPanelProps> = ({ isOpen, changes, online, onClose, onEdit }) => {
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogFocus(panelRef, isOpen);
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const attention = changes.filter((c) => c.state !== 'pending');
  const pending = changes.filter((c) => c.state === 'pending');

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sync-panel-title"
    >
      <div ref={panelRef} className="bg-white border border-slate-200 rounded-2xl w-full max-w-3xl max-h-[90vh] shadow-xl flex flex-col">
        <div className="px-6 pt-5 pb-4 flex items-start justify-between gap-4 border-b border-slate-100">
          <div>
            <h2 id="sync-panel-title" className="text-lg font-bold text-slate-800">
              Offline changes
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              {online
                ? 'You are online. Waiting changes are being sent to the database.'
                : 'You are offline. Changes are saved on this device and sent when you are back online.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close offline changes"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-5 overflow-y-auto space-y-5">
          {attention.length === 0 && pending.length === 0 && (
            <p className="text-sm text-slate-500">Everything is synced.</p>
          )}

          {attention.map((c) => (
            <ProblemCard key={c.orderId} change={c} onEdit={onEdit} />
          ))}

          {pending.length > 0 && (
            <div>
              <h3 className="text-sm font-bold text-slate-700 mb-2">
                Waiting to sync ({pending.length})
              </h3>
              <ul className="divide-y divide-slate-100 border border-slate-200 rounded-xl text-sm">
                {pending.map((c) => (
                  <li key={c.orderId} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <span className="text-slate-700 truncate">{describe(c)}</span>
                    <span className="text-xs font-semibold text-slate-500 shrink-0">
                      {c.kind === 'create' ? 'New order' : c.kind === 'update' ? 'Edited' : 'Deleted'}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const btn = 'min-h-[38px] px-3.5 py-1.5 text-sm font-semibold rounded-lg';
const primaryBtn = `${btn} text-white bg-[#2B4C7E] hover:bg-[#223D66]`;
const secondaryBtn = `${btn} text-slate-700 bg-white border border-slate-200 hover:bg-slate-50`;

const ProblemCard: React.FC<{ change: QueuedChange; onEdit: (orderId: string) => void }> = ({
  change,
  onEdit,
}) => {
  if (change.state === 'conflict' && change.kind !== 'create') {
    const theirs = change.serverOrder ?? null;
    const mine: TravelOrderInput | null = change.kind === 'update' ? change.input : null;
    const title =
      change.kind === 'delete'
        ? 'You deleted this order offline, but someone else changed it'
        : theirs
          ? 'Someone else changed this order while your edit was waiting'
          : 'Someone else deleted this order while your edit was waiting';
    return (
      <section className="border border-rose-200 rounded-xl overflow-hidden">
        <header className="px-4 py-3 bg-rose-50/70 border-b border-rose-100">
          <h3 className="text-[15px] font-bold text-rose-900">{title}</h3>
          <p className="text-xs text-rose-800/80 mt-0.5">{describe(change)}</p>
        </header>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs font-semibold text-slate-500 bg-[#F8F9FB]">
                <th className="py-2 px-4">Field</th>
                <th className="py-2 px-4">Your version (offline)</th>
                <th className="py-2 px-4">Their version (database)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {FIELDS.map(({ key, label }) => {
                const a = mine ? String(mine[key] ?? '') : '';
                const b = theirs ? String(theirs[key] ?? '') : '';
                const differs = mine && theirs ? a !== b : false;
                return (
                  <tr key={key} className={differs ? 'bg-amber-50/70' : ''}>
                    <td className="py-1.5 px-4 text-slate-500 whitespace-nowrap">{label}</td>
                    <td className={`py-1.5 px-4 ${differs ? 'font-semibold text-slate-900' : 'text-slate-700'}`}>
                      {mine ? a || '—' : <em className="text-slate-400">deleted</em>}
                    </td>
                    <td className={`py-1.5 px-4 ${differs ? 'font-semibold text-slate-900' : 'text-slate-700'}`}>
                      {theirs ? b || '—' : <em className="text-slate-400">deleted</em>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {theirs && (
          <p className="px-4 pt-2 text-xs text-slate-500">
            Their version was saved {new Date(theirs.updatedAt).toLocaleString()}. Rows that differ are highlighted.
          </p>
        )}
        <div className="px-4 py-3 flex flex-wrap gap-2 justify-end">
          <button type="button" className={secondaryBtn} onClick={() => discardChange(change)}>
            {theirs ? 'Keep their version' : 'Leave it deleted'}
          </button>
          <button type="button" className={primaryBtn} onClick={() => keepMine(change)}>
            {change.kind === 'delete'
              ? 'Delete it anyway'
              : theirs
                ? 'Keep my version'
                : 'Restore it with my changes'}
          </button>
        </div>
      </section>
    );
  }

  // Error (e.g. TO # already used, or the database refused the change).
  const isTakenNumber = /already used/.test(change.problem ?? '');
  return (
    <section className="border border-rose-200 rounded-xl">
      <div className="px-4 py-3">
        <h3 className="text-[15px] font-bold text-rose-900">
          {change.kind === 'create' ? 'New order could not be saved' : change.kind === 'update' ? 'Edit could not be saved' : 'Delete could not be saved'}
        </h3>
        <p className="text-xs text-slate-500 mt-0.5">{describe(change)}</p>
        <p className="text-sm text-slate-700 mt-2">{change.problem}</p>
      </div>
      <div className="px-4 pb-3 flex flex-wrap gap-2 justify-end">
        <button type="button" className={secondaryBtn} onClick={() => discardChange(change)}>
          Discard my change
        </button>
        {change.kind !== 'delete' && (
          <button type="button" className={secondaryBtn} onClick={() => onEdit(change.orderId)}>
            Edit
          </button>
        )}
        {change.kind === 'create' && isTakenNumber ? (
          <button type="button" className={primaryBtn} onClick={() => useNextFreeNumber(change)}>
            Use next free TO #
          </button>
        ) : (
          <button type="button" className={primaryBtn} onClick={() => keepMine(change)}>
            Try again
          </button>
        )}
      </div>
    </section>
  );
};
