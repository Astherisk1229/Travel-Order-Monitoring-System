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
