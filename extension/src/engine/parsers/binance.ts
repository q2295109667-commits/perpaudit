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

export function detectBinance(headers: string[]): boolean {
  const norms = new Set(headers.map(normalizeHeader));
  const hasRealized = norms.has('realized profit') || norms.has('realized pnl');
  const hasBinanceCols =
    norms.has('quote quantity') ||
    norms.has('commission') ||
    norms.has('commission asset') ||
    norms.has('position side') ||
    norms.has('buyer') ||
    norms.has('maker');
  return norms.has('symbol') && (hasRealized || (norms.has('commission') && hasBinanceCols));
}

export function parseBinance(table: CsvTable): ParsedCsvResult {
  const { headers, rows } = table;
  const warnings: string[] = [];

  const symCol = findHeader(headers, ['Symbol', 'Pair', 'Contract']);
  const posSideCol = findHeader(headers, ['Position Side', 'Pos Side']);
  const sideCol = findHeader(headers, ['Side', 'Direction']);
  const timeCol = findHeader(headers, ['Time', 'Date(UTC)', 'Close Time', 'Updated Time']);
  const openTimeCol = findHeader(headers, ['Open Time', 'Created Time']);
  const pnlCol = findHeader(headers, ['Realized Profit', 'Realized PnL', 'PNL', 'Profit']);
  const feeCol = findHeader(headers, ['Commission', 'Fee', 'Trading Fee']);
  const quoteQtyCol = findHeader(headers, ['Quote Quantity', 'Quote Qty', 'Notional', 'Total']);
  const qtyCol = findHeader(headers, ['Quantity', 'Qty', 'Size', 'Amount', 'Executed']);
  const priceCol = findHeader(headers, ['Price', 'Avg Price', 'Close Price', 'Exit Price']);
  const entryPxCol = findHeader(headers, ['Entry Price', 'Open Price']);

  const trades: NormalizedTrade[] = [];
  let skippedZeroFills = 0;

  // Check whether file mixes opening fills (Realized Profit = 0) with closing fills
  const hasNonZeroPnl = rows.some((r) => pnlCol && Math.abs(parseNumber(r[pnlCol])) > 0);

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const symbolRaw = symCol ? r[symCol] : '';
    if (!symbolRaw) continue;

    const pnlUsd = pnlCol ? parseNumber(r[pnlCol]) : 0;
    if (hasNonZeroPnl && pnlUsd === 0 && !openTimeCol) {
      // Skip pure entry fills in raw Binance Trade History exports
      skippedZeroFills++;
      continue;
    }

    const feesUsd = normalizeFeeCost(feeCol ? parseNumber(r[feeCol]) : 0);
    const price = priceCol ? parseOptionalNumber(r[priceCol]) : undefined;
    const entryPrice = entryPxCol ? parseOptionalNumber(r[entryPxCol]) : undefined;

    let qtyOrNotional = 0;
    if (quoteQtyCol) {
      qtyOrNotional = Math.abs(parseNumber(r[quoteQtyCol]));
    }
    if (qtyOrNotional === 0 && qtyCol) {
      const qty = Math.abs(parseNumber(r[qtyCol]));
      qtyOrNotional = price && price > 0 ? qty * price : qty;
    }

    const exitTime = parseTimestamp(timeCol ? r[timeCol] : undefined, Date.now());
    const entryTime = parseTimestamp(openTimeCol ? r[openTimeCol] : undefined, exitTime);

    // Position Side (BOTH/LONG/SHORT) is preferred if explicit; otherwise derive from Side.
    const posSideRaw = posSideCol ? (r[posSideCol] || '').toUpperCase().trim() : '';
    let side = parseSide(sideCol ? r[sideCol] : undefined, 'long');
    if (posSideRaw === 'LONG' || posSideRaw === 'SHORT') {
      side = posSideRaw === 'LONG' ? 'long' : 'short';
    } else if (pnlUsd !== 0 && sideCol) {
      // In one-way mode on Binance trade history, closing a LONG is a SELL fill and closing a SHORT is a BUY fill.
      const orderSide = (r[sideCol] || '').toLowerCase().trim();
      if (orderSide === 'sell') side = 'long';
      else if (orderSide === 'buy') side = 'short';
    }

    trades.push({
      id: `binance-${i + 1}`,
      symbol: normalizeSymbol(symbolRaw),
      side,
      entryTime: Math.min(entryTime, exitTime),
      exitTime: Math.max(entryTime, exitTime),
      pnlUsd,
      feesUsd,
      qtyOrNotional,
      ...(entryPrice !== undefined ? { entryPrice } : {}),
      ...(price !== undefined ? { exitPrice: price } : {}),
    });
  }

  if (skippedZeroFills > 0) {
    warnings.push(
      `Skipped ${skippedZeroFills} opening/zero-realized-PnL fill rows to isolate closed outcomes.`,
    );
  }

  if (trades.length === 0) {
    warnings.push('Detected Binance header format, but no valid closed trade rows could be parsed.');
  }

  return {
    exchange: 'binance',
    detectedLabel: 'Binance USD-M Futures',
    trades,
    headers,
    sampleRows: rows.slice(0, 5),
    warnings,
    requiresMapping: trades.length === 0,
  };
}
