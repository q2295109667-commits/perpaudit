import type { NormalizedTrade, ParsedCsvResult } from '../types';
import {
  findHeader,
  normalizeFeeCost,
  normalizeHeader,
  normalizeSymbol,
  parseNumber,
  parseOptionalNumber,
  parseSide,
  parseTimestamp,
  type CsvTable,
} from './csv';

export function detectBybit(headers: string[]): boolean {
  const norms = new Set(headers.map(normalizeHeader));
  const hasContracts = norms.has('contracts') || norms.has('symbol');
  const hasBybitPnl =
    norms.has('closed p l') ||
    norms.has('closed pnl') ||
    norms.has('exec p l') ||
    norms.has('exec pnl');
  const hasBybitFeeOrPx =
    norms.has('open fee') ||
    norms.has('close fee') ||
    norms.has('avg entry price') ||
    norms.has('avg exit price') ||
    norms.has('order qty');
  return hasContracts && (hasBybitPnl || (norms.has('open fee') && norms.has('close fee')) || hasBybitFeeOrPx);
}

export function parseBybit(table: CsvTable): ParsedCsvResult {
  const { headers, rows } = table;
  const warnings: string[] = [];

  const symCol = findHeader(headers, ['Contracts', 'Symbol', 'Contract', 'Pair']);
  const sideCol = findHeader(headers, ['Side', 'Direction', 'Position Side']);
  const openTimeCol = findHeader(headers, ['Created Time', 'Create Time', 'Open Time', 'Trade Time']);
  const closeTimeCol = findHeader(headers, ['Update Time', 'Updated Time', 'Close Time', 'Created Time', 'Time']);
  const pnlCol = findHeader(headers, ['Closed P&L', 'Closed PnL', 'Exec P&L', 'Exec PnL', 'Realized PnL', 'PnL']);
  const openFeeCol = findHeader(headers, ['Open Fee']);
  const closeFeeCol = findHeader(headers, ['Close Fee']);
  const feeCol = findHeader(headers, ['Fee', 'Trading Fee', 'Total Fee', 'Exec Fee']);
  const qtyCol = findHeader(headers, ['Qty', 'Order Qty', 'Closed Qty', 'Quantity', 'Size']);
  const entryPxCol = findHeader(headers, ['Avg. Entry Price', 'Avg Entry Price', 'Entry Price', 'Open Price']);
  const exitPxCol = findHeader(headers, ['Avg. Exit Price', 'Avg Exit Price', 'Exit Price', 'Close Price']);

  const trades: NormalizedTrade[] = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const symbolRaw = symCol ? r[symCol] : '';
    if (!symbolRaw) continue;

    const pnlUsd = pnlCol ? parseNumber(r[pnlCol]) : 0;

    let feesUsd = 0;
    if (openFeeCol || closeFeeCol) {
      feesUsd =
        normalizeFeeCost(openFeeCol ? parseNumber(r[openFeeCol]) : 0) +
        normalizeFeeCost(closeFeeCol ? parseNumber(r[closeFeeCol]) : 0);
    } else if (feeCol) {
      feesUsd = normalizeFeeCost(parseNumber(r[feeCol]));
    }

    const entryPrice = entryPxCol ? parseOptionalNumber(r[entryPxCol]) : undefined;
    const exitPrice = exitPxCol ? parseOptionalNumber(r[exitPxCol]) : undefined;
    const rawQty = qtyCol ? Math.abs(parseNumber(r[qtyCol])) : 0;
    const refPx = exitPrice ?? entryPrice ?? 0;
    const qtyOrNotional = refPx > 0 && rawQty > 0 ? rawQty * refPx : rawQty;

    const exitTime = parseTimestamp(closeTimeCol ? r[closeTimeCol] : undefined, Date.now());
    const entryTime = parseTimestamp(openTimeCol ? r[openTimeCol] : undefined, exitTime);

    // Bybit Closed P&L reports the closing order side: "Sell" closed a Long, "Buy" closed a Short.
    const rawSide = sideCol ? (r[sideCol] || '').toLowerCase().trim() : '';
    let side = parseSide(rawSide, 'long');
    if (rawSide === 'sell') side = 'long';
    else if (rawSide === 'buy') side = 'short';

    trades.push({
      id: `bybit-${i + 1}`,
      symbol: normalizeSymbol(symbolRaw),
      side,
      entryTime: Math.min(entryTime, exitTime),
      exitTime: Math.max(entryTime, exitTime),
      pnlUsd,
      feesUsd,
      qtyOrNotional,
      ...(entryPrice !== undefined ? { entryPrice } : {}),
      ...(exitPrice !== undefined ? { exitPrice } : {}),
    });
  }

  if (trades.length === 0) {
    warnings.push('Detected Bybit header format, but no valid closed P&L rows could be parsed.');
  }

  return {
    exchange: 'bybit',
    detectedLabel: 'Bybit Closed P&L',
    trades,
    headers,
    sampleRows: rows.slice(0, 5),
    warnings,
    requiresMapping: trades.length === 0,
  };
}
