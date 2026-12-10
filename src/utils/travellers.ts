import { OrderStatus, TravelOrder } from '../types/travelOrder';
import { AutocompleteOption } from '../components/AutocompleteInput';

export interface TravellerSummary {
  displayName: string;
  totalCount: number;
  openCount: number;
  latestOrder: TravelOrder;
  orders: TravelOrder[];
}

export function buildTravellerSummaries(orders: TravelOrder[]): TravellerSummary[] {
  const map = new Map<string, TravellerSummary>();

  for (const order of orders) {
    const cleaned = order.name.trim().replace(/\s+/g, ' ');
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    const isOpen =
      order.status !== OrderStatus.ReportSubmitted &&
      order.status !== OrderStatus.Cancelled;

    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        displayName: cleaned,
        totalCount: 1,
        openCount: isOpen ? 1 : 0,
        latestOrder: order,
        orders: [order],
      });
    } else {
      existing.totalCount += 1;
      if (isOpen) existing.openCount += 1;
      existing.orders.push(order);
      if (order.entryDate > existing.latestOrder.entryDate) {
        existing.latestOrder = order;
        existing.displayName = cleaned;
      }
    }
  }

  return Array.from(map.values()).sort(
    (a, b) => b.totalCount - a.totalCount || a.displayName.localeCompare(b.displayName)
  );
}

export function searchTravellerOptions(
  rawQuery: string,
  summaries: TravellerSummary[],
  limit: number = 12
): AutocompleteOption[] {
  const query = rawQuery.trim().toLowerCase();
  const formatTag = (s: TravellerSummary) => {
    const totalLabel = `${s.totalCount} ${s.totalCount === 1 ? 'TO' : 'TOs'}`;
    return s.openCount > 0 ? `${totalLabel} · ${s.openCount} open` : totalLabel;
  };

  if (!query) {
    return summaries.slice(0, limit).map((s) => ({
      label: s.displayName,
      tag: formatTag(s),
    }));
  }

  const tokens = query.split(/\s+/).filter(Boolean);
  const starts: TravellerSummary[] = [];
  const contains: TravellerSummary[] = [];

  for (const s of summaries) {
    const lower = s.displayName.toLowerCase();
    if (!tokens.every((t) => lower.includes(t))) continue;
    if (lower.startsWith(tokens[0])) {
      starts.push(s);
    } else {
      contains.push(s);
    }
  }

  return [...starts, ...contains].slice(0, limit).map((s) => ({
    label: s.displayName,
    tag: formatTag(s),
  }));
}

export function findExactTraveller(
  name: string,
  summaries: TravellerSummary[]
): TravellerSummary | null {
  const key = name.trim().replace(/\s+/g, ' ').toLowerCase();
  if (!key) return null;
  return summaries.find((s) => s.displayName.toLowerCase() === key) ?? null;
}

export function findOverlappingOrders(
  summary: TravellerSummary | null,
  startIso: string,
  endIso: string,
  excludeOrderId?: string
): TravelOrder[] {
  if (!summary || !startIso || !endIso) return [];
  return summary.orders.filter(
    (o) =>
      o.id !== excludeOrderId &&
      o.status !== OrderStatus.Cancelled &&
      o.travelStartDate <= endIso &&
      o.travelEndDate >= startIso
  );
}
