import { Classification, OrderStatus, TravelOrder, TravelOrderInput } from '../types/travelOrder';

const STORAGE_KEY = 'toms_travel_orders_v1';

/**
 * Repository interface designed so localStorage can be swapped for
 * Firebase Firestore without changing UI components.
 */
export interface TravelOrderRepository {
  getAll(): Promise<TravelOrder[]>;
  saveAll(orders: TravelOrder[]): Promise<void>;
  create(input: TravelOrderInput): Promise<TravelOrder>;
  update(id: string, patch: Partial<TravelOrderInput>): Promise<TravelOrder>;
  remove(id: string): Promise<void>;
  importBulk(inputs: TravelOrderInput[]): Promise<TravelOrder[]>;
  clearAll(): Promise<void>;
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `to_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function readFromLocalStorage(): TravelOrder[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed;
  } catch {
    return [];
  }
}

function writeToLocalStorage(orders: TravelOrder[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(orders));
}

export class LocalStorageTravelOrderRepository implements TravelOrderRepository {
  async getAll(): Promise<TravelOrder[]> {
    return readFromLocalStorage();
  }

  async saveAll(orders: TravelOrder[]): Promise<void> {
    writeToLocalStorage(orders);
  }

  async create(input: TravelOrderInput): Promise<TravelOrder> {
    const orders = readFromLocalStorage();
    const now = new Date().toISOString();
    const created: TravelOrder = {
      ...input,
      id: generateId(),
      createdAt: now,
      updatedAt: now,
    };
    const next = [created, ...orders];
    writeToLocalStorage(next);
    return created;
  }

  async update(id: string, patch: Partial<TravelOrderInput>): Promise<TravelOrder> {
    const orders = readFromLocalStorage();
    const index = orders.findIndex((o) => o.id === id);
    if (index === -1) {
      throw new Error(`Travel order ${id} not found.`);
    }
    const updated: TravelOrder = {
      ...orders[index],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    const next = [...orders];
    next[index] = updated;
    writeToLocalStorage(next);
    return updated;
  }

  async remove(id: string): Promise<void> {
    const orders = readFromLocalStorage();
    const next = orders.filter((o) => o.id !== id);
    writeToLocalStorage(next);
  }

  async importBulk(inputs: TravelOrderInput[]): Promise<TravelOrder[]> {
    const orders = readFromLocalStorage();
    const now = new Date().toISOString();
    const created: TravelOrder[] = inputs.map((input) => ({
      ...input,
      id: generateId(),
      createdAt: now,
      updatedAt: now,
    }));
    const next = [...created, ...orders];
    writeToLocalStorage(next);
    return created;
  }

  async clearAll(): Promise<void> {
    writeToLocalStorage([]);
  }
}

export const travelOrderRepo: TravelOrderRepository = new LocalStorageTravelOrderRepository();

/**
 * Helper to generate realistic sample travel orders when the user explicitly
 * clicks "Load sample data" from an empty workspace.
 */
export function buildSampleTravelOrders(): TravelOrderInput[] {
  const now = new Date();
  const y = now.getFullYear();
  const yy = String(y).slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const prevMDate = new Date(y, now.getMonth() - 1, 1);
  const pm = String(prevMDate.getMonth() + 1).padStart(2, '0');
  const py = prevMDate.getFullYear();

  const fmt = (yr: number, mo: number, dy: number) => {
    const dt = new Date(yr, mo - 1, dy);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  };

  const todayD = now.getDate();
  const curM = now.getMonth() + 1;

  return [
    {
      toNumber: `${yy}-5336`,
      entryDate: `${py}-${pm}-10`,
      name: 'Elena Mendoza',
      travelStartDate: `${py}-${pm}-14`,
      travelEndDate: `${py}-${pm}-16`,
      destination: 'Cebu City',
      classification: Classification.Regular,
      status: OrderStatus.ReportSubmitted,
      remarks: 'Regional budget audit completed',
    },
    {
      toNumber: `${yy}-5337`,
      entryDate: `${py}-${pm}-18`,
      name: 'Marco Villanueva',
      travelStartDate: `${py}-${pm}-22`,
      travelEndDate: `${py}-${pm}-25`,
      destination: 'Davao City',
      classification: Classification.Vista,
      status: OrderStatus.Travelled,
      remarks: 'Awaiting signed appearance certificate',
    },
    {
      toNumber: `${yy}-5338`,
      entryDate: `${y}-${m}-01`,
      name: 'Clarissa Bautista',
      travelStartDate: fmt(y, curM, Math.max(1, todayD - 6)),
      travelEndDate: fmt(y, curM, Math.max(1, todayD - 3)),
      destination: 'Iloilo City',
      classification: Classification.Split,
      status: OrderStatus.Approved,
      remarks: 'Follow up liquidation report',
    },
    {
      toNumber: `${yy}-5339`,
      entryDate: `${y}-${m}-02`,
      name: 'Rafael Navarro',
      travelStartDate: fmt(y, curM, Math.max(1, todayD - 1)),
      travelEndDate: fmt(y, curM, todayD + 2),
      destination: 'Baguio City',
      classification: Classification.Regular,
      status: OrderStatus.Approved,
      remarks: 'Field inspection with provincial office',
    },
    {
      toNumber: `${yy}-5340`,
      entryDate: `${y}-${m}-04`,
      name: 'Elena Mendoza',
      travelStartDate: fmt(y, curM, todayD + 1),
      travelEndDate: fmt(y, curM, todayD + 4),
      destination: 'Cagayan de Oro',
      classification: Classification.Vista,
      status: OrderStatus.Pending,
      remarks: 'For director signature',
    },
    {
      toNumber: `${yy}-5341`,
      entryDate: `${y}-${m}-05`,
      name: 'Daniel Soriano',
      travelStartDate: fmt(y, curM, todayD + 6),
      travelEndDate: fmt(y, curM, todayD + 8),
      destination: 'Clark, Pampanga',
      classification: Classification.Regular,
      status: OrderStatus.Cancelled,
      remarks: 'Event postponed to next quarter',
    },
  ];
}
