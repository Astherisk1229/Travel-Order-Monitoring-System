import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  CalendarRange,
  ClipboardList,
  ClockAlert,
  Database,
  FilePlus2,
  Menu,
  Upload,
  X,
} from 'lucide-react';
import {
  NavView,
  OrderStatus,
  TravelOrder,
  TravelOrderInput,
} from './types/travelOrder';
import {
  SHARED_ACTOR,
  clearLegacyLocalOrders,
  createDocId,
  createTravelOrderDoc,
  deleteTravelOrderDoc,
  DELETED_KEEP_DAYS,
  purgeTravelOrderDoc,
  restoreTravelOrderDoc,
  getTravelOrderInputProblem,
  importTravelOrdersBulk,
  isOfflineError,
  replaceLegacyLocalOrders,
  readLegacyLocalOrders,
  subscribeTravelOrders,
  syncToNumberReservations,
  updateTravelOrderFullDoc,
  updateTravelOrderStatusBulk,
  updateTravelOrderStatusDoc,
} from './services/firestoreRepository';
import type { ImportProgress } from './services/firestoreRepository';
import {
  applyQueue,
  findQueued,
  getQueuedChanges,
  inputOf,
  queueCreate,
  queueDelete,
  queueUpdate,
  subscribeQueue,
  QueuedChange,
} from './services/offlineQueue';
import { syncQueuedChanges } from './services/offlineSync';
import { SyncPanel, SyncStatusPill } from './components/SyncPanel';
import { formatTravelRange, getTodayISO, isTravelEnded } from './utils/dates';
import { NewOrderForm } from './components/NewOrderForm';
import { OrdersTableView } from './components/OrdersTableView';
import { OpenOrdersView } from './components/OpenOrdersView';
import { TimelineView } from './components/TimelineView';
import { SummaryView } from './components/SummaryView';
import { EditOrderModal } from './components/EditOrderModal';
import { RecentlyDeletedDialog } from './components/RecentlyDeletedDialog';
import { CsvImportModal } from './components/CsvImportModal';
import { PageSkeleton } from './components/Loading';
import { useDialogFocus } from './components/useDialogFocus';
import {
  ConfirmDialog,
  ConfirmDialogState,
  NotificationDialog,
  NotificationDialogState,
} from './components/Dialogs';

const VIEW_META: Record<NavView, { title: string; subtitle: string }> = {
  new: {
    title: 'New Travel Order',
    subtitle: 'Enter a new travel order with automatic YY-NNNN numbering',
  },
  list: {
    title: 'All Travel Orders',
    subtitle: 'Search, filter, update status, edit, or export your list',
  },
  open: {
    title: 'Open Follow-Up',
    subtitle: 'Unclosed travel orders sorted oldest first',
  },
  timeline: {
    title: 'Travel Calendar',
    subtitle: 'See who is travelling on each day of the month',
  },
  summary: {
    title: 'Monthly Summary',
    subtitle: 'Counts grouped by classification and status',
  },
};

