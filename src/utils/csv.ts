import {
  Classification,
  CsvParsedRow,
  OrderStatus,
  TravelOrder,
  TravelOrderInput,
} from '../types/travelOrder';
import { getTodayISO, toISODate } from './dates';
import { isValidToNumber, normalizeToNumber } from './toNumber';

const MONTH_NAMES: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

function expandYear(yearStr: string): number {
  const num = Number.parseInt(yearStr, 10);
  if (yearStr.length === 2) {
    return num >= 70 ? 1900 + num : 2000 + num;
  }
  return num;
}

/**
 * RFC-4180 compliant CSV parser supporting quoted fields, embedded commas,
 * escaped double quotes (""), and CRLF/LF line endings.
 */
export function parseCsvMatrix(text: string): string[][] {
  const cleaned = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        currentRow.push(currentCell.trim());
        currentCell = '';
      } else if (ch === '\r' && next === '\n') {
        currentRow.push(currentCell.trim());
        rows.push(currentRow);
        currentRow = [];
        currentCell = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        currentRow.push(currentCell.trim());
        rows.push(currentRow);
        currentRow = [];
        currentCell = '';
      } else {
        currentCell += ch;
      }
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    rows.push(currentRow);
  }

  return rows.filter((row) => row.some((cell) => cell !== ''));
}

export function parseSingleDate(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;

  // ISO: YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    return toISODate(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
  }

  // US style: M/D/YY or M/D/YYYY (also M-D-YY)
  const usMatch = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/);
  if (usMatch) {
    return toISODate(expandYear(usMatch[3]), Number(usMatch[1]), Number(usMatch[2]));
  }

  // Month name: "Sep 15, 2026" or "15 Sep 2026"
  const mdyText = s.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{2}|\d{4})$/);
  if (mdyText) {
    const m = MONTH_NAMES[mdyText[1].toLowerCase()];
    if (m) return toISODate(expandYear(mdyText[3]), m, Number(mdyText[2]));
  }

  const dmyText = s.match(/^(\d{1,2})\s+([A-Za-z]+),?\s+(\d{2}|\d{4})$/);
  if (dmyText) {
    const m = MONTH_NAMES[dmyText[2].toLowerCase()];
    if (m) return toISODate(expandYear(dmyText[3]), m, Number(dmyText[1]));
  }

  return null;
}

/**
 * Parses Google Sheet DATE OF TRAVEL strings including:
 * - "9/15-19/26"
 * - "9/15-19/2026"
 * - "9/29-10/2/26"
 * - "9/15/26 - 9/19/26"
 * - "2026-09-15 - 2026-09-19"
 * - "Sep 15-19, 2026"
 * - "Sep 29 - Oct 2, 2026"
 * - Single dates like "9/15/26"
 */
