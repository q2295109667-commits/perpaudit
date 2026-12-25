import type { ColumnMapping, NormalizedTrade, ParsedCsvResult } from '../types';
import {
  findHeader,
  normalizeFeeCost,
  normalizeSymbol,
  parseCsvTable,
  parseNumber,
  parseOptionalNumber,
  parseSide,
  parseTimestamp,
  type CsvTable,
} from './csv';

const SYMBOL_ALIASES = ['symbol', 'instrument', 'contract', 'contracts', 'pair', 'coin', 'ticker', 'asset', 'market'];
const SIDE_ALIASES = ['side', 'position side', 'posside', 'direction', 'dir', 'type', 'long/short'];
const ENTRY_TIME_ALIASES = ['entry time', 'open time', 'entry date', 'created time', 'start time', 'entry_time'];
const EXIT_TIME_ALIASES = ['exit time', 'close time', 'exit date', 'update time', 'date/time', 'timestamp', 'time', 'date', 'exit_time'];
const PNL_ALIASES = ['pnl', 'pnl_usd', 'pnl usd', 'realized pnl', 'realized profit', 'net pnl', 'net p&l', 'closed pnl', 'closed p&l', 'profit', 'return usd', 'net profit'];
const FEES_ALIASES = ['fees', 'fee', 'fees_usd', 'commission', 'trading fee', 'total fee', 'cost'];
const QTY_ALIASES = ['notional', 'qtyornotional', 'quote quantity', 'value', 'size', 'qty', 'quantity', 'volume', 'vol', 'amount', 'contracts'];
const ENTRY_PX_ALIASES = ['entry price', 'open price', 'avg entry price', 'open avg price', 'entry_price'];
const EXIT_PX_ALIASES = ['exit price', 'close price', 'avg exit price', 'close avg price', 'price', 'exit_price'];
const FUNDING_ALIASES = ['funding', 'funding fee', 'funding_usd', 'funding usd'];
const R_ALIASES = ['r', 'r multiple', 'r_multiple', 'rmultiple', 'r-multiple'];

export function inferColumnMapping(headers: string[]): ColumnMapping | null {
  const pnlUsd = findHeader(headers, PNL_ALIASES);
  if (!pnlUsd) return null;

  const symbol = findHeader(headers, SYMBOL_ALIASES) ?? '';
  const side = findHeader(headers, SIDE_ALIASES);
  const entryTime = findHeader(headers, ENTRY_TIME_ALIASES);
  const exitTime = findHeader(headers, EXIT_TIME_ALIASES);
  const feesUsd = findHeader(headers, FEES_ALIASES);
  const qtyOrNotional = findHeader(headers, QTY_ALIASES);
  const entryPrice = findHeader(headers, ENTRY_PX_ALIASES);
  const exitPrice = findHeader(headers, EXIT_PX_ALIASES);
  const fundingUsd = findHeader(headers, FUNDING_ALIASES);
  const rMultiple = findHeader(headers, R_ALIASES);

  return {
    symbol,
    pnlUsd,
    ...(side ? { side } : {}),
    ...(entryTime ? { entryTime } : {}),
    ...(exitTime ? { exitTime } : {}),
    ...(feesUsd ? { feesUsd } : {}),
    ...(qtyOrNotional ? { qtyOrNotional } : {}),
    ...(entryPrice ? { entryPrice } : {}),
    ...(exitPrice ? { exitPrice } : {}),
    ...(fundingUsd ? { fundingUsd } : {}),
    ...(rMultiple ? { rMultiple } : {}),
  };
}

