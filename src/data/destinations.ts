import phLocations from './phLocations.json';

export const COMMON_DESTINATIONS: string[] = phLocations;

interface PackedBarangays {
  parents: string[];
  items: [number, string][];
}

interface IndexedBarangay {
  label: string;
  nameLower: string;
  fullLower: string;
}

let barangayIndex: IndexedBarangay[] | null = null;
let loadPromise: Promise<IndexedBarangay[]> | null = null;

export function preloadBarangays(): Promise<IndexedBarangay[]> {
  if (barangayIndex) return Promise.resolve(barangayIndex);
  if (loadPromise) return loadPromise;

  loadPromise = import('./phBarangays.json').then((mod) => {
    const data = (mod.default ?? mod) as PackedBarangays;
    const parentsLower = data.parents.map((p) => p.toLowerCase());
    const index: IndexedBarangay[] = new Array(data.items.length);

    for (let i = 0; i < data.items.length; i++) {
      const [pIdx, brgyName] = data.items[i];
      const parent = data.parents[pIdx];
      const parentLower = parentsLower[pIdx];
      const nameLower = brgyName.toLowerCase();
      index[i] = {
        label: `${brgyName}, ${parent}`,
        nameLower,
        fullLower: `${nameLower}, ${parentLower}`,
      };
    }

    barangayIndex = index;
    return index;
  });

  return loadPromise;
}

const lguIndex = phLocations.map((label) => ({
  label,
  lower: label.toLowerCase(),
}));

export interface DestinationSuggestion {
  label: string;
  tag: 'Previously used' | 'Municipality / City' | 'Barangay';
}

export function searchDestinations(
  rawQuery: string,
  recentDestinations: string[],
  limit: number = 18
): DestinationSuggestion[] {
  const query = rawQuery.trim().toLowerCase();
  const seen = new Set<string>();
  const results: DestinationSuggestion[] = [];

  const pushUnique = (label: string, tag: DestinationSuggestion['tag']) => {
    const key = label.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    results.push({ label, tag });
  };

  if (!query) {
    for (const r of recentDestinations) {
      if (results.length >= 8) break;
      const trimmed = r.trim();
      if (trimmed) pushUnique(trimmed, 'Previously used');
    }
    const defaultHubs = [
      'Manila, Metro Manila',
      'Quezon City, Metro Manila',
      'Cebu City, Cebu',
      'Davao City, Davao del Sur',
      'Iloilo City, Iloilo',
      'Baguio City, Benguet',
      'Koronadal City, South Cotabato',
      'Lake Sebu, South Cotabato',
    ];
    for (const hub of defaultHubs) {
      if (results.length >= 10) break;
      pushUnique(hub, 'Municipality / City');
    }
    return results;
  }

  const tokens = query.split(/[\s,]+/).filter(Boolean);
  const matchesAllTokens = (textLower: string) =>
    tokens.every((t) => textLower.includes(t));

  // 1. Previously used destinations
  const recentMatched: string[] = [];
  for (const r of recentDestinations) {
    const trimmed = r.trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (matchesAllTokens(lower)) {
      recentMatched.push(trimmed);
    }
  }
  recentMatched.sort((a, b) => {
    const aStart = a.toLowerCase().startsWith(query) ? 0 : 1;
    const bStart = b.toLowerCase().startsWith(query) ? 0 : 1;
    return aStart - bStart || a.localeCompare(b);
  });
  for (const r of recentMatched) {
    if (results.length >= limit) return results;
    pushUnique(r, 'Previously used');
  }

  // 2. Cities & Municipalities (1,634 LGUs)
  const lguStarts: string[] = [];
  const lguContains: string[] = [];
  for (const item of lguIndex) {
    if (!matchesAllTokens(item.lower)) continue;
    if (item.lower.startsWith(tokens[0])) {
      lguStarts.push(item.label);
    } else {
      lguContains.push(item.label);
    }
  }

  for (const lbl of lguStarts) {
    if (results.length >= limit) return results;
    pushUnique(lbl, 'Municipality / City');
  }

  // 3. Barangays (42,046 PSGC barangays, when query >= 2 chars and loaded)
  if (barangayIndex && query.length >= 2) {
    const brgyExact: string[] = [];
    const brgyStarts: string[] = [];
    const brgyContains: string[] = [];

    for (let i = 0; i < barangayIndex.length; i++) {
      const b = barangayIndex[i];
      if (!matchesAllTokens(b.fullLower)) continue;
      if (b.nameLower === query || b.nameLower === tokens[0]) {
        brgyExact.push(b.label);
      } else if (b.nameLower.startsWith(tokens[0])) {
        if (brgyStarts.length < limit) brgyStarts.push(b.label);
      } else if (brgyContains.length < limit) {
        brgyContains.push(b.label);
      }
      if (brgyExact.length >= limit) break;
    }

    for (const lbl of brgyExact) {
      if (results.length >= limit) return results;
      pushUnique(lbl, 'Barangay');
    }
    for (const lbl of brgyStarts) {
      if (results.length >= limit) return results;
      pushUnique(lbl, 'Barangay');
    }
    for (const lbl of lguContains) {
      if (results.length >= limit) return results;
      pushUnique(lbl, 'Municipality / City');
    }
    for (const lbl of brgyContains) {
      if (results.length >= limit) return results;
      pushUnique(lbl, 'Barangay');
    }
  } else {
    for (const lbl of lguContains) {
      if (results.length >= limit) return results;
      pushUnique(lbl, 'Municipality / City');
    }
  }

  return results;
}
