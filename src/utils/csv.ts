import { MAX_DESTINATIONS, countDestinations, joinDestinations } from './destinationList';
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
export interface CsvMatrixResult {
  rows: string[][];
  /** 1-based line in the file where each row starts (parallel to rows). */
  lineNumbers: number[];
  /** 1-based line where a quote was opened and never closed, if any. */
  unclosedQuoteLine: number | null;
}

export function parseCsvMatrix(text: string): string[][] {
  return parseCsvMatrixDetailed(text).rows;
}

export function parseCsvMatrixDetailed(text: string): CsvMatrixResult {
  const cleaned = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  const rowLines: number[] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;
  let line = 1;
  let rowStartLine = 1;
  let quoteStartLine = 1;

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
        if (ch === '\n' || (ch === '\r' && next !== '\n')) line++;
        currentCell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
        quoteStartLine = line;
      } else if (ch === ',') {
        currentRow.push(currentCell.trim());
        currentCell = '';
      } else if (ch === '\r' && next === '\n') {
        currentRow.push(currentCell.trim());
        rows.push(currentRow);
        rowLines.push(rowStartLine);
        currentRow = [];
        currentCell = '';
        i++;
        line++;
        rowStartLine = line;
      } else if (ch === '\n' || ch === '\r') {
        currentRow.push(currentCell.trim());
        rows.push(currentRow);
        rowLines.push(rowStartLine);
        currentRow = [];
        currentCell = '';
        line++;
        rowStartLine = line;
      } else {
        currentCell += ch;
      }
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    rows.push(currentRow);
    rowLines.push(rowStartLine);
  }

  const keptRows: string[][] = [];
  const keptLines: number[] = [];
  rows.forEach((row, idx) => {
    if (row.some((cell) => cell !== '')) {
      keptRows.push(row);
      keptLines.push(rowLines[idx]);
    }
  });

  return {
    rows: keptRows,
    lineNumbers: keptLines,
    unclosedQuoteLine: inQuotes ? quoteStartLine : null,
  };
}

