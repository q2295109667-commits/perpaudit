import React, { useEffect, useState } from 'react';
import { Columns3, X } from 'lucide-react';
import type { ColumnMapping } from '../engine/types';

interface ColumnMapperModalProps {
  open: boolean;
  headers: string[];
  sampleRows: Record<string, string>[];
  fileName: string;
  initialWarnings?: string[];
  onClose: () => void;
  onApply: (mapping: ColumnMapping) => void;
}

const NONE = '';

function guessHeader(headers: string[], patterns: RegExp[]): string {
  for (const pat of patterns) {
    const match = headers.find((h) => pat.test(h));
    if (match) return match;
  }
  return NONE;
}

export const ColumnMapperModal: React.FC<ColumnMapperModalProps> = ({
  open,
  headers,
  sampleRows,
  fileName,
  initialWarnings = [],
  onClose,
  onApply,
}) => {
  const [mapping, setMapping] = useState<ColumnMapping>({
    symbol: '',
    pnlUsd: '',
  });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setMapping({
      symbol: guessHeader(headers, [/symbol|instrument|contract|pair|coin|market/i]) || headers[0] || '',
      side: guessHeader(headers, [/^side$|pos.*side|direction|^dir$|type/i]) || undefined,
      entryTime: guessHeader(headers, [/open.*time|entry.*time|created/i]) || undefined,
      exitTime: guessHeader(headers, [/close.*time|exit.*time|update.*time|^time$|date/i]) || undefined,
      pnlUsd: guessHeader(headers, [/realized.*p|closed.*p|net.*p|pnl|profit/i]) || '',
      feesUsd: guessHeader(headers, [/fee|commission/i]) || undefined,
      qtyOrNotional: guessHeader(headers, [/notional|ntl|quote.*q|size|qty|vol|contracts/i]) || undefined,
      entryPrice: guessHeader(headers, [/entry.*price|open.*price|avg.*entry/i]) || undefined,
      exitPrice: guessHeader(headers, [/exit.*price|close.*price|avg.*exit/i]) || undefined,
      fundingUsd: guessHeader(headers, [/funding/i]) || undefined,
      rMultiple: guessHeader(headers, [/r.?mult|^r$/i]) || undefined,
    });
    setError(null);
  }, [open, headers]);

  if (!open) return null;

  const fields: Array<{
    key: keyof ColumnMapping;
    label: string;
    required?: boolean;
    hint: string;
  }> = [
    { key: 'symbol', label: 'Symbol / Contract', required: true, hint: 'e.g. BTCUSDT' },
    { key: 'pnlUsd', label: 'Realized PnL (USD)', required: true, hint: 'Net or gross profit' },
    { key: 'side', label: 'Side / Direction', hint: 'long / short / buy / sell' },
    { key: 'entryTime', label: 'Entry Time', hint: 'Timestamp or ISO date' },
    { key: 'exitTime', label: 'Exit Time', hint: 'Timestamp or ISO date' },
    { key: 'feesUsd', label: 'Fees / Commission', hint: 'USD fee amount' },
    { key: 'qtyOrNotional', label: 'Qty / Notional (USD)', hint: 'Used for slippage stress' },
    { key: 'fundingUsd', label: 'Funding Fee (USD)', hint: 'Optional carry drag' },
    { key: 'rMultiple', label: 'R-Multiple', hint: 'Optional risk unit' },
  ];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mapping.symbol || !mapping.pnlUsd) {
      setError('Symbol and Realized PnL columns are required.');
      return;
    }
    onApply(mapping);
  };

  const previewRows = sampleRows.slice(0, 5);
  const selectedCols = Array.from(
    new Set(
      [
        mapping.symbol,
        mapping.side,
        mapping.exitTime || mapping.entryTime,
        mapping.pnlUsd,
        mapping.feesUsd,
        mapping.qtyOrNotional,
      ].filter((x): x is string => Boolean(x)),
    ),
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
              <Columns3 className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">Map CSV Columns</h2>
              <p className="font-mono text-[11px] text-slate-400">{fileName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Close column mapper"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-6 py-5">
          {initialWarnings.length > 0 && (
            <div className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200">
              {initialWarnings[0]}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {fields.map((field) => (
              <label key={field.key} className="block">
                <span className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-300">
                  <span>
                    {field.label}
                    {field.required && <span className="ml-1 text-rose-400">*</span>}
                  </span>
                </span>
                <select
                  value={mapping[field.key] ?? NONE}
                  onChange={(e) => {
                    const val = e.target.value;
                    setMapping((prev) => ({
                      ...prev,
                      [field.key]: val === NONE ? undefined : val,
                    }));
                    setError(null);
                  }}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
                >
                  <option value={NONE}>{field.required ? 'Select column…' : '— Skip —'}</option>
                  {headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
                <span className="mt-0.5 block text-[10px] text-slate-500">{field.hint}</span>
              </label>
            ))}
          </div>

          {error && (
            <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          {/* Live preview table */}
          {previewRows.length > 0 && selectedCols.length > 0 && (
            <div className="mt-5">
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Sample Rows Preview ({previewRows.length})
              </div>
              <div className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950">
                <table className="w-full text-left text-[11px]">
                  <thead className="border-b border-slate-800 bg-slate-900/80 text-slate-400">
                    <tr>
                      {selectedCols.map((col) => (
                        <th key={col} className="whitespace-nowrap px-3 py-2 font-medium">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-mono text-slate-300">
                    {previewRows.map((row, idx) => (
                      <tr key={idx}>
                        {selectedCols.map((col) => (
                          <td key={col} className="max-w-[180px] truncate whitespace-nowrap px-3 py-1.5">
                            {row[col] ?? '—'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="mt-6 flex items-center justify-end gap-2.5 border-t border-slate-800 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
            >
              Apply Column Mapping
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
