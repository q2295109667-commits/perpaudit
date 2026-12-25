import type { NormalizedTrade, ParsedCsvResult, TradeSide } from '../types';
import {
  findHeader,
  normalizeHeader,
  normalizeSymbol,
  parseNumber,
  parseOptionalNumber,
  parseSide,
  parseTimestamp,
  type CsvTable,
} from './csv';

export function detectTradingView(headers: string[]): boolean {
  const norms = new Set(headers.map(normalizeHeader));
  const hasTradeNum = norms.has('trade') || norms.has('trade number') || headers.some((h) => h.trim().toLowerCase() === 'trade #');
  const hasType = norms.has('type');
  const hasSignalOrPnl =
    norms.has('signal') ||
    headers.some((h) => /profit|net p&l|p&l/i.test(h));
  return hasTradeNum && hasType && hasSignalOrPnl;
}

interface TvLeg {
  tradeNum: string;
  type: string;
  signal: string;
  time: number;
  price?: number;
  contracts: number;
  pnlUsd: number;
  notional: number;
  hasPnl: boolean;
}

export function parseTradingView(table: CsvTable): ParsedCsvResult {
  const { headers, rows } = table;
  const warnings: string[] = [];

  const tradeNumCol = findHeader(headers, ['Trade #', 'Trade Number', 'Trade']);
  const typeCol = findHeader(headers, ['Type']);
  const signalCol = findHeader(headers, ['Signal']);
  const timeCol = findHeader(headers, ['Date/Time', 'Date and time', 'Date', 'Time']);
  const priceCol =
    headers.find((h) => /^price\b/i.test(h.trim())) ?? findHeader(headers, ['Price']);
  const sizeCol = findHeader(headers, [
    'Position size (qty)',
    'Contracts',
    'Size',
    'Qty',
    'Quantity',
  ]);
  const notionalCol = headers.find((h) => /position size\s*\((?!qty)/i.test(h.trim()));
  const pnlCol =
    headers.find((h) => /net\s*p&l|profit\s*(usd|usdt|usdc|\w+)/i.test(h.trim()) && !/%/.test(h)) ??
    headers.find((h) => /^profit$/i.test(h.trim())) ??
    headers.find((h) => /p&l/i.test(h.trim()) && !/%/.test(h));
  const symbolCol = findHeader(headers, ['Symbol', 'Ticker', 'Instrument']);

  // Group rows by Trade # so Entry Long / Exit Long pairs collapse into 1 NormalizedTrade
  const grouped = new Map<string, { entry?: TvLeg; exit?: TvLeg; all: TvLeg[] }>();

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const tradeNum = (tradeNumCol ? r[tradeNumCol] : '') || String(i + 1);
    const type = (typeCol ? r[typeCol] : '').trim();
    const signal = (signalCol ? r[signalCol] : '').trim();
    const time = parseTimestamp(timeCol ? r[timeCol] : undefined, Date.now());
    const price = priceCol ? parseOptionalNumber(r[priceCol]) : undefined;
    const contracts = sizeCol ? Math.abs(parseNumber(r[sizeCol])) : 0;
    const explicitNotional = notionalCol ? Math.abs(parseNumber(r[notionalCol])) : 0;
    const notional =
      explicitNotional > 0
        ? explicitNotional
        : price && price > 0 && contracts > 0
          ? contracts * price
          : contracts;
    const pnlRawStr = pnlCol ? r[pnlCol] : '';
    const hasPnl = pnlRawStr !== undefined && pnlRawStr.trim() !== '' && pnlRawStr.trim() !== '--';
    const pnlUsd = hasPnl ? parseNumber(pnlRawStr) : 0;

    const leg: TvLeg = {
      tradeNum,
      type,
      signal,
      time,
      price,
      contracts,
      pnlUsd,
      notional,
      hasPnl,
    };

    const existing = grouped.get(tradeNum) ?? { all: [] };
    existing.all.push(leg);

    const typeLower = type.toLowerCase();
    if (typeLower.includes('entry')) {
      existing.entry = leg;
    } else if (typeLower.includes('exit')) {
      existing.exit = leg;
    }
    grouped.set(tradeNum, existing);
  }

  // Try to infer a default symbol from header currency suffix if no Symbol column exists
  const defaultSymbol = symbolCol ? '' : 'TVSTRATEGY';

  const trades: NormalizedTrade[] = [];
  let unmatchedOpenCount = 0;

  for (const [tradeNum, bucket] of grouped.entries()) {
    const entry = bucket.entry;
    const exit = bucket.exit;

    if (!entry && !exit) {
      continue;
    }

    if (entry && !exit) {
      // Open position still running at end of backtest
      unmatchedOpenCount++;
      continue;
    }

    const refLeg = exit ?? entry!;
    const openLeg = entry ?? exit!;

    const side: TradeSide = parseSide(
      openLeg.type || refLeg.type || openLeg.signal,
      'long',
    );

    const entryTime = Math.min(openLeg.time, refLeg.time);
    const exitTime = Math.max(openLeg.time, refLeg.time);
    const pnlUsd = exit?.hasPnl ? exit.pnlUsd : openLeg.hasPnl ? openLeg.pnlUsd : 0;
    const qtyOrNotional = refLeg.notional > 0 ? refLeg.notional : openLeg.notional;

    const symRaw = symbolCol
      ? rows.find((r) => (tradeNumCol ? r[tradeNumCol] : '') === tradeNum)?.[symbolCol]
      : defaultSymbol;

    trades.push({
      id: `tv-${tradeNum}`,
      symbol: normalizeSymbol(symRaw || 'TVSTRATEGY'),
      side,
      entryTime,
      exitTime,
      pnlUsd,
      feesUsd: 0,
      qtyOrNotional,
      ...(openLeg.price !== undefined ? { entryPrice: openLeg.price } : {}),
      ...(refLeg.price !== undefined ? { exitPrice: refLeg.price } : {}),
    });
  }

  // Sort chronologically by exitTime
  trades.sort((a, b) => a.exitTime - b.exitTime);

  if (unmatchedOpenCount > 0) {
    warnings.push(
      `Ignored ${unmatchedOpenCount} open/unclosed TradingView entry row(s) without a matching exit.`,
    );
  }
  if (trades.length === 0) {
    warnings.push('Detected TradingView format, but no paired entry/exit trades could be parsed.');
  }

  return {
    exchange: 'tradingview',
    detectedLabel: 'TradingView Strategy Tester',
    trades,
    headers,
    sampleRows: rows.slice(0, 5),
    warnings,
    requiresMapping: trades.length === 0,
  };
}
