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

export function detectHyperliquid(headers: string[]): boolean {
  const norms = new Set(headers.map(normalizeHeader));
  const hasCoin = norms.has('coin');
  const hasHlSpecific =
    norms.has('closedpnl') ||
    norms.has('closed pnl') ||
    norms.has('dir') ||
    (norms.has('sz') && norms.has('px')) ||
    (norms.has('ntl') && norms.has('fee'));
  return hasCoin && hasHlSpecific;
}

export function parseHyperliquid(table: CsvTable): ParsedCsvResult {
  const { headers, rows } = table;
  const warnings: string[] = [];

  const coinCol = findHeader(headers, ['coin', 'symbol', 'asset']);
  const dirCol = findHeader(headers, ['dir', 'direction', 'side']);
  const timeCol = findHeader(headers, ['time', 'timestamp', 'date']);
  const pnlCol = findHeader(headers, ['closedPnl', 'closed pnl', 'pnl', 'realizedPnl']);
  const feeCol = findHeader(headers, ['fee', 'commission']);
  const szCol = findHeader(headers, ['sz', 'size', 'qty']);
  const ntlCol = findHeader(headers, ['ntl', 'notional', 'value', 'usd value']);
  const pxCol = findHeader(headers, ['px', 'price']);

  // Check if file includes explicit closing rows or realized PnL values
  const hasClosingRows = rows.some((r) => {
    const dir = (dirCol ? r[dirCol] : '').toLowerCase();
    const pnl = pnlCol ? parseNumber(r[pnlCol]) : 0;
    return dir.includes('close') || dir.includes('>') || dir.includes('liquidat') || pnl !== 0;
  });

  const trades: NormalizedTrade[] = [];
  let skippedOpenFills = 0;

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const coinRaw = coinCol ? r[coinCol] : '';
    if (!coinRaw) continue;

    const dirRaw = (dirCol ? r[dirCol] : '').toLowerCase().trim();
    const pnlUsd = pnlCol ? parseNumber(r[pnlCol]) : 0;

    if (
      hasClosingRows &&
      pnlUsd === 0 &&
      dirRaw.includes('open') &&
      !dirRaw.includes('close')
    ) {
      skippedOpenFills++;
      continue;
    }

    const feesUsd = normalizeFeeCost(feeCol ? parseNumber(r[feeCol]) : 0);
    const px = pxCol ? parseOptionalNumber(r[pxCol]) : undefined;
    const sz = szCol ? Math.abs(parseNumber(r[szCol])) : 0;
    const ntl = ntlCol ? Math.abs(parseNumber(r[ntlCol])) : 0;
    const qtyOrNotional = ntl > 0 ? ntl : px && px > 0 ? sz * px : sz;

    const exitTime = parseTimestamp(timeCol ? r[timeCol] : undefined, Date.now());
    const side = parseSide(dirRaw, 'long');

    trades.push({
      id: `hl-${i + 1}`,
      symbol: normalizeSymbol(coinRaw),
      side,
      entryTime: exitTime,
      exitTime,
      pnlUsd,
      feesUsd,
      qtyOrNotional,
      ...(px !== undefined ? { exitPrice: px } : {}),
    });
  }

  if (skippedOpenFills > 0) {
    warnings.push(
      `Skipped ${skippedOpenFills} Hyperliquid opening fills to avoid double-counting open legs.`,
    );
  }

  if (trades.length === 0) {
    warnings.push('Detected Hyperliquid header format, but no valid trade rows could be parsed.');
  }

  return {
    exchange: 'hyperliquid',
    detectedLabel: 'Hyperliquid Trade History',
    trades,
    headers,
    sampleRows: rows.slice(0, 5),
    warnings,
    requiresMapping: trades.length === 0,
  };
}
