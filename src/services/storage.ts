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
