import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  Plus,
  Search,
  Upload,
  X,
} from 'lucide-react';
import {
  CLASSIFICATIONS,
  Classification,
  ORDER_STATUSES,
  OrderFilters,
  OrderStatus,
  SortDirection,
  SortField,
  TravelOrder,
} from '../types/travelOrder';
import { formatMonthLabel, formatShortDate, formatTravelRange } from '../utils/dates';
import { exportOrdersToCsv } from '../utils/csv';
import { InlineStatusSelect } from './StatusBadge';
import { SyncChip } from './SyncPanel';
import { splitDestinations } from '../utils/destinationList';

interface OrdersTableViewProps {
  orders: TravelOrder[];
  onStatusChange: (id: string, status: OrderStatus) => Promise<void>;
  /** Orders whose status change is being saved. */
  savingStatusIds?: ReadonlySet<string>;
  onEdit: (order: TravelOrder) => void;
  onDelete: (order: TravelOrder) => void;
  onNavigateNew: () => void;
  onOpenImport: () => void;
  onRequestLoadSample: () => void;
  onExported: (count: number) => void;
}

/** Lower-case and strip accents so "pena" finds "Peña". */
function foldForSearch(value: string): string {
  return (value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export const OrdersTableView: React.FC<OrdersTableViewProps> = ({
  orders,
  onStatusChange,
  savingStatusIds,
  onEdit,
  onDelete,
  onNavigateNew,
  onOpenImport,
  onRequestLoadSample,
  onExported,
}) => {
  const [filters, setFilters] = useState<OrderFilters>({
    search: '',
    month: '',
    classification: 'ALL',
    status: 'ALL',
  });
  const [sortField, setSortField] = useState<SortField>('toNumber');
  const [sortDir, setSortDir] = useState<SortDirection>('desc');

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const o of orders) {
      if (o.entryDate.length >= 7) set.add(o.entryDate.slice(0, 7));
      // Every month the trip touches, so multi-month trips can be filtered.
      if (o.travelStartDate.length >= 7 && o.travelEndDate.length >= 7) {
        let [y, m] = o.travelStartDate.slice(0, 7).split('-').map(Number);
        const endKey = o.travelEndDate.slice(0, 7);
        for (let guard = 0; guard < 36; guard++) {
          const key = `${y}-${String(m).padStart(2, '0')}`;
          set.add(key);
          if (key >= endKey) break;
          m += 1;
          if (m > 12) {
            m = 1;
            y += 1;
          }
        }
      }
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [orders]);

  const filteredAndSorted = useMemo(() => {
    const q = foldForSearch(filters.search.trim());

    const filtered = orders.filter((o) => {
      if (q) {
        const matches =
          foldForSearch(o.name).includes(q) ||
          foldForSearch(o.toNumber).includes(q) ||
          foldForSearch(o.destination).includes(q) ||
          foldForSearch(o.remarks).includes(q);
        if (!matches) return false;
      }
      if (filters.month) {
        // Matches trips that start, end or are under way in the month,
        // and orders entered in that month.
        const travelsInMonth =
          o.travelStartDate.slice(0, 7) <= filters.month &&
          o.travelEndDate.slice(0, 7) >= filters.month;
        const enteredInMonth = o.entryDate.startsWith(filters.month);
        if (!travelsInMonth && !enteredInMonth) return false;
      }
      if (filters.classification !== 'ALL' && o.classification !== filters.classification) {
        return false;
      }
      if (filters.status !== 'ALL' && o.status !== filters.status) {
        return false;
      }
      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      const aVal = a[sortField] ?? '';
      const bVal = b[sortField] ?? '';
      const cmp = String(aVal).localeCompare(String(bVal), undefined, { numeric: true });
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return sorted;
  }, [orders, filters, sortField, sortDir]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'toNumber' || field === 'entryDate' ? 'desc' : 'asc');
    }
  };

  const hasActiveFilters =
    filters.search !== '' ||
    filters.month !== '' ||
    filters.classification !== 'ALL' ||
    filters.status !== 'ALL';

  const clearFilters = () =>
    setFilters({
      search: '',
      month: '',
      classification: 'ALL',
      status: 'ALL',
    });

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) return <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3.5 h-3.5 text-[#2B4C7E]" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-[#2B4C7E]" />
    );
  };

  if (orders.length === 0) {
    return (
      <div className="bg-white border border-slate-200/90 rounded-2xl p-10 text-center max-w-xl mx-auto mt-6">
        <h2 className="text-xl font-bold text-slate-800">No travel orders recorded yet</h2>
        <p className="text-[15px] text-slate-500 mt-2 leading-relaxed">
          Create your first travel order, import rows from your Google Sheet CSV, or load sample records to preview the system.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onNavigateNew}
            className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 text-[14px] font-semibold text-white bg-[#2B4C7E] rounded-xl hover:bg-[#223D66] transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Create First Travel Order
          </button>
          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 text-[14px] font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="w-4 h-4" />
            Import CSV
          </button>
          <button
            type="button"
            onClick={onRequestLoadSample}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 text-[14px] font-semibold text-[#2B4C7E] hover:bg-[#EEF3FA] rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            Load Sample Orders
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Simplified Filter Bar */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filters.search}
              onChange={(e) => setFilters((prev) => ({ ...prev, search: e.target.value }))}
              placeholder="Search name, TO #, destination, or remarks..."
              aria-label="Search travel orders"
              className="w-full min-h-[42px] pl-10 pr-9 py-2 text-[15px] bg-[#FAFBFD] focus:bg-white border border-slate-200 rounded-xl text-slate-800 placeholder:text-slate-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2B4C7E]/30"
            />
            {filters.search && (
              <button
                type="button"
                aria-label="Clear search text"
                onClick={() => setFilters((prev) => ({ ...prev, search: '' }))}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Filter by month"
              value={filters.month}
              onChange={(e) => setFilters((prev) => ({ ...prev, month: e.target.value }))}
              className="min-h-[42px] px-3 py-2 text-[14px] bg-[#FAFBFD] border border-slate-200 rounded-xl text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2B4C7E]/30"
            >
              <option value="">All Months</option>
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  {formatMonthLabel(m)}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by classification"
              value={filters.classification}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  classification: e.target.value as Classification | 'ALL',
                }))
              }
              className="min-h-[42px] px-3 py-2 text-[14px] bg-[#FAFBFD] border border-slate-200 rounded-xl text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2B4C7E]/30"
            >
              <option value="ALL">All Classifications</option>
              {CLASSIFICATIONS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by status"
              value={filters.status}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  status: e.target.value as OrderStatus | 'ALL',
                }))
              }
              className="min-h-[42px] px-3 py-2 text-[14px] bg-[#FAFBFD] border border-slate-200 rounded-xl text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2B4C7E]/30"
            >
              <option value="ALL">All Statuses</option>
              {ORDER_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="min-h-[42px] px-3 py-2 text-[14px] font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                Clear Filters
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                exportOrdersToCsv(filteredAndSorted);
                onExported(filteredAndSorted.length);
              }}
              disabled={filteredAndSorted.length === 0}
              className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 text-[14px] font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              {hasActiveFilters
                ? `Export Filtered (${filteredAndSorted.length})`
                : `Export All CSV (${filteredAndSorted.length})`}
            </button>
          </div>
        </div>
      </div>

      {/* Simplified Calm Table */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between text-sm text-slate-500">
          <span className="tabular-nums">
            Showing <strong className="text-slate-800">{filteredAndSorted.length}</strong> of{' '}
            <strong className="text-slate-800">{orders.length}</strong> orders
          </span>
        </div>

        {filteredAndSorted.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-base font-medium text-slate-700">No travel orders match these filters.</p>
            <button
              type="button"
              onClick={clearFilters}
              className="mt-3 inline-flex items-center px-4 py-2 text-sm font-semibold text-[#2B4C7E] hover:bg-[#EEF3FA] rounded-xl transition-colors"
            >
              Clear All Filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8F9FB] border-b border-slate-200 text-[13px] font-semibold text-slate-500">
                  <th className="py-3.5 px-5 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('toNumber')}
                      className="inline-flex items-center gap-1.5 hover:text-slate-800"
                    >
                      TO #
                      {renderSortIcon('toNumber')}
                    </button>
                  </th>
                  <th className="py-3.5 px-4 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('name')}
                      className="inline-flex items-center gap-1.5 hover:text-slate-800"
                    >
                      Traveller
                      {renderSortIcon('name')}
                    </button>
                  </th>
                  <th className="py-3.5 px-4 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('travelStartDate')}
                      className="inline-flex items-center gap-1.5 hover:text-slate-800"
                    >
                      Travel Dates
                      {renderSortIcon('travelStartDate')}
                    </button>
                  </th>
                  <th className="py-3.5 px-4 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('destination')}
                      className="inline-flex items-center gap-1.5 hover:text-slate-800"
                    >
                      Destination
                      {renderSortIcon('destination')}
                    </button>
                  </th>
                  <th className="py-3.5 px-4 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('classification')}
                      className="inline-flex items-center gap-1.5 hover:text-slate-800"
                    >
                      Class
                      {renderSortIcon('classification')}
                    </button>
                  </th>
                  <th className="py-3.5 px-4 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('status')}
                      className="inline-flex items-center gap-1.5 hover:text-slate-800"
                    >
                      Status
                      {renderSortIcon('status')}
                    </button>
                  </th>
                  <th className="py-3.5 px-5 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[15px]">
                {filteredAndSorted.map((order) => (
                  <tr key={order.id} className="hover:bg-[#F8FAFC] transition-colors">
                    <td className="py-3.5 px-5 whitespace-nowrap align-top">
                      <div className="font-mono tabular-nums font-semibold text-slate-800">
                        {order.toNumber}
                      </div>
                      <SyncChip state={order.syncState} />
                      <div className="text-xs text-slate-400 tabular-nums mt-0.5">
                        Entered {formatShortDate(order.entryDate)}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-slate-800 whitespace-nowrap align-top">
                      {order.name}
                    </td>
                    <td className="py-3.5 px-4 tabular-nums text-slate-700 whitespace-nowrap align-top">
                      {formatTravelRange(order.travelStartDate, order.travelEndDate)}
                    </td>
                    <td className="py-3.5 px-4 align-top max-w-[260px]">
                      {splitDestinations(order.destination).map((d, i) => (
                        <div key={i} className="text-slate-800 truncate" title={d}>
                          {d}
                        </div>
                      ))}
                      {order.remarks && (
                        <div className="text-xs text-slate-500 truncate mt-0.5" title={order.remarks}>
                          {order.remarks}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 whitespace-nowrap align-top">
                      {order.classification}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap align-top">
                      <InlineStatusSelect
                        status={order.status}
                        ariaLabel={`Status for ${order.toNumber}`}
                        busy={savingStatusIds?.has(order.id)}
                        onChange={(next) => void onStatusChange(order.id, next)}
                      />
                    </td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap align-top">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onEdit(order)}
                          className="px-2.5 py-1.5 text-[13px] font-semibold text-slate-600 hover:text-[#2B4C7E] hover:bg-[#EEF3FA] rounded-lg transition-colors"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => onDelete(order)}
                          className="px-2.5 py-1.5 text-[13px] font-semibold text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