export function parseTravelDateRange(
  raw: string
): { start: string; end: string } | null {
  const normalized = raw
    .trim()
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+to\s+/i, ' - ');

  if (!normalized) return null;

  // 1. Single date directly
  const single = parseSingleDate(normalized);
  if (single) {
    return { start: single, end: single };
  }

  // 2. Same-month numeric range: 9/15-19/26 or 9/15 - 19/2026
  const sameMonth = normalized.match(
    /^(\d{1,2})\/(\d{1,2})\s*-\s*(\d{1,2})\/(\d{2}|\d{4})$/
  );
  if (sameMonth) {
    const month = Number(sameMonth[1]);
    const startDay = Number(sameMonth[2]);
    const endDay = Number(sameMonth[3]);
    const year = expandYear(sameMonth[4]);
    const start = toISODate(year, month, startDay);
    const end = toISODate(year, month, endDay);
    if (start && end && end >= start) {
      return { start, end };
    }
    return null;
  }

  // 3. Cross-month numeric range sharing year at end: 9/29-10/2/26
  const crossMonth = normalized.match(
    /^(\d{1,2})\/(\d{1,2})\s*-\s*(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/
  );
  if (crossMonth) {
    const m1 = Number(crossMonth[1]);
    const d1 = Number(crossMonth[2]);
    const m2 = Number(crossMonth[3]);
    const d2 = Number(crossMonth[4]);
    const endYear = expandYear(crossMonth[5]);
    // Handle Dec -> Jan wrap if m1 > m2
    const startYear = m1 > m2 ? endYear - 1 : endYear;
    const start = toISODate(startYear, m1, d1);
    const end = toISODate(endYear, m2, d2);
    if (start && end && end >= start) {
      return { start, end };
    }
    return null;
  }

  // 4. Two full dates separated by '-' (with optional spaces)
  const twoDates = normalized.match(/^(.+?)\s*-\s*(.+)$/);
  if (twoDates) {
    const left = parseSingleDate(twoDates[1]);
    const right = parseSingleDate(twoDates[2]);
    if (left && right && right >= left) {
      return { start: left, end: right };
    }
  }

  // 5. Same-month text range: "Sep 15-19, 2026"
  const textSameMonth = normalized.match(
    /^([A-Za-z]+)\s+(\d{1,2})\s*-\s*(\d{1,2}),?\s+(\d{2}|\d{4})$/
  );
  if (textSameMonth) {
    const m = MONTH_NAMES[textSameMonth[1].toLowerCase()];
    if (m) {
      const yr = expandYear(textSameMonth[4]);
      const start = toISODate(yr, m, Number(textSameMonth[2]));
      const end = toISODate(yr, m, Number(textSameMonth[3]));
      if (start && end && end >= start) {
        return { start, end };
      }
    }
  }

  // 6. Cross-month text range: "Sep 29 - Oct 2, 2026"
  const textCrossMonth = normalized.match(
    /^([A-Za-z]+)\s+(\d{1,2})\s*-\s*([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{2}|\d{4})$/
  );
  if (textCrossMonth) {
    const m1 = MONTH_NAMES[textCrossMonth[1].toLowerCase()];
    const m2 = MONTH_NAMES[textCrossMonth[3].toLowerCase()];
    if (m1 && m2) {
      const endYear = expandYear(textCrossMonth[5]);
      const startYear = m1 > m2 ? endYear - 1 : endYear;
      const start = toISODate(startYear, m1, Number(textCrossMonth[2]));
      const end = toISODate(endYear, m2, Number(textCrossMonth[4]));
      if (start && end && end >= start) {
        return { start, end };
      }
    }
  }

  return null;
}

function isCheckboxChecked(val: string | undefined): boolean {
  if (!val) return false;
  const v = val.trim().toUpperCase();
  return v === 'TRUE' || v === 'YES' || v === 'X' || v === '1' || v === '✓' || v === 'CHECKED';
}

function parseStatusValue(raw: string | undefined): { status: OrderStatus; unrecognized: boolean } {
  const s = (raw ?? '').trim().toLowerCase();
  if (!s || s === 'pending' || s === 'for approval') {
    return { status: OrderStatus.Pending, unrecognized: false };
  }
  if (s === 'approved') {
    return { status: OrderStatus.Approved, unrecognized: false };
  }
  if (s === 'travelled' || s === 'traveled') {
    return { status: OrderStatus.Travelled, unrecognized: false };
  }
  if (s === 'report submitted' || s === 'submitted' || s === 'completed') {
    return { status: OrderStatus.ReportSubmitted, unrecognized: false };
  }
  if (s === 'cancelled' || s === 'canceled') {
    return { status: OrderStatus.Cancelled, unrecognized: false };
  }
  return { status: OrderStatus.Pending, unrecognized: true };
}

function normalizeHeader(h: string): string {
  return h.trim().toUpperCase().replace(/\s+/g, ' ');
}

function findColumnIndex(headers: string[], candidates: string[]): number {
  const normalized = headers.map(normalizeHeader);
  for (const cand of candidates) {
    const idx = normalized.indexOf(cand);
    if (idx !== -1) return idx;
  }
  return -1;
}

export function parseGoogleSheetCsv(
  csvText: string,
  existingOrders: TravelOrder[]
): { rows: CsvParsedRow[]; missingRequiredColumns: string[] } {
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length === 0) {
    return { rows: [], missingRequiredColumns: ['Empty CSV file'] };
  }

  const headers = matrix[0];
  const idxDate = findColumnIndex(headers, ['DATE', 'ENTRY DATE']);
  const idxTo = findColumnIndex(headers, ['TO #', 'TO#', 'TO NUMBER', 'TO NO', 'TO NO.', 'TO']);
  const idxName = findColumnIndex(headers, ['NAME', 'TRAVELLER', 'TRAVELER', 'EMPLOYEE']);
  const idxTravelDate = findColumnIndex(headers, [
    'DATE OF TRAVEL',
    'TRAVEL DATE',
    'TRAVEL DATES',
    'DATES OF TRAVEL',
  ]);
  const idxTravelStart = findColumnIndex(headers, ['TRAVEL START DATE', 'START DATE']);
  const idxTravelEnd = findColumnIndex(headers, ['TRAVEL END DATE', 'END DATE']);
  const idxDest = findColumnIndex(headers, ['DESTINATION', 'PLACE', 'LOCATION']);
  const idxRegular = findColumnIndex(headers, ['REGULAR']);
  const idxSplit = findColumnIndex(headers, ['SPLIT']);
  const idxVista = findColumnIndex(headers, ['VISTA']);
  const idxClassification = findColumnIndex(headers, ['CLASSIFICATION', 'CLASS', 'TYPE']);
  const idxStatus = findColumnIndex(headers, ['STATUS']);
  const idxRemarks = findColumnIndex(headers, ['REMARKS', 'NOTES', 'REMARK']);

  const missingRequiredColumns: string[] = [];
  if (idxTo === -1) missingRequiredColumns.push('TO #');
  if (idxName === -1) missingRequiredColumns.push('NAME');
  if (idxTravelDate === -1 && (idxTravelStart === -1 || idxTravelEnd === -1)) {
    missingRequiredColumns.push('DATE OF TRAVEL');
  }
  if (idxDest === -1) missingRequiredColumns.push('DESTINATION');

  const existingToNumbers = new Set(existingOrders.map((o) => o.toNumber.trim().toUpperCase()));
  const seenInCsv = new Set<string>();

  const rows: CsvParsedRow[] = [];

  for (let r = 1; r < matrix.length; r++) {
    const rowCells = matrix[r];
    const raw: Record<string, string> = {};
    headers.forEach((h, i) => {
      raw[h || `Col ${i + 1}`] = rowCells[i] ?? '';
    });

    const errors: string[] = [];
    const warnings: string[] = [];

    const rawDate = idxDate !== -1 ? (rowCells[idxDate] ?? '').trim() : '';
    const rawTo = idxTo !== -1 ? (rowCells[idxTo] ?? '').trim() : '';
    const rawName = idxName !== -1 ? (rowCells[idxName] ?? '').trim() : '';
    const rawTravelDate = idxTravelDate !== -1 ? (rowCells[idxTravelDate] ?? '').trim() : '';
    const rawDest = idxDest !== -1 ? (rowCells[idxDest] ?? '').trim() : '';
    const rawStatus = idxStatus !== -1 ? (rowCells[idxStatus] ?? '').trim() : '';
    const rawRemarks = idxRemarks !== -1 ? (rowCells[idxRemarks] ?? '').trim() : '';

    // 1. Travel dates
    let travelStartDate = '';
    let travelEndDate = '';
    if (idxTravelDate !== -1) {
      const range = parseTravelDateRange(rawTravelDate);
      if (range) {
        travelStartDate = range.start;
        travelEndDate = range.end;
      } else {
        errors.push(`Cannot parse DATE OF TRAVEL: "${rawTravelDate || '(blank)'}"`);
      }
    } else if (idxTravelStart !== -1 && idxTravelEnd !== -1) {
      const s = parseSingleDate(rowCells[idxTravelStart] ?? '');
      const e = parseSingleDate(rowCells[idxTravelEnd] ?? '');
      if (s && e && e >= s) {
        travelStartDate = s;
        travelEndDate = e;
      } else {
        errors.push('Cannot parse Travel Start/End dates');
      }
    }

    // 2. DATE column + SPLIT rule
    const hasSplitInDateCol = rawDate.toUpperCase().includes('SPLIT');
    let entryDate = '';
    if (hasSplitInDateCol) {
      entryDate = travelStartDate || getTodayISO();
      warnings.push('DATE column says "SPLIT" → Classification set to Split');
    } else if (!rawDate) {
      entryDate = travelStartDate || getTodayISO();
      warnings.push('Entry Date was blank; defaulted to travel start or today');
    } else {
      const parsedEntry = parseSingleDate(rawDate);
      if (parsedEntry) {
        entryDate = parsedEntry;
      } else {
        errors.push(`Cannot parse DATE: "${rawDate}"`);
        entryDate = getTodayISO();
      }
    }

    // 3. TO #
    const toNumber = normalizeToNumber(rawTo);
    if (!toNumber) {
      errors.push('Missing TO #');
    } else if (!isValidToNumber(toNumber)) {
      errors.push(`Invalid TO # format "${rawTo}" (expected YY-NNNN)`);
    }

    const toKey = toNumber.toUpperCase();
    const isDuplicateToNumber =
      Boolean(toNumber) && (existingToNumbers.has(toKey) || seenInCsv.has(toKey));
    if (isDuplicateToNumber) {
      warnings.push(`Duplicate TO # (${toNumber}) already exists`);
    }
    if (toNumber) seenInCsv.add(toKey);

    // 4. Name & Destination
    if (!rawName) errors.push('Missing NAME');
    if (!rawDest) errors.push('Missing DESTINATION');

    // 5. Classification
    let classification: Classification | undefined;
    if (hasSplitInDateCol) {
      classification = Classification.Split;
    } else if (idxClassification !== -1 && (rowCells[idxClassification] ?? '').trim()) {
      const cRaw = (rowCells[idxClassification] ?? '').trim().toLowerCase();
      if (cRaw === 'regular') classification = Classification.Regular;
      else if (cRaw === 'split') classification = Classification.Split;
      else if (cRaw === 'vista') classification = Classification.Vista;
      else errors.push(`Unknown classification: "${rowCells[idxClassification]}"`);
    } else {
      const checked: Classification[] = [];
      if (idxRegular !== -1 && isCheckboxChecked(rowCells[idxRegular])) {
        checked.push(Classification.Regular);
      }
      if (idxSplit !== -1 && isCheckboxChecked(rowCells[idxSplit])) {
        checked.push(Classification.Split);
      }
      if (idxVista !== -1 && isCheckboxChecked(rowCells[idxVista])) {
        checked.push(Classification.Vista);
      }

      if (checked.length === 1) {
        classification = checked[0];
      } else if (checked.length > 1) {
        errors.push(`Multiple classification boxes checked (${checked.join(', ')})`);
      } else {
        errors.push('No classification checked (Regular, Split, or Vista)');
      }
    }

    // 6. Status
    const statusParsed = parseStatusValue(rawStatus);
    if (statusParsed.unrecognized) {
      errors.push(`Unrecognized STATUS: "${rawStatus}"`);
    }

    rows.push({
      rowNumber: r + 1,
      raw,
      parsed: {
        toNumber,
        entryDate,
        name: rawName,
        travelStartDate,
        travelEndDate,
        destination: rawDest,
        classification,
        status: statusParsed.status,
        remarks: rawRemarks,
      },
      errors,
      warnings,
      isDuplicateToNumber,
    });
  }

  return { rows, missingRequiredColumns };
}

function escapeCsvCell(value: string): string {
  const s = value ?? '';
  if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportOrdersToCsv(orders: TravelOrder[], filename?: string): void {
  const headers = [
    'TO #',
    'Entry Date',
    'Name',
    'Travel Start Date',
    'Travel End Date',
    'Destination',
    'Classification',
    'Status',
    'Remarks',
  ];

  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...orders.map((order) =>
      [
        order.toNumber,
        order.entryDate,
        order.name,
        order.travelStartDate,
        order.travelEndDate,
        order.destination,
        order.classification,
        order.status,
        order.remarks,
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];

  const bom = '\uFEFF';
  const blob = new Blob([bom + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename ?? `travel-orders-${getTodayISO()}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
