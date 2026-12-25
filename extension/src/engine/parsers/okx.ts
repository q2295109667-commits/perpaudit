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

export function detectOkx(headers: string[]): boolean {
  const norms = new Set(headers.map(normalizeHeader));
  const hasInst =
    norms.has('instrument') || norms.has('inst id') || norms.has('instrument id');
  const hasOkxSpecific =
    norms.has('posside') ||
    norms.has('pos side') ||
    norms.has('open avg price') ||
    norms.has('close avg price') ||
    norms.has('realized pnl') ||
    norms.has('funding fee') ||
    norms.has('pnl ratio');
  return hasInst && hasOkxSpecific;
}

export function parseOkx(table: CsvTable): ParsedCsvResult {
  const { headers, rows } = table;
  const warnings: string[] = [];

  const symCol = findHeader(headers, ['Instrument', 'Instrument ID', 'Inst ID', 'Symbol']);
  const sideCol = findHeader(headers, ['PosSide', 'Pos Side', 'Position Side', 'Direction', 'Side']);
  const openTimeCol = findHeader(headers, ['Open Time', 'Created Time', 'Create Time', 'Time', 'Date']);
  const closeTimeCol = findHeader(headers, ['Close Time', 'Update Time', 'Updated Time', 'Fill Time', 'Time']);
  const pnlCol = findHeader(headers, ['Realized PnL', 'Realised PnL', 'Pnl', 'Closed PnL', 'Profit', 'BalChg']);
  const feeCol = findHeader(headers, ['Fee', 'Trading Fee', 'Total Fee', 'Commission']);
  const fundingCol = findHeader(headers, ['Funding fee', 'Funding Fee', 'Funding']);
  const notionalCol = findHeader(headers, [
    'Closed Value',
    'Notional',
    'Notional Value',
    'Closed Notional',
    'Value (USDT)',
    'Value USDT',
  ]);
  const sizeCol = findHeader(headers, ['Size', 'Vol', 'Closed Size', 'Qty', 'Quantity', 'Amount', 'Contracts']);
  const entryPxCol = findHeader(headers, ['Open Avg Price', 'Avg Open Price', 'Entry Price', 'Open Price']);
  const exitPxCol = findHeader(headers, ['Close Avg Price', 'Avg Close Price', 'Exit Price', 'Close Price', 'Fill Price']);

  let usedSizeFallback = false;
  const trades: NormalizedTrade[] = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const symbolRaw = symCol ? r[symCol] : '';
    if (!symbolRaw) continue;

    const pnlRaw = pnlCol ? parseNumber(r[pnlCol]) : 0;
    const feeRaw = feeCol ? parseNumber(r[feeCol]) : 0;
    const fundingRaw = fundingCol ? parseOptionalNumber(r[fundingCol]) : undefined;
    const feesUsd = normalizeFeeCost(feeRaw);

    const entryPrice = entryPxCol ? parseOptionalNumber(r[entryPxCol]) : undefined;
    const exitPrice = exitPxCol ? parseOptionalNumber(r[exitPxCol]) : undefined;
    const explicitNotional = notionalCol ? Math.abs(parseNumber(r[notionalCol])) : 0;
    const rawSize = sizeCol ? Math.abs(parseNumber(r[sizeCol])) : 0;

    // Prefer explicit USDT notional value columns; otherwise derive from Size * reference price.
    const refPrice = exitPrice ?? entryPrice ?? 0;
    let qtyOrNotional: number;
    if (explicitNotional > 0) {
      qtyOrNotional = explicitNotional;
    } else {
      qtyOrNotional = refPrice > 0 && rawSize > 0 ? rawSize * refPrice : rawSize;
      if (rawSize > 0) usedSizeFallback = true;
    }

    const exitTime = parseTimestamp(closeTimeCol ? r[closeTimeCol] : undefined, Date.now());
    const entryTime = parseTimestamp(openTimeCol ? r[openTimeCol] : undefined, exitTime);

    const side = parseSide(sideCol ? r[sideCol] : undefined, 'long');

    // Note: OKX position history `Pnl` is usually gross or net depending on export; keep pnlUsd as reported realized PnL.
    trades.push({
      id: `okx-${i + 1}`,
      symbol: normalizeSymbol(symbolRaw),
      side,
      entryTime: Math.min(entryTime, exitTime),
      exitTime: Math.max(entryTime, exitTime),
      pnlUsd: pnlRaw,
      feesUsd,
      qtyOrNotional,
      ...(entryPrice !== undefined ? { entryPrice } : {}),
      ...(exitPrice !== undefined ? { exitPrice } : {}),
      ...(fundingRaw !== undefined ? { fundingUsd: fundingRaw } : {}),
    });
  }

  if (trades.length === 0) {
    warnings.push('Detected OKX header format, but no valid trade rows could be parsed.');
  } else if (usedSizeFallback) {
    warnings.push(
      'OKX Size column used to estimate notional value. If Size is denominated in contracts rather than coin units, verify the notional basis for slippage stress tests.',
    );
  }

  return {
    exchange: 'okx',
    detectedLabel: 'OKX Perpetual / Swap',
    trades,
    headers,
    sampleRows: rows.slice(0, 5),
    warnings,
    requiresMapping: trades.length === 0,
  };
}