export default function App() {
  // No sign-in: everyone who opens the app works on the same shared records.
  const user = SHARED_ACTOR;

  const [serverOrders, setOrders] = useState<TravelOrder[]>([]);
  // Orders in "Recently deleted" (kept 30 days, then removed for good).
  const [deletedOrders, setDeletedOrders] = useState<TravelOrder[]>([]);
  const [deletedOpen, setDeletedOpen] = useState(false);
  // Changes saved on this device that are not in the database yet.
  const [queued, setQueued] = useState<QueuedChange[]>(() => getQueuedChanges());
  useEffect(() => subscribeQueue(setQueued), []);
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  const [syncPanelOpen, setSyncPanelOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  // What every view shows: database orders with this device's waiting changes applied.
  const orders = useMemo(() => applyQueue(serverOrders, queued), [serverOrders, queued]);
  const ordersRef = useRef(orders);
  ordersRef.current = orders;
  const [loading, setLoading] = useState(true);
  const [dbError, setDbError] = useState<string | null>(null);
  // True while the order list comes from the database itself (not only from
  // this device's saved copy). False on a PC that cannot reach the database.
  const [dbLive, setDbLive] = useState(false);
  const dbLiveRef = useRef(false);
  dbLiveRef.current = dbLive;
  const [serverSeen, setServerSeen] = useState(false);
  // Shown when nothing could be loaded after a while.
  const [unreachable, setUnreachable] = useState(false);
  const [workWithoutDb, setWorkWithoutDb] = useState(false);
  const [legacyLocalCount, setLegacyLocalCount] = useState<number>(0);

  const [activeView, setActiveView] = useState<NavView>('new');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const sidebarRef = useRef<HTMLElement>(null);
  // Phone menu: focus moves into it, stays inside, and Escape closes it.
  useDialogFocus(sidebarRef, mobileMenuOpen);
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileMenuOpen]);
  const [isNewFormDirty, setIsNewFormDirty] = useState(false);

  const [editingOrder, setEditingOrder] = useState<TravelOrder | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [notification, setNotification] = useState<NotificationDialogState | null>(null);

  const notify = useCallback((next: NotificationDialogState) => {
    setNotification(next);
  }, []);

  // Banners close by themselves: after 5 s, or 20 s when they offer Undo.
  // The timer waits while the pointer or keyboard focus is on the banner.
  const [bannerHeld, setBannerHeld] = useState(false);
  useEffect(() => {
    if (!notification || notification.mode === 'modal' || bannerHeld) return;
    const delay = notification.actionLabel === 'Undo' ? 20000 : 5000;
    const timer = window.setTimeout(() => setNotification(null), delay);
    return () => window.clearTimeout(timer);
  }, [notification, bannerHeld]);

  // Alt+Z runs a banner's Undo from anywhere, so keyboard users
  // don't have to find the banner.
  useEffect(() => {
    if (!notification || notification.mode === 'modal' || notification.actionLabel !== 'Undo' || !notification.onAction) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        notification.onAction?.();
        setNotification(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [notification]);

  // Warn before reloading or closing the tab with a half-filled new order.
  useEffect(() => {
    if (!isNewFormDirty || activeView !== 'new') return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isNewFormDirty, activeView]);

  // Live Firestore subscription
  useEffect(() => {
    setLoading(true);
    setDbError(null);
    setLegacyLocalCount(readLegacyLocalOrders().length);

    let synced = false;
    const unsubscribe = subscribeTravelOrders(
      user,
      (items, fromServer) => {
        setOrders(items.filter((o) => !o.deletedAt));
        setDeletedOrders(items.filter((o) => o.deletedAt));
        setDbLive(fromServer);
        if (fromServer) {
          setServerSeen(true);
          setUnreachable(false);
        }
        // An empty list that did not come from the database is not "no
        // orders": keep the loading screen until the database answers.
        if (!fromServer && items.length === 0) return;
        setLoading(false);
        if (!synced) {
          synced = true;
          void syncToNumberReservations(user, items);
        }
      },
      (err) => {
        setLoading(false);
        setDbError(err.message);
      }
    );

    return unsubscribe;
  }, [user]);

  // Nothing loaded after 10 s: say so instead of showing an empty app.
  useEffect(() => {
    if (!loading || serverSeen) return;
    const timer = window.setTimeout(() => setUnreachable(true), 10000);
    return () => window.clearTimeout(timer);
  }, [loading, serverSeen]);

  // Send waiting changes whenever the connection is back (and keep retrying).
  const pendingCount = queued.filter((c) => c.state === 'pending').length;
  const attentionCount = queued.length - pendingCount;
  useEffect(() => {
    if (!online || pendingCount === 0) return;
    let cancelled = false;
    const doSync = async () => {
      setSyncing(true);
      try {
        const report = await syncQueuedChanges(user);
        if (cancelled) return;
        if (report.renumbered.length > 0) {
          notify({
            mode: 'modal',
            tone: 'warning',
            title: 'TO Numbers Changed While Syncing',
            message: `Orders saved offline were given the next free TO # because the suggested one was already used: ${report.renumbered
              .map((r) => `${r.name}: ${r.from} → ${r.to}`)
              .join('; ')}.`,
          });
        } else if (report.needsAttention > 0) {
          notify({
            mode: 'banner',
            tone: 'warning',
            title: `${report.needsAttention} offline ${report.needsAttention === 1 ? 'change needs' : 'changes need'} your review`,
            message: 'Someone else changed the same order, or the TO # is already used.',
            actionLabel: 'Review',
            onAction: () => setSyncPanelOpen(true),
          });
        } else if (report.synced > 0) {
          notify({
            mode: 'banner',
            tone: 'success',
            title: 'Back online',
            message: `${report.synced} ${report.synced === 1 ? 'change' : 'changes'} saved offline ${report.synced === 1 ? 'is' : 'are'} now in the database.`,
          });
        }
      } finally {
        if (!cancelled) setSyncing(false);
      }
    };
    void doSync();
    const timer = window.setInterval(doSync, 20000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [online, pendingCount, user, notify]);

  /**
   * Saves a change to an existing order, or keeps it on this device when
   * offline (or when the order already has a change waiting, so changes
   * reach the database in the order they were made).
   */
  const writeOrQueue = async (
    current: TravelOrder,
    next: TravelOrderInput | null,
    send: () => Promise<void>
  ): Promise<'saved' | 'queued'> => {
    const queueIt = () => (next ? queueUpdate(current, next) : queueDelete(current));
    if (!navigator.onLine || !dbLiveRef.current || findQueued(current.id)) {
      queueIt();
      return 'queued';
    }
    try {
      await send();
      return 'saved';
    } catch (err) {
      if (!isOfflineError(err)) throw err;
      queueIt();
      return 'queued';
    }
  };

  const OFFLINE_NOTE = 'Saved on this device. It will be sent to the database when you are back online.';

  const todayIso = getTodayISO();

  const openStats = useMemo(() => {
    const open = orders.filter(
      (o) => o.status !== OrderStatus.ReportSubmitted && o.status !== OrderStatus.Cancelled
    );
    const ended = open.filter((o) => isTravelEnded(o.travelEndDate, todayIso));
    return { openCount: open.length, endedCount: ended.length };
  }, [orders, todayIso]);

  const navigateToRef = useRef<(target: NavView) => void>(() => undefined);
  const navigateTo = (target: NavView) => {
    setMobileMenuOpen(false);
    if (activeView === 'new' && target !== 'new' && isNewFormDirty) {
      setConfirmDialog({
        title: 'Discard Unsaved Travel Order?',
        message: 'You have unsaved entries in the New Travel Order form. Switching views will clear them.',
        confirmLabel: 'Discard & Switch',
        cancelLabel: 'Stay on Form',
        tone: 'warning',
        onConfirm: () => {
          setIsNewFormDirty(false);
          setActiveView(target);
        },
      });
      return;
    }
    setActiveView(target);
  };
  navigateToRef.current = navigateTo;

  const showActionError = (err: unknown, fallback: string) => {
    const msg = err instanceof Error ? err.message : fallback;
    notify({
      mode: 'modal',
      tone: 'warning',
      title: 'Unable to Complete Action',
      message: msg.includes('Quota exceeded')
        ? 'Daily Firestore free-tier quota exceeded. Quota resets at midnight Pacific.'
        : msg,
    });
  };

  const handleCreateOrder = async (
    input: TravelOrderInput,
    addAnother: boolean,
    autoNumber: boolean
  ) => {
    try {
      let created: TravelOrder | null = null;
      // Database not reachable (even if the PC says it is online): save on
      // this device at once instead of waiting for a timeout.
      if (navigator.onLine && dbLiveRef.current) {
        try {
          created = await createTravelOrderDoc(user, input, { autoNumber });
        } catch (err) {
          if (!isOfflineError(err)) throw err;
        }
      }
      if (!created) {
        // Offline: keep it on this device. The TO # is checked (and, when it
        // was auto-suggested, re-issued) once the connection is back.
        const id = createDocId();
        queueCreate(id, input, autoNumber);
        setIsNewFormDirty(false);
        const msg =
          autoNumber && !serverSeen && ordersRef.current.length === 0
            ? `${input.name} saved on this device. Its TO # is given when the database can be reached.`
            : `${input.name} saved on this device. TO # ${input.toNumber} is provisional: it is confirmed when you are back online${
                autoNumber ? ', and changes to the next free number if someone else used it' : ''
              }.`;
        if (addAnother) {
          notify({ mode: 'banner', tone: 'info', title: 'Saved offline', message: `${msg} Ready for next order.` });
        } else {
          setActiveView('list');
          notify({ mode: 'modal', tone: 'info', title: 'Saved Offline', message: msg, actionLabel: 'Add Another TO', onAction: () => setActiveView('new') });
        }
        return;
      }
      const numberChanged = autoNumber && created.toNumber !== input.toNumber;
      setIsNewFormDirty(false);

      if (addAnother) {
        notify({
          mode: 'banner',
          tone: 'success',
          title: `Saved TO # ${created.toNumber}`,
          message: `${created.name} (${created.destination}) saved to database.${
            numberChanged
              ? ` ${input.toNumber} was already used by another order, so this one got ${created.toNumber}.`
              : ''
          } Ready for next order.`,
          actionLabel: 'View in All Orders',
          onAction: () => navigateToRef.current('list'),
        });
      } else {
        setActiveView('list');
        notify({
          mode: 'modal',
          tone: 'success',
          title: 'Travel Order Saved',
          message: `TO # ${created.toNumber} for ${created.name} (${formatTravelRange(
            created.travelStartDate,
            created.travelEndDate
          )}) has been saved to the database.${
            numberChanged
              ? ` (${input.toNumber} was already used by another order, so the next free number was used.)`
              : ''
          }`,
          actionLabel: 'Add Another TO',
          onAction: () => setActiveView('new'),
        });
      }
    } catch (err) {
      showActionError(err, 'Failed to save travel order.');
      throw err;
    }
  };

  // Orders whose status change is being saved, to show a spinner on that row.
  const [savingStatusIds, setSavingStatusIds] = useState<ReadonlySet<string>>(() => new Set());
  const trackStatusSave = async <T,>(id: string, work: () => Promise<T>): Promise<T> => {
    setSavingStatusIds((prev) => new Set(prev).add(id));
    try {
      return await work();
    } finally {
      setSavingStatusIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const applyStatusUpdate = async (
    id: string,
    nextStatus: OrderStatus,
    previousStatus: OrderStatus,
    toNumber: string
  ) => {
    const setStatus = (status: OrderStatus) =>
      trackStatusSave(id, () => {
        const current = ordersRef.current.find((o) => o.id === id);
        if (!current) throw new Error('This travel order was deleted by someone else.');
        return writeOrQueue(current, { ...inputOf(current), status }, () =>
          updateTravelOrderStatusDoc(id, status)
        );
      });
    try {
      const result = await setStatus(nextStatus);
      notify({
        mode: 'banner',
        tone: result === 'queued' ? 'info' : 'success',
        title: `TO # ${toNumber} updated`,
        message: `Status changed from ${previousStatus} to ${nextStatus}.${result === 'queued' ? ` ${OFFLINE_NOTE}` : ''}`,
        actionLabel: 'Undo',
        onAction: () => {
          void setStatus(previousStatus).catch((err) =>
            showActionError(err, 'Failed to undo status change.')
          );
        },
      });
    } catch (err) {
      showActionError(err, 'Failed to update status.');
    }
  };

  const handleStatusChange = async (id: string, nextStatus: OrderStatus) => {
    const target = orders.find((o) => o.id === id);
    if (!target || target.status === nextStatus) return;

    if (nextStatus === OrderStatus.Cancelled) {
      setConfirmDialog({
        title: 'Mark Travel Order as Cancelled?',
        message: 'Are you sure you want to mark this travel order as Cancelled?',
        detail: `${target.toNumber} · ${target.name} · ${target.destination}`,
        confirmLabel: 'Yes, Mark Cancelled',
        cancelLabel: 'Keep Current Status',
        tone: 'warning',
        onConfirm: async () => {
          await applyStatusUpdate(id, nextStatus, target.status, target.toNumber);
        },
      });
      return;
    }

    await applyStatusUpdate(id, nextStatus, target.status, target.toNumber);
  };

  /** Close many orders at once from Open Follow-Up (asks to confirm first). */
  const handleBulkStatusChange = (ids: string[], nextStatus: OrderStatus): void => {
    {
      const targets = orders.filter((o) => ids.includes(o.id) && o.status !== nextStatus);
      if (targets.length === 0) return;
      if (!navigator.onLine) {
        showActionError(
          new Error('Changing many orders at once needs an internet connection. Try again when you are back online.'),
          'Changing many orders at once needs an internet connection.'
        );
        return;
      }
      const count = targets.length;
      const label = `${count} travel ${count === 1 ? 'order' : 'orders'}`;
      setConfirmDialog({
        title: `Mark ${label} as ${nextStatus}?`,
        message: `This removes them from Open Follow-Up. You can undo it from the banner that appears next.`,
        detail: targets
          .slice(0, 3)
          .map((o) => `${o.toNumber} · ${o.name}`)
          .join('\n') + (count > 3 ? `\n…and ${count - 3} more` : ''),
        confirmLabel: `Yes, Mark ${count} as ${nextStatus}`,
        cancelLabel: 'Go Back',
        tone: 'warning',
        onConfirm: async () => {
          // Remember each order's old status so Undo can put it back.
          const previous = new Map<OrderStatus, string[]>();
          for (const o of targets) {
            previous.set(o.status, [...(previous.get(o.status) ?? []), o.id]);
          }
          try {
            await updateTravelOrderStatusBulk(targets.map((o) => o.id), nextStatus);
            notify({
              mode: 'banner',
              tone: 'success',
              title: `${label} updated`,
              message: `Marked as ${nextStatus}.`,
              actionLabel: 'Undo',
              onAction: () => {
                void (async () => {
                  for (const [status, groupIds] of previous) {
                    await updateTravelOrderStatusBulk(groupIds, status);
                  }
                })().catch((err) => showActionError(err, 'Failed to undo the status change.'));
              },
            });
          } catch (err) {
            showActionError(err, 'Failed to update the selected orders.');
          }
        },
      });
    }
  };

  const handleEditSave = async (id: string, patch: Partial<TravelOrderInput>) => {
    const existing = orders.find((o) => o.id === id);
    if (!existing) {
      const err = new Error(
        'This travel order was deleted by someone else, so your changes could not be saved.'
      );
      showActionError(err, err.message);
      throw err;
    }
    const merged: TravelOrderInput = {
      toNumber: patch.toNumber ?? existing.toNumber,
      entryDate: patch.entryDate ?? existing.entryDate,
      name: patch.name ?? existing.name,
      travelStartDate: patch.travelStartDate ?? existing.travelStartDate,
      travelEndDate: patch.travelEndDate ?? existing.travelEndDate,
      destination: patch.destination ?? existing.destination,
      classification: patch.classification ?? existing.classification,
      status: patch.status ?? existing.status,
      remarks: patch.remarks ?? existing.remarks,
    };
    try {
      const result = await writeOrQueue(existing, merged, () =>
        updateTravelOrderFullDoc(user, id, merged)
      );
      notify({
        mode: 'banner',
        tone: result === 'queued' ? 'info' : 'success',
        title: result === 'queued' ? 'Changes Saved Offline' : 'Changes Saved',
        message: `Updated travel order ${merged.toNumber} for ${merged.name}.${result === 'queued' ? ` ${OFFLINE_NOTE}` : ''}`,
      });
    } catch (err) {
      showActionError(err, 'Failed to update travel order.');
      throw err;
    }
  };

  // Delete = move to "Recently deleted" (restorable for 30 days), with Undo.
  const handleDelete = async (order: TravelOrder) => {
    setEditingOrder(null);
    try {
      const result = await writeOrQueue(order, null, () => deleteTravelOrderDoc(user, order.id));
      const queuedOnly = result === 'queued';
      notify({
        mode: 'banner',
        tone: 'info',
        title: `TO # ${order.toNumber} deleted`,
        message: queuedOnly
          ? `${order.name}. ${OFFLINE_NOTE}`
          : `${order.name}. You can restore it from Recently Deleted for ${DELETED_KEEP_DAYS} days.`,
        ...(queuedOnly
          ? {}
          : {
              actionLabel: 'Undo',
              onAction: () => {
                void restoreTravelOrderDoc(order.id).catch((err) =>
                  showActionError(err, 'Failed to restore the travel order.')
                );
              },
            }),
      });
    } catch (err) {
      showActionError(err, 'Failed to delete travel order.');
    }
  };

  const handleRestore = async (order: TravelOrder) => {
    try {
      await restoreTravelOrderDoc(order.id);
      notify({
        mode: 'banner',
        tone: 'success',
        title: `TO # ${order.toNumber} restored`,
        message: `${order.name} is back in All Orders.`,
      });
    } catch (err) {
      showActionError(err, 'Failed to restore the travel order.');
    }
  };

  const handleRequestPurge = (order: TravelOrder) => {
    setConfirmDialog({
      title: 'Delete Forever?',
      message: `This removes TO # ${order.toNumber} for good and frees its number. It cannot be restored afterwards.`,
      detail: `${order.toNumber} · ${order.name} · ${order.destination}`,
      confirmLabel: 'Delete Forever',
      cancelLabel: 'Keep in Recently Deleted',
      tone: 'danger',
      onConfirm: async () => {
        try {
          await purgeTravelOrderDoc(order.id);
        } catch (err) {
          showActionError(err, 'Failed to delete the travel order.');
        }
      },
    });
  };

  // Orders deleted more than 30 days ago are removed for good (once per visit).
  const purgedRef = useRef(false);
  useEffect(() => {
    if (purgedRef.current || !online || deletedOrders.length === 0) return;
    purgedRef.current = true;
    const cutoff = Date.now() - DELETED_KEEP_DAYS * 86_400_000;
    const expired = deletedOrders.filter(
      (o) => o.deletedAt && new Date(o.deletedAt).getTime() < cutoff
    );
    void (async () => {
      for (const o of expired) {
        try {
          await purgeTravelOrderDoc(o.id);
        } catch (err) {
          console.error('Could not remove an expired deleted order', err);
        }
      }
    })();
  }, [online, deletedOrders]);

  const handleImportBulk = async (
    inputs: TravelOrderInput[],
    skippedCount: number,
    onProgress: (progress: ImportProgress) => void
  ) => {
    if (!navigator.onLine) {
      const err = new Error('CSV import needs an internet connection, because every TO # is checked against the database. Try again when you are back online.');
      showActionError(err, err.message);
      throw err;
    }
    try {
      const result = await importTravelOrdersBulk(user, inputs, onProgress);
      const importedCount = result.imported;
      const takenNote =
        result.skippedTaken.length > 0
          ? ` ${result.skippedTaken.length} more ${
              result.skippedTaken.length === 1 ? 'row was' : 'rows were'
            } skipped because the TO # is already used by another order: ${result.skippedTaken
              .slice(0, 10)
              .join(', ')}${result.skippedTaken.length > 10 ? ', …' : ''}.`
          : '';
      setActiveView('list');
      notify({
        mode: 'modal',
        tone: skippedCount > 0 || result.skippedTaken.length > 0 ? 'warning' : 'success',
        title: 'CSV Import Complete',
        message:
          (skippedCount > 0
            ? `Successfully imported ${importedCount} travel ${
                importedCount === 1 ? 'order' : 'orders'
              } into the database. ${skippedCount} flagged ${
                skippedCount === 1 ? 'row was' : 'rows were'
              } skipped.`
            : `Successfully imported ${importedCount} travel ${
                importedCount === 1 ? 'order' : 'orders'
              } into the database.`) + takenNote,
      });
    } catch (err) {
      showActionError(err, 'Failed to import CSV orders.');
      throw err;
    }
  };


  const handleMigrateLegacyLocal = () => {
    const localRows = readLegacyLocalOrders();
    if (localRows.length === 0) {
      setLegacyLocalCount(0);
      return;
    }
    const existingSet = new Set(orders.map((o) => o.toNumber.trim().toUpperCase()));
    const newRows = localRows.filter((r) => !existingSet.has(r.toNumber.trim().toUpperCase()));
    // Rows that cannot be saved stay in this browser instead of blocking the rest.
    const invalidRows = newRows.filter((r) => getTravelOrderInputProblem(r) !== null);
    const validRows = newRows.filter((r) => getTravelOrderInputProblem(r) === null);
    const invalidNote =
      invalidRows.length > 0
        ? ` ${invalidRows.length} ${
            invalidRows.length === 1 ? 'order has' : 'orders have'
          } missing or invalid details (${invalidRows
            .slice(0, 3)
            .map((r) => `${r.toNumber}: ${getTravelOrderInputProblem(r)}`)
            .join('; ')}${invalidRows.length > 3 ? '; …' : ''}) and will stay in this browser.`
        : '';

    setConfirmDialog({
      title: 'Move Browser-Saved Orders to Database?',
      message:
        validRows.length > 0
          ? `Found ${localRows.length} orders saved in this browser (${validRows.length} can be moved). Move them to your cloud database now?${invalidNote}`
          : newRows.length > 0
          ? `None of the ${newRows.length} new browser-saved orders can be moved as they are.${invalidNote}`
          : `All ${localRows.length} browser-saved orders are already in your database. Clear the old local copy?`,
      confirmLabel:
        validRows.length > 0
          ? `Move ${validRows.length} Orders`
          : newRows.length > 0
          ? 'OK'
          : 'Clear Old Local Copy',
      cancelLabel: 'Not Now',
      tone: 'primary',
      onConfirm: async () => {
        if (validRows.length === 0 && newRows.length > 0) return;
        try {
          let moved = 0;
          let alreadyUsed: string[] = [];
          if (validRows.length > 0) {
            const result = await importTravelOrdersBulk(user, validRows);
            moved = result.imported;
            alreadyUsed = result.skippedTaken;
          }
          replaceLegacyLocalOrders(invalidRows);
          setLegacyLocalCount(invalidRows.length);
          notify({
            mode: 'modal',
            tone: invalidRows.length > 0 || alreadyUsed.length > 0 ? 'warning' : 'success',
            title: 'Migration Complete',
            message:
              (validRows.length > 0
                ? `Moved ${moved} travel orders into your cloud database.`
                : 'Cleared the old local browser cache.') +
              (alreadyUsed.length > 0
                ? ` ${alreadyUsed.length} were skipped because their TO # is already used: ${alreadyUsed
                    .slice(0, 10)
                    .join(', ')}.`
                : '') +
              (invalidRows.length > 0
                ? ` ${invalidRows.length} with invalid details remain in this browser.`
                : ''),
          });
        } catch (err) {
          showActionError(err, 'Failed to migrate local orders.');
        }
      },
    });
  };

  const handleRequestIgnoreLegacy = () => {
    setConfirmDialog({
      title: 'Delete Browser-Saved Orders?',
      message: `This permanently deletes the ${legacyLocalCount} travel ${
        legacyLocalCount === 1 ? 'order' : 'orders'
      } saved only in this browser. They have not been moved to the database and cannot be recovered.`,
      confirmLabel: 'Yes, Delete Them',
      cancelLabel: 'Keep Them',
      tone: 'danger',
      onConfirm: () => {
        clearLegacyLocalOrders();
        setLegacyLocalCount(0);
      },
    });
  };

  const navItems: Array<{
    id: NavView;
    label: string;
    icon: typeof FilePlus2;
    badge?: number;
    alert?: boolean;
  }> = [
    { id: 'new', label: 'New Travel Order', icon: FilePlus2 },
    { id: 'list', label: 'All Orders', icon: ClipboardList, badge: orders.length },
    {
      id: 'open',
      label: 'Open Follow-Up',
      icon: ClockAlert,
      badge: openStats.openCount,
      alert: openStats.endedCount > 0,
    },
    { id: 'timeline', label: 'Travel Calendar', icon: CalendarRange },
    { id: 'summary', label: 'Monthly Summary', icon: BarChart3 },
  ];

  return (
    <div className="min-h-screen bg-[#F3F5F8] text-slate-800 flex flex-col lg:flex-row">
      {/* Mobile Header */}
      <header className="lg:hidden bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between gap-4 sticky top-0 z-30">
        <span className="font-display font-bold text-base text-slate-800 truncate">
          Travel Order Monitoring System
        </span>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={mobileMenuOpen}
          aria-controls="app-sidebar"
          className="p-2 text-slate-700 hover:bg-slate-100 rounded-lg shrink-0"
        >
          {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </header>

      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-slate-900/35 z-30 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        id="app-sidebar"
        ref={sidebarRef}
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-64 bg-white border-r border-slate-200/90 flex flex-col justify-between transition-transform duration-150 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full invisible lg:visible lg:translate-x-0'
        }`}
      >
        <div className="p-5 space-y-6">
          <div className="px-2 pt-1">
            <h1 className="font-display text-[18px] font-bold text-slate-800 leading-snug">
              Travel Order Monitoring System
            </h1>
          </div>

          <nav aria-label="Primary navigation" className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-[14px] font-semibold flex items-center justify-between gap-3 transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#2B4C7E] text-white'
                      : 'text-slate-600 hover:bg-[#F3F5F8] hover:text-slate-900'
                  }`}
                >
                  <span className="inline-flex items-center gap-3">
                    <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                    <span>{item.label}</span>
                  </span>
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span
                      className={`text-xs font-mono tabular-nums px-2 py-0.5 rounded-md ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : item.alert
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-[#F3F5F8] text-slate-600'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-100 space-y-3">
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              setImportModalOpen(true);
            }}
            className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 bg-[#FAFBFD] hover:bg-slate-100 text-[14px] font-semibold text-slate-700 inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <Upload className="w-4 h-4 text-slate-500" />
            Import CSV
          </button>

        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <div className="bg-white/80 backdrop-blur-xs border-b border-slate-200/80 px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-800">{VIEW_META[activeView].title}</h2>
            <p className="text-sm text-slate-500 mt-0.5">{VIEW_META[activeView].subtitle}</p>
          </div>

          <div className="flex items-center gap-3 shrink-0 flex-wrap">
            <SyncStatusPill
              online={online}
              pending={pendingCount}
              attention={attentionCount}
              syncing={syncing}
              onOpen={() => setSyncPanelOpen(true)}
            />
            {activeView !== 'new' && (
              <button
                type="button"
                onClick={() => navigateTo('new')}
                className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-[#2B4C7E] rounded-xl hover:bg-[#223D66] transition-colors whitespace-nowrap shrink-0"
              >
                <FilePlus2 className="w-4 h-4" />
                New Travel Order
              </button>
            )}
          </div>
        </div>

        <main className="flex-1 p-5 sm:p-7 space-y-5">
          {legacyLocalCount > 0 && (
            <div className="bg-white border border-[#D4E0F0] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 max-w-4xl mx-auto">
              <div className="flex items-center gap-3 text-sm text-slate-700">
                <Database className="w-5 h-5 text-[#2B4C7E] shrink-0" />
                <span>
                  Found <strong>{legacyLocalCount}</strong> travel{' '}
                  {legacyLocalCount === 1 ? 'order' : 'orders'} saved locally in this browser before the cloud database was enabled.
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleRequestIgnoreLegacy}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 rounded-lg"
                >
                  Delete
                </button>
                <button
                  type="button"
                  onClick={handleMigrateLegacyLocal}
                  className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#2B4C7E] rounded-lg hover:bg-[#223D66]"
                >
                  Move to Database
                </button>
              </div>
            </div>
          )}

          {dbError && (
            <div
              role="alert"
              className="max-w-4xl mx-auto p-4 rounded-2xl bg-rose-50 border border-rose-200 text-sm text-rose-800 font-medium"
            >
              Database connection error: {dbError}
            </div>
          )}

          {!loading && !serverSeen && (
            <div
              role="status"
              className="max-w-4xl mx-auto p-4 rounded-2xl bg-amber-50 border border-amber-200 text-sm text-amber-900 font-medium"
            >
              Can't reach the database yet. You are seeing only what this device has saved, so lists
              and counts may be incomplete. New orders are kept on this device and get their TO #
              confirmed when the connection works.
            </div>
          )}

          {loading && unreachable && !workWithoutDb ? (
            <div
              role="alert"
              className="max-w-xl mx-auto mt-6 bg-white border border-amber-200 rounded-2xl p-8 text-center"
            >
              <h2 className="text-xl font-bold text-slate-800">Can't reach the database</h2>
              <p className="text-[15px] text-slate-700 mt-2 leading-relaxed">
                Your travel orders are not lost. This device has no saved copy yet and the database
                is not answering ({online ? 'the internet works, so the database may be blocked or down' : 'no internet connection'}).
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 text-[14px] font-semibold text-white bg-[#2B4C7E] rounded-xl hover:bg-[#223D66]"
                >
                  Try Again
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWorkWithoutDb(true);
                    setLoading(false);
                    setActiveView('new');
                  }}
                  className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 text-[14px] font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50"
                >
                  Enter New Orders on This Device
                </button>
              </div>
            </div>
          ) : loading ? (
            <PageSkeleton view={activeView} />
          ) : (
            <>
              {activeView === 'new' && (
                <NewOrderForm
                  numberingReady={serverSeen || orders.length > 0}
                  existingOrders={orders}
                  onSave={handleCreateOrder}
                  onDirtyChange={setIsNewFormDirty}
                />
              )}
              {activeView === 'list' && (
                <OrdersTableView
                  orders={orders}
                  onStatusChange={handleStatusChange}
                  savingStatusIds={savingStatusIds}
                  onEdit={setEditingOrder}
                  deletedCount={deletedOrders.length}
                  onOpenDeleted={() => setDeletedOpen(true)}
                  onNavigateNew={() => navigateTo('new')}
                  onOpenImport={() => setImportModalOpen(true)}
                  onExported={(count) =>
                    notify({
                      mode: 'banner',
                      tone: 'success',
                      title: 'CSV Exported',
                      message: `Downloaded ${count} travel ${count === 1 ? 'order' : 'orders'} as CSV.`,
                    })
                  }
                />
              )}
              {activeView === 'open' && (
                <OpenOrdersView
                  orders={orders}
                  onStatusChange={handleStatusChange}
                  onBulkStatusChange={handleBulkStatusChange}
                  savingStatusIds={savingStatusIds}
                  onEdit={setEditingOrder}
                />
              )}
              {activeView === 'timeline' && (
                <TimelineView orders={orders} onEdit={setEditingOrder} />
              )}
              {activeView === 'summary' && <SummaryView orders={orders} />}
            </>
          )}
        </main>
      </div>

      {/* Modals & Dialogs */}
      <EditOrderModal
        order={editingOrder}
        existingOrders={orders}
        onClose={() => setEditingOrder(null)}
        onSave={handleEditSave}
        onDelete={(o) => void handleDelete(o)}
      />

      <RecentlyDeletedDialog
        isOpen={deletedOpen}
        orders={deletedOrders}
        keepDays={DELETED_KEEP_DAYS}
        onClose={() => setDeletedOpen(false)}
        onRestore={handleRestore}
        onPurge={handleRequestPurge}
      />

      <CsvImportModal
        isOpen={importModalOpen}
        existingOrders={orders}
        onClose={() => setImportModalOpen(false)}
        onImport={handleImportBulk}
      />

      <SyncPanel
        isOpen={syncPanelOpen}
        changes={queued}
        online={online}
        onClose={() => setSyncPanelOpen(false)}
        onEdit={(orderId) => {
          const target = orders.find((o) => o.id === orderId);
          if (target) {
            setSyncPanelOpen(false);
            setEditingOrder(target);
          }
        }}
      />

      <ConfirmDialog dialog={confirmDialog} onClose={() => setConfirmDialog(null)} />

      <NotificationDialog
        notification={notification}
        onClose={() => {
          setNotification(null);
          setBannerHeld(false);
        }}
        onHoldChange={setBannerHeld}
      />
    </div>
  );
}
