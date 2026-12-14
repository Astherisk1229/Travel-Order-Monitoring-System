import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useDialogFocus } from './useDialogFocus';
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Upload, X } from 'lucide-react';
import {
  Classification,
  CsvParsedRow,
  OrderStatus,
  TravelOrder,
  TravelOrderInput,
} from '../types/travelOrder';
import { parseGoogleSheetCsv } from '../utils/csv';
import { formatTravelRange } from '../utils/dates';
import type { ImportProgress } from '../services/firestoreRepository';
import { Spinner } from './Loading';

interface CsvImportModalProps {
  isOpen: boolean;
  existingOrders: TravelOrder[];
  onClose: () => void;
  onImport: (
    rows: TravelOrderInput[],
    skippedCount: number,
    onProgress: (progress: ImportProgress) => void
  ) => Promise<void>;
}

const SAMPLE_SHEET_CSV = `DATE,TO #,NAME,DATE OF TRAVEL,DESTINATION,REGULAR,SPLIT,VISTA,STATUS,REMARKS
9/14/26,26-5342,Elena Mendoza,9/15-19/26,Cebu City,TRUE,FALSE,FALSE,Approved,Regional audit
SPLIT,26-5343,Marco Villanueva,9/29-10/2/26,Davao City,FALSE,FALSE,FALSE,Pending,Split order test
9/20/26,26-5344,Clarissa Bautista,10/5/26,Iloilo City,FALSE,FALSE,TRUE,Travelled,One-day meeting
bad-date,26-5345,Rafael Navarro,TBA,Baguio City,FALSE,FALSE,FALSE,Pending,Example unparseable row`;

