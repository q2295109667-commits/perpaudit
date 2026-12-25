import type { ParsedCsvResult } from '../types';
import { parseCsvTable } from './csv';
import { detectOkx, parseOkx } from './okx';
import { detectBinance, parseBinance } from './binance';
import { detectBybit, parseBybit } from './bybit';
import { detectHyperliquid, parseHyperliquid } from './hyperliquid';
import { detectTradingView, parseTradingView } from './tradingview';
import { parseGeneric } from './generic';

export { parseCsvRows, parseCsvTable } from './csv';
export { parseWithColumnMapping, inferColumnMapping } from './generic';

/**
 * Auto-detect exchange CSV format and normalize into `NormalizedTrade[]`.
 * Gracefully handles empty/malformed CSVs with `requiresMapping: true`.
 */
export function parseTradesCsv(rawCsv: string): ParsedCsvResult {
  const table = parseCsvTable(rawCsv);

  if (table.headers.length === 0 || table.rows.length === 0) {
    return {
      exchange: 'generic',
      detectedLabel: 'Empty CSV',
      trades: [],
      headers: table.headers,
      sampleRows: [],
      warnings: ['CSV file is empty or contains no data rows.'],
      requiresMapping: true,
    };
  }

  let result: ParsedCsvResult;

  if (detectTradingView(table.headers)) {
    result = parseTradingView(table);
  } else if (detectHyperliquid(table.headers)) {
    result = parseHyperliquid(table);
  } else if (detectOkx(table.headers)) {
    result = parseOkx(table);
  } else if (detectBybit(table.headers)) {
    result = parseBybit(table);
  } else if (detectBinance(table.headers)) {
    result = parseBinance(table);
  } else {
    result = parseGeneric(table);
  }

  // Keep trades chronologically sorted by exitTime for downstream math
  if (result.trades.length > 1) {
    result.trades.sort((a, b) => a.exitTime - b.exitTime || a.entryTime - b.entryTime);
  }

  return result;
}
