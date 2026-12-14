import { TravelOrder } from '../types/travelOrder';
import { getTodayISO } from './dates';

const TO_NUMBER_REGEX = /^(\d{2})-(\d{4,})$/;

export function getTwoDigitYear(dateIso?: string): string {
  const iso = dateIso && /^\d{4}-\d{2}-\d{2}$/.test(dateIso) ? dateIso : getTodayISO();
  return iso.slice(2, 4);
}

export function isValidToNumber(value: string): boolean {
  return TO_NUMBER_REGEX.test(value.trim());
}

export function generateNextToNumber(orders: TravelOrder[], entryDate?: string): string {
  const yy = getTwoDigitYear(entryDate);
  const prefix = `${yy}-`;
  let maxSeq = 0;

  for (const order of orders) {
    const match = order.toNumber.trim().match(/^(\d{2})-(\d+)$/);
    if (match && match[1] === yy) {
      const seq = Number.parseInt(match[2], 10);
      if (!Number.isNaN(seq) && seq > maxSeq) {
        maxSeq = seq;
      }
    }
  }

  const nextSeq = maxSeq + 1;
  return `${prefix}${String(nextSeq).padStart(4, '0')}`;
}

export function normalizeToNumber(raw: string): string {
  const cleaned = raw.trim().replace(/^TO\s*#?\s*/i, '');
  const match = cleaned.match(/^(\d{2})-(\d{1,6})$/);
  if (!match) return cleaned;
  const yy = match[1];
  const seq = match[2].padStart(4, '0');
  return `${yy}-${seq}`;
}

/** A typed TO # more than this far above the last number gets a warning. */
export const FAR_AHEAD_GAP = 50;

function seqOf(toNumber: string, yy?: string): number | null {
  const match = toNumber.trim().match(/^(\d{2})-(\d+)$/);
  if (!match || (yy && match[1] !== yy)) return null;
  const seq = Number.parseInt(match[2], 10);
  return Number.isNaN(seq) ? null : seq;
}

/**
 * Warning text when a typed TO # is far above the last auto-issued number
 * (likely a typo), else null.
 */
export function farAheadWarning(typed: string, lastSeq: number | null): string | null {
  const t = typed.trim();
  const seq = seqOf(t);
  if (seq === null || lastSeq === null) return null;
  const gap = seq - lastSeq;
  if (gap <= FAR_AHEAD_GAP) return null;
  const last = `${t.slice(0, 2)}-${String(lastSeq).padStart(4, '0')}`;
  return `${t} is ${gap.toLocaleString()} above the last number ${last}. Check it against the paper TO. If it is right, save again to use it.`;
}

/**
 * Next auto number from the shared counter (skipping numbers already used,
 * e.g. typed by hand), or from the loaded orders when there is no counter.
 */
export function nextAutoToNumber(
  orders: TravelOrder[],
  entryDate: string | undefined,
  counterLast: number | null
): string {
  if (counterLast === null) return generateNextToNumber(orders, entryDate);
  const yy = getTwoDigitYear(entryDate);
  const used = new Set<number>();
  for (const o of orders) {
    const seq = seqOf(o.toNumber, yy);
    if (seq !== null) used.add(seq);
  }
  let next = counterLast + 1;
  while (used.has(next)) next += 1;
  return `${yy}-${String(next).padStart(4, '0')}`;
}