export const CsvImportModal: React.FC<CsvImportModalProps> = ({
  isOpen,
  existingOrders,
  onClose,
  onImport,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [csvText, setCsvText] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileNote, setFileNote] = useState('');
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  // True from choosing a file until it has been read and checked.
  const [readingFile, setReadingFile] = useState(false);

  const panelRef = useRef<HTMLDivElement>(null);
  useDialogFocus(panelRef, isOpen);

  const resetState = () => {
    setReadingFile(false);
    setCsvText('');
    setFileName('');
    setFileNote('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleClose = () => {
    if (importing) return;
    resetState();
    onClose();
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) handleClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Closing or reloading the tab mid-import would stop it part way.
  useEffect(() => {
    if (!importing) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [importing]);

  const parseResult = useMemo(() => {
    if (!csvText.trim()) return null;
    return parseGoogleSheetCsv(csvText, existingOrders);
  }, [csvText, existingOrders]);

  const { validRows, flaggedRows } = useMemo(() => {
    if (!parseResult) return { validRows: [] as CsvParsedRow[], flaggedRows: [] as CsvParsedRow[] };
    const valid: CsvParsedRow[] = [];
    const flagged: CsvParsedRow[] = [];
    for (const row of parseResult.rows) {
      if (row.errors.length > 0) {
        flagged.push(row);
      } else if (row.isDuplicateToNumber) {
        // TO numbers must be unique, so duplicates are always skipped.
        flagged.push(row);
      } else {
        valid.push(row);
      }
    }
    return { validRows: valid, flaggedRows: flagged };
  }, [parseResult]);

  const hasFileErrors = Boolean(parseResult && parseResult.fileErrors.length > 0);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setFileNote('');
    setReadingFile(true);
    // Let "Reading file…" paint before the (synchronous) check of every row runs.
    const showText = (text: string, note?: string) => {
      window.setTimeout(() => {
        setCsvText(text);
        if (note) setFileNote(note);
        setReadingFile(false);
      }, 0);
    };
    const reader = new FileReader();
    reader.onerror = () => {
      setReadingFile(false);
      setFileNote('This file could not be read. Try choosing it again.');
    };
    reader.onload = () => {
      const text = String(reader.result ?? '');
      if (text.includes('\uFFFD')) {
        // Not UTF-8 (e.g. "CSV (Comma delimited)" from Excel on Windows):
        // read it again as Windows-1252 so names like "Peña" survive.
        const fallback = new FileReader();
        fallback.onload = () => {
          showText(
            String(fallback.result ?? ''),
            'This file was not saved as UTF-8, so it was read using the Windows character set. Check that names with ñ or accents look right below.'
          );
        };
        fallback.onerror = reader.onerror;
        fallback.readAsText(file, 'windows-1252');
        return;
      }
      showText(text, text.trim() ? undefined : 'This file is empty.');
    };
    reader.readAsText(file, 'utf-8');
    // Allow choosing the same file again later.
    e.target.value = '';
  };

  const handleConfirmImport = async () => {
    if (validRows.length === 0 || importing || hasFileErrors) return;
    setImporting(true);
    setProgress(null);
    try {
      const inputs: TravelOrderInput[] = validRows.map((r) => ({
        toNumber: r.parsed.toNumber!,
        entryDate: r.parsed.entryDate!,
        name: r.parsed.name!,
        travelStartDate: r.parsed.travelStartDate!,
        travelEndDate: r.parsed.travelEndDate!,
        destination: r.parsed.destination!,
        classification: r.parsed.classification as Classification,
        status: (r.parsed.status ?? OrderStatus.Pending) as OrderStatus,
        remarks: r.parsed.remarks ?? '',
      }));
      await onImport(inputs, flaggedRows.length, setProgress);
      resetState();
      onClose();
    } catch {
      // The error was already shown; keep the preview so the user can retry.
    } finally {
      setImporting(false);
      setProgress(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="csv-import-title"
    >
      <div ref={panelRef} className="bg-white border border-slate-200 rounded-2xl w-full max-w-4xl shadow-xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-[#2B4C7E]" />
            <h2 id="csv-import-title" className="text-lg font-bold text-slate-800">
              Import Google Sheet CSV
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={importing}
            aria-label="Close import dialog"
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto flex-1">
          <div className="bg-[#F6F7F9] border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="text-sm text-slate-600 space-y-1">
              <p className="font-semibold text-slate-800">
                Columns: DATE, TO #, NAME, DATE OF TRAVEL, DESTINATION, REGULAR, SPLIT, VISTA, STATUS
              </p>
              <p>
                Finds the header row even below a title, parses date ranges like <span className="font-mono text-slate-800">9/15-19/26</span>, reads <span className="font-mono text-slate-800">REGULAR</span>, <span className="font-mono text-slate-800">SPLIT</span> or <span className="font-mono text-slate-800">VISTA</span> in DATE as the classification, and flags rows that cannot be parsed.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-[#2B4C7E] rounded-xl hover:bg-[#223D66] whitespace-nowrap"
              >
                <Upload className="w-4 h-4" />
                {fileName ? `Selected: ${fileName}` : 'Choose CSV File'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setCsvText(SAMPLE_SHEET_CSV);
                  setFileName('sample-sheet.csv');
                  setFileNote('');
                }}
                className="min-h-[40px] px-3 py-2 text-sm font-semibold text-[#2B4C7E] hover:bg-[#EEF3FA] rounded-xl whitespace-nowrap"
              >
                Insert Sample CSV
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="csv-paste-area"
              className="block text-sm font-semibold text-slate-700 mb-1.5"
            >
              Or paste CSV text directly
            </label>
            <textarea
              id="csv-paste-area"
              rows={4}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder="Paste rows exported from Google Sheets..."
              className="w-full p-3.5 text-sm font-mono bg-[#FAFBFD] focus:bg-white border border-slate-200 rounded-xl text-slate-800 placeholder:text-slate-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2B4C7E]/30"
            />
          </div>

          {readingFile && (
            <div role="status" className="p-3.5 rounded-xl bg-[#EEF3FA] border border-[#D4E0F0] text-sm text-[#2B4C7E] font-semibold flex items-center gap-2">
              <Spinner />
              Reading {fileName || 'file'} and checking every row…
            </div>
          )}

          {fileNote && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900 font-medium">
              {fileNote}
            </div>
          )}

          {parseResult && (
            <div className="space-y-4">
              {parseResult.fileErrors.map((msg) => (
                <div
                  key={msg}
                  role="alert"
                  className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800 font-medium"
                >
                  {msg}
                </div>
              ))}
              {parseResult.missingRequiredColumns.length > 0 && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800 font-medium">
                  Missing expected columns: {parseResult.missingRequiredColumns.join(', ')}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-5 text-sm">
                  <span className="inline-flex items-center gap-1.5 text-emerald-800 font-semibold tabular-nums">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    Ready to import: {validRows.length}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-rose-800 font-semibold tabular-nums">
                    <AlertTriangle className="w-4 h-4 text-rose-600" />
                    Flagged / skipped: {flaggedRows.length}
                  </span>
                  {parseResult.blankRowsSkipped > 0 && (
                    <span className="text-slate-500 tabular-nums">
                      Unused TO # rows left out: {parseResult.blankRowsSkipped}
                    </span>
                  )}
                </div>

                <span className="text-xs text-slate-500">
                  Each TO # is imported once: the first good row keeps it, later rows are skipped.
                </span>
              </div>

              {flaggedRows.length > 0 && (
                <div className="border border-rose-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-2.5 bg-rose-50/70 border-b border-rose-200 text-sm font-bold text-rose-900">
                    Flagged Rows (Will Be Skipped)
                  </div>
                  <div className="overflow-x-auto max-h-44 overflow-y-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-rose-50/40 border-b border-rose-100 text-xs font-semibold text-rose-800">
                          <th className="py-2 px-3">Row</th>
                          <th className="py-2 px-3">TO #</th>
                          <th className="py-2 px-3">Name</th>
                          <th className="py-2 px-3">Issue</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-rose-100 bg-white">
                        {flaggedRows.map((r) => (
                          <tr key={r.rowNumber}>
                            <td className="py-2 px-3 font-mono tabular-nums text-slate-500">
                              #{r.rowNumber}
                            </td>
                            <td className="py-2 px-3 font-mono tabular-nums">
                              {r.parsed.toNumber || '—'}
                            </td>
                            <td className="py-2 px-3">{r.parsed.name || '—'}</td>
                            <td className="py-2 px-3 text-rose-700 font-medium">
                              {[
                                ...r.errors,
                                ...(r.isDuplicateToNumber
                                  ? r.warnings.filter((w) => w.startsWith('TO #'))
                                  : []),
                              ].join(' · ')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {validRows.length > 0 && (
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-2.5 bg-[#F8F9FB] border-b border-slate-200 text-sm font-bold text-slate-800">
                    Ready to Import ({validRows.length})
                  </div>
                  <div className="overflow-x-auto max-h-52 overflow-y-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-[#F8F9FB] border-b border-slate-200 text-xs font-semibold text-slate-500">
                          <th className="py-2 px-3">TO #</th>
                          <th className="py-2 px-3">Name</th>
                          <th className="py-2 px-3">Travel Dates</th>
                          <th className="py-2 px-3">Destination</th>
                          <th className="py-2 px-3">Class</th>
                          <th className="py-2 px-3">Status</th>
                          <th className="py-2 px-3">Notes</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {validRows.map((r) => (
                          <tr key={r.rowNumber}>
                            <td className="py-2 px-3 font-mono tabular-nums font-semibold">
                              {r.parsed.toNumber}
                            </td>
                            <td className="py-2 px-3 font-medium">{r.parsed.name}</td>
                            <td className="py-2 px-3 tabular-nums">
                              {formatTravelRange(r.parsed.travelStartDate!, r.parsed.travelEndDate!)}
                            </td>
                            <td className="py-2 px-3">{r.parsed.destination}</td>
                            <td className="py-2 px-3">{r.parsed.classification}</td>
                            <td className="py-2 px-3">{r.parsed.status}</td>
                            <td className="py-2 px-3 text-amber-800 text-xs">
                              {r.warnings.join(' · ')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {importing && <ImportProgressBar progress={progress} />}

        <div className="px-6 py-4 bg-[#F8F9FB] border-t border-slate-200 flex items-center justify-end gap-3 shrink-0">
          <button
            type="button"
            onClick={handleClose}
            disabled={importing}
            className="min-h-[40px] px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel Import
          </button>
          <button
            type="button"
            disabled={validRows.length === 0 || importing || hasFileErrors || readingFile}
            aria-busy={importing}
            onClick={() => void handleConfirmImport()}
            className="inline-flex items-center justify-center gap-2 min-h-[40px] px-5 py-2 text-sm font-semibold text-white bg-[#2B4C7E] rounded-xl hover:bg-[#223D66] disabled:opacity-50"
          >
            {importing && <Spinner />}
            {importing
              ? 'Importing…'
              : `Confirm & Import ${validRows.length} ${validRows.length === 1 ? 'Order' : 'Orders'}`}
          </button>
        </div>
      </div>
    </div>
  );
};

const STAGE_LABEL: Record<ImportProgress['stage'], string> = {
  checking: 'Checking TO numbers against the database',
  saving: 'Saving orders',
  finishing: 'Finishing up',
};

/** Progress of a running import, shown above the dialog's buttons. */
const ImportProgressBar: React.FC<{ progress: ImportProgress | null }> = ({ progress }) => {
  const stage = progress?.stage ?? 'checking';
  const done = progress?.done ?? 0;
  const total = progress?.total ?? 0;
  const pct = stage === 'finishing' ? 100 : total > 0 ? Math.round((done / total) * 100) : 0;
  return (
    <div
      role="status"
      aria-live="polite"
      className="px-6 py-3.5 border-t border-slate-200 bg-white space-y-2 shrink-0"
    >
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="inline-flex items-center gap-2 font-semibold text-slate-800">
          <Spinner />
          {STAGE_LABEL[stage]}
          <span className="text-slate-400 font-medium">
            (step {stage === 'checking' ? 1 : stage === 'saving' ? 2 : 3} of 3)
          </span>
        </span>
        {stage !== 'finishing' && total > 0 && (
          <span className="tabular-nums font-semibold text-slate-600">
            {done.toLocaleString()} / {total.toLocaleString()}
          </span>
        )}
      </div>
      <div
        className="h-2.5 rounded-full bg-slate-100 overflow-hidden"
        role="progressbar"
        aria-label={STAGE_LABEL[stage]}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <div
          className="h-full bg-[#2B4C7E] rounded-full transition-[width] duration-300 motion-reduce:transition-none"
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="text-xs text-slate-500">Keep this page open until the import finishes.</p>
    </div>
  );
};
