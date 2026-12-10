export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentMonthKey(): string {
  return getTodayISO().slice(0, 7);
}

export function parseISODate(iso: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
    return null;
  }
  return dt;
}

export function toISODate(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const dt = new Date(year, month - 1, day);
  if (dt.getFullYear() !== year || dt.getMonth() !== month - 1 || dt.getDate() !== day) {
    return null;
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function formatShortDate(iso: string): string {
  const dt = parseISODate(iso);
  if (!dt) return iso;
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatCompactDate(iso: string): string {
  const dt = parseISODate(iso);
  if (!dt) return iso;
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export function formatTravelRange(startIso: string, endIso: string): string {
  if (!startIso) return '';
  if (!endIso || startIso === endIso) return formatShortDate(startIso);
  const start = parseISODate(startIso);
  const end = parseISODate(endIso);
  if (!start || !end) return `${startIso} – ${endIso}`;

  if (start.getFullYear() === end.getFullYear() && start.getMonth() === end.getMonth()) {
    const monthStr = start.toLocaleDateString('en-US', { month: 'short' });
    return `${monthStr} ${start.getDate()}–${end.getDate()}, ${start.getFullYear()}`;
  }
  if (start.getFullYear() === end.getFullYear()) {
    return `${formatCompactDate(startIso)} – ${formatCompactDate(endIso)}, ${start.getFullYear()}`;
  }
  return `${formatShortDate(startIso)} – ${formatShortDate(endIso)}`;
}

export function formatMonthLabel(monthKey: string): string {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return monthKey;
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(y, m - 1, 1);
  return dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

export function daysBetween(earlierIso: string, laterIso: string): number {
  const a = parseISODate(earlierIso);
  const b = parseISODate(laterIso);
  if (!a || !b) return 0;
  const diffMs = b.getTime() - a.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

export function isTravelEnded(travelEndDate: string, referenceDate: string = getTodayISO()): boolean {
  if (!travelEndDate) return false;
  return travelEndDate < referenceDate;
}

export function getMonthDays(year: number, monthIndex0: number): string[] {
  const daysInMonth = new Date(year, monthIndex0 + 1, 0).getDate();
  const result: string[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    result.push(
      `${year}-${String(monthIndex0 + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    );
  }
  return result;
}
