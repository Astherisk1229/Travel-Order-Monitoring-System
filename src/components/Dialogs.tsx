import React, { useEffect, useRef, useState } from 'react';
import { useDialogFocus } from './useDialogFocus';
import { Spinner, useDelayedFlag } from './Loading';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

export interface ConfirmDialogState {
  title: string;
  message: string;
  detail?: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warning' | 'primary';
  /** Runs while the dialog stays open with a busy button; the dialog closes when it finishes. */
  onConfirm: () => void | Promise<void>;
}

interface ConfirmDialogProps {
  dialog: ConfirmDialogState | null;
  onClose: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({ dialog, onClose }) => {
  const [busy, setBusy] = useState(false);
  const showBusy = useDelayedFlag(busy);
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogFocus(panelRef, Boolean(dialog));

  // A new dialog starts idle.
  useEffect(() => {
    setBusy(false);
  }, [dialog]);

  useEffect(() => {
    if (!dialog) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialog, onClose, busy]);

  const handleConfirm = async () => {
    if (!dialog || busy) return;
    setBusy(true);
    try {
      await dialog.onConfirm();
    } finally {
      setBusy(false);
      onClose();
    }
  };

  if (!dialog) return null;

  const tone = dialog.tone ?? 'primary';
  const confirmBtnClass =
    tone === 'danger'
      ? 'bg-rose-600 hover:bg-rose-700 text-white'
      : tone === 'warning'
      ? 'bg-amber-600 hover:bg-amber-700 text-white'
      : 'bg-[#2B4C7E] hover:bg-[#223D66] text-white';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div ref={panelRef} className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-xl overflow-hidden">
        <div className="px-6 pt-5 pb-4 flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            {tone === 'danger' || tone === 'warning' ? (
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  tone === 'danger' ? 'bg-rose-50 text-rose-600' : 'bg-amber-50 text-amber-600'
                }`}
              >
                <AlertTriangle className="w-5 h-5" />
              </div>
            ) : (
              <div className="w-10 h-10 rounded-xl bg-slate-100 text-[#2B4C7E] flex items-center justify-center shrink-0">
                <Info className="w-5 h-5" />
              </div>
            )}
            <h2 id="confirm-dialog-title" className="text-lg font-bold text-slate-800">
              {dialog.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close confirmation dialog"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 pb-6 space-y-3 text-[15px] text-slate-600 leading-relaxed">
          <p>{dialog.message}</p>
          {dialog.detail && (
            <div className="p-3.5 rounded-xl bg-[#F6F7F9] border border-slate-200 text-sm text-slate-700 whitespace-pre-line">
              {dialog.detail}
            </div>
          )}
        </div>

        <div className="px-6 py-4 bg-[#F8F9FB] border-t border-slate-200 flex items-center justify-end gap-3">
          <button
            type="button"
            autoFocus
            onClick={onClose}
            disabled={busy}
            className="min-h-[42px] px-4 py-2 text-[14px] font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors disabled:opacity-50"
          >
            {dialog.cancelLabel ?? 'Cancel'}
          </button>
          <button
            type="button"
            onClick={() => void handleConfirm()}
            disabled={busy}
            aria-busy={busy}
            className={`inline-flex items-center justify-center gap-2 min-h-[42px] px-5 py-2 text-[14px] font-semibold rounded-xl transition-colors disabled:opacity-80 disabled:cursor-wait ${confirmBtnClass}`}
          >
            {showBusy && <Spinner />}
            {dialog.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export interface NotificationDialogState {
  title: string;
  message: string;
  tone?: 'success' | 'info' | 'warning';
  mode?: 'modal' | 'banner';
  actionLabel?: string;
  onAction?: () => void;
}

interface NotificationDialogProps {
  notification: NotificationDialogState | null;
  onClose: () => void;
  /** Banner only: true while the pointer or focus is on it (pauses auto-close). */
  onHoldChange?: (held: boolean) => void;
}

export const NotificationDialog: React.FC<NotificationDialogProps> = ({
  notification,
  onClose,
  onHoldChange,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogFocus(panelRef, Boolean(notification && notification.mode === 'modal'));
  useEffect(() => {
    if (!notification || notification.mode !== 'modal') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        onClose();
      } else if (e.key === 'Enter') {
        // Let a focused button (e.g. the action button) handle Enter itself.
        if (e.target instanceof HTMLElement && e.target.tagName === 'BUTTON') return;
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [notification, onClose]);

  if (!notification) return null;

  const tone = notification.tone ?? 'success';

  if (notification.mode === 'modal') {
    return (
      <div
        className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[1px] flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="notification-dialog-title"
      >
        <div ref={panelRef} className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-xl overflow-hidden">
          <div className="p-6 space-y-4">
            <div className="flex items-start gap-3.5">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  tone === 'success'
                    ? 'bg-emerald-50 text-emerald-700'
                    : tone === 'warning'
                    ? 'bg-amber-50 text-amber-700'
                    : 'bg-slate-100 text-[#2B4C7E]'
                }`}
              >
                {tone === 'success' ? (
                  <CheckCircle2 className="w-5 h-5" />
                ) : tone === 'warning' ? (
                  <AlertTriangle className="w-5 h-5" />
                ) : (
                  <Info className="w-5 h-5" />
                )}
              </div>
              <div className="flex-1">
                <h2 id="notification-dialog-title" className="text-lg font-bold text-slate-800">
                  {notification.title}
                </h2>
                <p className="mt-1.5 text-[15px] text-slate-600 leading-relaxed break-words">
                  {notification.message}
                </p>
              </div>
            </div>
          </div>

          <div className="px-6 py-4 bg-[#F8F9FB] border-t border-slate-200 flex items-center justify-end gap-3">
            {notification.actionLabel && notification.onAction && (
              <button
                type="button"
                onClick={() => {
                  notification.onAction?.();
                  onClose();
                }}
                className="min-h-[40px] px-4 py-2 text-[14px] font-semibold text-[#2B4C7E] bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors"
              >
                {notification.actionLabel}
              </button>
            )}
            <button
              type="button"
              autoFocus
              onClick={onClose}
              className="min-h-[40px] px-5 py-2 text-[14px] font-semibold text-white bg-[#2B4C7E] rounded-xl hover:bg-[#223D66] transition-colors"
            >
              OK
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      onMouseEnter={() => onHoldChange?.(true)}
      onMouseLeave={() => onHoldChange?.(false)}
      onFocus={() => onHoldChange?.(true)}
      onBlur={() => onHoldChange?.(false)}
      className="fixed top-4 left-1/2 -translate-x-1/2 z-40 max-w-md w-[calc(100%-2.5rem)] bg-white border border-slate-200 rounded-2xl shadow-lg p-4 flex items-start gap-3"
    >
      <div
        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
          tone === 'success'
            ? 'bg-emerald-50 text-emerald-700'
            : tone === 'warning'
            ? 'bg-amber-50 text-amber-700'
            : 'bg-slate-100 text-[#2B4C7E]'
        }`}
      >
        {tone === 'success' ? (
          <CheckCircle2 className="w-5 h-5" />
        ) : tone === 'warning' ? (
          <AlertTriangle className="w-5 h-5" />
        ) : (
          <Info className="w-5 h-5" />
        )}
      </div>

      <div className="flex-1 min-w-0">
        <p className="text-[14px] font-bold text-slate-800">{notification.title}</p>
        <p className="text-[13px] text-slate-600 mt-0.5 leading-snug break-words">{notification.message}</p>
        {notification.actionLabel && notification.onAction && (
          <button
            type="button"
            onClick={() => {
              notification.onAction?.();
              onClose();
            }}
            className="mt-2 text-[13px] font-semibold text-[#2B4C7E] hover:underline"
          >
            {notification.actionLabel}
            {notification.actionLabel === 'Undo' && (
              <span className="ml-1.5 font-normal text-slate-500">(Alt+Z)</span>
            )}
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={onClose}
        aria-label="Close notification"
        className="p-1 text-slate-400 hover:text-slate-700 rounded-lg shrink-0"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};