export function applyColumnMapping(
  table: CsvTable,
  mapping: ColumnMapping,
  exchangeLabel = 'Generic CSV',
): ParsedCsvResult {
  const { headers, rows } = table;
  const warnings: string[] = [];

  if (!mapping.pnlUsd || !headers.includes(mapping.pnlUsd)) {
    return {
      exchange: 'generic',
      detectedLabel: exchangeLabel,
      trades: [],
      headers,
      sampleRows: rows.slice(0, 5),
      warnings: ['Please map the PnL column before importing trades.'],
      requiresMapping: true,
    };
  }

  const trades: NormalizedTrade[] = [];
  const baseTs = Date.UTC(2026, 0, 1);

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const symRaw = mapping.symbol && headers.includes(mapping.symbol) ? r[mapping.symbol] : 'PERP';
    const pnlStr = r[mapping.pnlUsd];
    if (pnlStr === undefined || pnlStr.trim() === '') continue;

    const pnlUsd = parseNumber(pnlStr);
    const feesUsd =
      mapping.feesUsd && headers.includes(mapping.feesUsd)
        ? normalizeFeeCost(parseNumber(r[mapping.feesUsd]))
        : 0;
    const fundingUsd =
      mapping.fundingUsd && headers.includes(mapping.fundingUsd)
        ? parseOptionalNumber(r[mapping.fundingUsd])
        : undefined;
    const entryPrice =
      mapping.entryPrice && headers.includes(mapping.entryPrice)
        ? parseOptionalNumber(r[mapping.entryPrice])
        : undefined;
    const exitPrice =
      mapping.exitPrice && headers.includes(mapping.exitPrice)
        ? parseOptionalNumber(r[mapping.exitPrice])
        : undefined;
    const rMultiple =
      mapping.rMultiple && headers.includes(mapping.rMultiple)
        ? parseOptionalNumber(r[mapping.rMultiple])
        : undefined;

    let qtyOrNotional = 0;
    if (mapping.qtyOrNotional && headers.includes(mapping.qtyOrNotional)) {
      const rawVal = Math.abs(parseNumber(r[mapping.qtyOrNotional]));
      // If header clearly says qty/size/contracts (not notional/value/quote) and we have price, convert to notional
      const hLower = mapping.qtyOrNotional.toLowerCase();
      const looksLikeNotional =
        hLower.includes('notional') ||
        hLower.includes('value') ||
        hLower.includes('quote') ||
        hLower.includes('usd');
      const refPx = exitPrice ?? entryPrice ?? 0;
      qtyOrNotional = !looksLikeNotional && refPx > 0 ? rawVal * refPx : rawVal;
    }

    const fallbackTime = baseTs + i * 3_600_000;
    const exitTime =
      mapping.exitTime && headers.includes(mapping.exitTime)
        ? parseTimestamp(r[mapping.exitTime], fallbackTime)
        : fallbackTime;
    const entryTime =
      mapping.entryTime && headers.includes(mapping.entryTime)
        ? parseTimestamp(r[mapping.entryTime], exitTime)
        : exitTime;

    const side =
      mapping.side && headers.includes(mapping.side)
        ? parseSide(r[mapping.side], 'long')
        : 'long';

    trades.push({
      id: `generic-${i + 1}`,
      symbol: normalizeSymbol(symRaw || 'PERP'),
      side,
      entryTime: Math.min(entryTime, exitTime),
      exitTime: Math.max(entryTime, exitTime),
      pnlUsd,
      feesUsd,
      qtyOrNotional,
      ...(entryPrice !== undefined ? { entryPrice } : {}),
      ...(exitPrice !== undefined ? { exitPrice } : {}),
      ...(fundingUsd !== undefined ? { fundingUsd } : {}),
      ...(rMultiple !== undefined ? { rMultiple } : {}),
    });
  }

  if (trades.length === 0) {
    warnings.push('No valid trade rows matched the selected column mapping.');
  }

  return {
    exchange: 'generic',
    detectedLabel: exchangeLabel,
    trades,
    headers,
    sampleRows: rows.slice(0, 5),
    warnings,
    requiresMapping: trades.length === 0,
  };
}

export function parseGeneric(table: CsvTable): ParsedCsvResult {
  const { headers, rows } = table;
  const mapping = inferColumnMapping(headers);
  if (!mapping) {
    return {
      exchange: 'generic',
      detectedLabel: 'Unrecognized CSV Format',
      trades: [],
      headers,
      sampleRows: rows.slice(0, 5),
      warnings: ['Could not auto-detect a PnL column. Please map columns manually.'],
      requiresMapping: true,
    };
  }
  return applyColumnMapping(table, mapping, 'Generic CSV');
}

export function parseWithColumnMapping(
  rawCsv: string,
  mapping: ColumnMapping,
): ParsedCsvResult {
  const table = parseCsvTable(rawCsv);
  if (table.headers.length === 0 || table.rows.length === 0) {
    return {
      exchange: 'generic',
      detectedLabel: 'Empty CSV',
      trades: [],
      headers: table.headers,
      sampleRows: [],
      warnings: ['CSV file appears to be empty or has no data rows.'],
      requiresMapping: true,
    };
  }
  return applyColumnMapping(table, mapping, 'Mapped CSV');
}
