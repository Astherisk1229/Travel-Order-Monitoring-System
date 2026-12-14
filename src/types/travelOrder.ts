export enum Classification {
  Regular = 'Regular',
  Split = 'Split',
  Vista = 'Vista',
}

export enum OrderStatus {
  Pending = 'Pending',
  Approved = 'Approved',
  Travelled = 'Travelled',
  ReportSubmitted = 'Report submitted',
  Cancelled = 'Cancelled',
}

export const CLASSIFICATIONS: Classification[] = [
  Classification.Regular,
  Classification.Split,
  Classification.Vista,
];

export const ORDER_STATUSES: OrderStatus[] = [
  OrderStatus.Pending,
  OrderStatus.Approved,
  OrderStatus.Travelled,
  OrderStatus.ReportSubmitted,
  OrderStatus.Cancelled,
];

export interface TravelOrder {
  id: string;
  ownerId?: string; // uid of the user who created the order (from Firestore)
  toNumber: string; // Format YY-NNNN, e.g. 26-5341
  entryDate: string; // YYYY-MM-DD
  name: string;
  travelStartDate: string; // YYYY-MM-DD
  travelEndDate: string; // YYYY-MM-DD
  destination: string;
  classification: Classification;
  status: OrderStatus;
  remarks: string;
  createdAt: string; // ISO timestamp
  updatedAt: string; // ISO timestamp
  /** Set while the order is in "Recently deleted" (ISO timestamp). */
  deletedAt?: string;
  /** Set when this order has a change saved on this device that is not in the database yet. */
  syncState?: SyncState;
}

/** pending: waiting to sync. conflict / error: needs the user (see the sync panel). */
export type SyncState = 'pending' | 'conflict' | 'error';

export type TravelOrderInput = Omit<TravelOrder, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;

export type NavView = 'new' | 'list' | 'open' | 'timeline' | 'summary';

export type SortField =
  | 'toNumber'
  | 'entryDate'
  | 'name'
  | 'travelStartDate'
  | 'destination'
  | 'classification'
  | 'status';

export type SortDirection = 'asc' | 'desc';

export interface OrderFilters {
  search: string;
  month: string; // travel start month: '' for all, or 'YYYY-MM'
  entryMonth: string; // entry month: '' for all, or 'YYYY-MM'
  classification: Classification | 'ALL';
  status: OrderStatus | 'ALL';
}

export interface CsvParsedRow {
  rowNumber: number;
  raw: Record<string, string>;
  parsed: Partial<TravelOrderInput>;
  errors: string[];
  warnings: string[];
  isDuplicateToNumber: boolean;
}