export function parseSingleDate(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;

  // ISO: YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = s.match(/^(\d{4})([-/])(\d{1,2})\2(\d{1,2})$/);
  if (isoMatch) {
    return toISODate(Number(isoMatch[1]), Number(isoMatch[3]), Number(isoMatch[4]));
  }

  // US style: M/D/YY or M/D/YYYY (also M-D-YY)
  const usMatch = s.match(/^(\d{1,2})([/-])(\d{1,2})\2(\d{2}|\d{4})$/);
  if (usMatch) {
    return toISODate(expandYear(usMatch[4]), Number(usMatch[1]), Number(usMatch[3]));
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
    .replace(/\s+to\s+/i, ' - ')
    // Typing slips that leave the meaning clear: "1/12-16//26", "3/5--6/26",
    // "10/ 20-24/26", "6/15 /26".
    .replace(/\/{2,}/g, '/')
    .replace(/-{2,}/g, '-')
    .replace(/\s*\/\s*/g, '/');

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
  //    (e.g. "2026-12-28 - 2027-01-02": the first '-' is inside a date)
  for (let i = normalized.indexOf('-'); i !== -1; i = normalized.indexOf('-', i + 1)) {
    const left = parseSingleDate(normalized.slice(0, i));
    const right = parseSingleDate(normalized.slice(i + 1));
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

function classificationFromWord(raw: string): Classification | undefined {
  const w = raw.trim().toLowerCase();
  if (w === 'regular') return Classification.Regular;
  if (w === 'split') return Classification.Split;
  if (w === 'vista') return Classification.Vista;
  return undefined;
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

const TO_HEADERS = ['TO #', 'TO#', 'TO NUMBER', 'TO NO', 'TO NO.', 'TO'];
const NAME_HEADERS = ['NAME', 'TRAVELLER', 'TRAVELER', 'EMPLOYEE'];
/** How many lines from the top to search for the header row. */
const HEADER_SEARCH_LINES = 20;

function isHeaderLike(cells: string[]): boolean {
  return findColumnIndex(cells, TO_HEADERS) !== -1 && findColumnIndex(cells, NAME_HEADERS) !== -1;
}

function findHeaderRow(matrix: string[][]): number {
  const limit = Math.min(matrix.length, HEADER_SEARCH_LINES);
  for (let r = 0; r < limit; r++) {
    if (isHeaderLike(matrix[r])) return r;
  }
  return 0;
}

export function parseGoogleSheetCsv(
  csvText: string,
  existingOrders: TravelOrder[]
): {
  rows: CsvParsedRow[];
  missingRequiredColumns: string[];
  fileErrors: string[];
  /** Pre-numbered template rows (TO # only, no name/date/destination), left out quietly. */
  blankRowsSkipped: number;
} {
  const detailed = parseCsvMatrixDetailed(csvText);
  const matrix = detailed.rows;
  const fileErrors: string[] = [];
  if (detailed.unclosedQuoteLine !== null) {
    fileErrors.push(
      `Line ${detailed.unclosedQuoteLine} opens a quote (") that is never closed, so everything after it was read as one cell. Fix that line and load the file again.`
    );
  }
  if (csvText.includes('\uFFFD')) {
    fileErrors.push(
      'Some characters could not be read (shown as \uFFFD). Save the sheet as "CSV UTF-8" and load it again.'
    );
  }
  if (matrix.length === 0) {
    return { rows: [], missingRequiredColumns: ['Empty CSV file'], fileErrors, blankRowsSkipped: 0 };
  }

  // Sheets often have a title row (office name, "TRAVEL ORDERS 2026") above the
  // real header, so look for the first line that names both TO # and NAME.
  const headerRow = findHeaderRow(matrix);
  const headers = matrix[headerRow];
  const idxDate = findColumnIndex(headers, ['DATE', 'ENTRY DATE']);
  const idxTo = findColumnIndex(headers, TO_HEADERS);
  const idxName = findColumnIndex(headers, NAME_HEADERS);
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
  let blankRowsSkipped = 0;

  for (let r = headerRow + 1; r < matrix.length; r++) {
    const rowCells = matrix[r];
    // A repeated header line (e.g. one per month block) is not an order.
    if (r !== headerRow && isHeaderLike(rowCells)) continue;
    const raw: Record<string, string> = {};
    headers.forEach((h, i) => {
      raw[h || `Col ${i + 1}`] = rowCells[i] ?? '';
    });

    const errors: string[] = [];
    const warnings: string[] = [];

    const rawDate = idxDate !== -1 ? (rowCells[idxDate] ?? '').trim() : '';
    const rawTo = idxTo !== -1 ? (rowCells[idxTo] ?? '').trim() : '';
    const rawName = unguardCell(idxName !== -1 ? (rowCells[idxName] ?? '').trim() : '');
    const rawTravelDate = idxTravelDate !== -1 ? (rowCells[idxTravelDate] ?? '').trim() : '';
    // Several places in one cell are separated by ";" ("Koronadal City; Lake Sebu").
    const rawDest = joinDestinations([
      unguardCell(idxDest !== -1 ? (rowCells[idxDest] ?? '').trim() : ''),
    ]);
    const rawStatus = idxStatus !== -1 ? (rowCells[idxStatus] ?? '').trim() : '';
    const rawRemarks = unguardCell(idxRemarks !== -1 ? (rowCells[idxRemarks] ?? '').trim() : '');

    // Sheets are often pre-filled with TO numbers (and unticked checkboxes)
    // far ahead of use. A row with no name, travel date or destination is
    // an unused slot, not an order: count it and move on.
    const rawStart = idxTravelStart !== -1 ? (rowCells[idxTravelStart] ?? '').trim() : '';
    if (!rawName && !rawTravelDate && !rawStart && !rawDest) {
      blankRowsSkipped++;
      continue;
    }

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

    // 2. DATE column. Offices often write the order type (REGULAR, SPLIT,
    //    VISTA) there instead of a date; that word is the classification.
    const dateColClass = classificationFromWord(rawDate);
    let entryDate = '';
    if (dateColClass) {
      entryDate = travelStartDate || getTodayISO();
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

    // 4. Name & Destination
    if (!rawName) errors.push('Missing NAME');
    if (!rawDest) errors.push('Missing DESTINATION');
    else if (countDestinations(rawDest) > MAX_DESTINATIONS) {
      errors.push(`More than ${MAX_DESTINATIONS} destinations in DESTINATION`);
    }

    // 5. Classification
    let classification: Classification | undefined;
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
    if (dateColClass) {
      classification = dateColClass;
      if (checked.length > 0 && !(checked.length === 1 && checked[0] === dateColClass)) {
        errors.push(
          `DATE column says ${dateColClass} but the ticked box says ${checked.join(', ')}`
        );
      }
    } else if (idxClassification !== -1 && (rowCells[idxClassification] ?? '').trim()) {
      const cRaw = (rowCells[idxClassification] ?? '').trim().toLowerCase();
      if (cRaw === 'regular') classification = Classification.Regular;
      else if (cRaw === 'split') classification = Classification.Split;
      else if (cRaw === 'vista') classification = Classification.Vista;
      else errors.push(`Unknown classification: "${rowCells[idxClassification]}"`);
    } else {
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
    // Sheets rarely track status. A blank status on a trip that has already
    // ended means it happened, so it comes in as Travelled; trips that end
    // today or later stay Pending.
    if (!rawStatus.trim() && travelEndDate && travelEndDate < getTodayISO()) {
      statusParsed.status = OrderStatus.Travelled;
    }
    if (rawStatus.trim().toLowerCase() === 'duplicate') {
      errors.push('Marked "Duplicate" in the sheet');
    } else if (statusParsed.unrecognized) {
      errors.push(`Unrecognized STATUS: "${rawStatus}"`);
    }

    // 7. TO # must be unique. The first importable row with a number keeps
    //    it; a row that is skipped anyway does not block a later good row.
    const toKey = toNumber.toUpperCase();
    const isDuplicateToNumber =
      Boolean(toNumber) && (existingToNumbers.has(toKey) || seenInCsv.has(toKey));
    if (isDuplicateToNumber) {
      warnings.push(
        existingToNumbers.has(toKey)
          ? `TO # ${toNumber} already exists in the database`
          : `TO # ${toNumber} appears more than once in this file`
      );
    }
    if (toNumber && errors.length === 0) seenInCsv.add(toKey);

    rows.push({
      rowNumber: detailed.lineNumbers[r] ?? r + 1,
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

  return { rows, missingRequiredColumns, fileErrors, blankRowsSkipped };
}

/** Cells starting with these are treated as formulas by Excel/Sheets. */
const FORMULA_TRIGGER = /^[=+\-@\t\r]/;

/** Removes the apostrophe that guardFormula() adds, so exports re-import cleanly. */
export function unguardCell(value: string): string {
  return value.startsWith("'") && FORMULA_TRIGGER.test(value.slice(1)) ? value.slice(1) : value;
}

function guardFormula(value: string): string {
  return FORMULA_TRIGGER.test(value) ? `'${value}` : value;
}

export function escapeCsvCell(value: string): string {
  const s = guardFormula(value ?? '');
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
