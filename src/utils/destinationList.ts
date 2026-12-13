/**
 * A travel order can go to more than one place. The places are stored in the
 * order's single `destination` field, separated by "; ", so older orders (one
 * destination), CSV files, search, sorting and the calendar keep working.
 * Place names themselves contain commas ("Ned, Lake Sebu, South Cotabato"),
 * which is why a semicolon is used to separate them.
 */
export const DESTINATION_SEPARATOR = '; ';

/** Most places one travel order may list. */
export const MAX_DESTINATIONS = 10;

/** Number of places in a stored destination value (at least 1 for a non-empty value). */
export function countDestinations(value: string | null | undefined): number {
  return splitDestinations(value).length;
}

export function splitDestinations(value: string | null | undefined): string[] {
  return String(value ?? '')
    .split(';')
    .map((d) => d.trim())
    .filter(Boolean);
}

/** Joins the places, dropping blanks and repeats (case-insensitive). */
export function joinDestinations(values: string[]): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    // A semicolon typed inside one box also separates places.
    for (const d of splitDestinations(raw)) {
      const key = d.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(d);
    }
  }
  return out.join(DESTINATION_SEPARATOR);
}

/** Every individual place used in the given orders, sorted, for suggestions. */
export function collectKnownDestinations(orders: { destination: string }[]): string[] {
  const byKey = new Map<string, string>();
  for (const o of orders) {
    for (const d of splitDestinations(o.destination)) {
      const key = d.toLowerCase();
      if (!byKey.has(key)) byKey.set(key, d);
    }
  }
  return Array.from(byKey.values()).sort((a, b) => a.localeCompare(b));
}
