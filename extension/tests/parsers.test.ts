import { describe, expect, it } from 'vitest';
import {
  parseCsvRows,
  parseTradesCsv,
  parseWithColumnMapping,
} from '../src/engine/parsers';

describe('RFC-4180 CSV parser', () => {
  it('handles UTF-8 BOM, quoted commas, escaped quotes, CRLF, and blank lines', () => {
    const raw =
      '\uFEFFSymbol,Note,PnL\r\n' +
      'BTCUSDT,"Entry ""A"", breakout",123.45\r\n' +
      '\r\n' +
      'ETHUSDT,"Line1\nLine2",-50.00\r\n';
    const rows = parseCsvRows(raw);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toEqual(['Symbol', 'Note', 'PnL']);
    expect(rows[1]).toEqual(['BTCUSDT', 'Entry "A", breakout', '123.45']);
    expect(rows[2]).toEqual(['ETHUSDT', 'Line1\nLine2', '-50.00']);
  });
});

describe('Multi-exchange CSV auto-detection and normalization', () => {
  it('parses OKX Perpetual/Swap history CSV', () => {
    const csv = [
      'Instrument,PosSide,Open Time,Close Time,Open Avg Price,Close Avg Price,Size,Pnl,Fee,Funding fee',
      'BTC-USDT-SWAP,long,2026-11-01 08:00:00,2026-11-01 12:30:00,90000,91200,0.1,120.00,-7.25,-1.10',
      'ETH-USDT-SWAP,short,2026-11-02 09:00:00,2026-11-02 10:15:00,3200,3250,1,-50.00,-2.60,0.45',
    ].join('\n');

    const res = parseTradesCsv(csv);
    expect(res.exchange).toBe('okx');
    expect(res.requiresMapping).toBe(false);
    expect(res.trades).toHaveLength(2);
    expect(res.trades[0].symbol).toBe('BTCUSDT');
    expect(res.trades[0].side).toBe('long');
    expect(res.trades[0].pnlUsd).toBeCloseTo(120);
    expect(res.trades[0].feesUsd).toBeCloseTo(7.25);
    expect(res.trades[0].fundingUsd).toBeCloseTo(-1.1);
    expect(res.trades[0].qtyOrNotional).toBeCloseTo(9120);
    expect(res.trades[1].side).toBe('short');
    expect(res.trades[1].feesUsd).toBeCloseTo(2.6);
    expect(res.warnings.some((w) => /contracts/i.test(w))).toBe(true);
  });

  it('prefers explicit USDT Closed Value / Notional column in OKX CSV', () => {
    const csv = [
      'Instrument,PosSide,Open Time,Close Time,Open Avg Price,Close Avg Price,Size,Closed Value,Pnl,Fee',
      'BTC-USDT-SWAP,long,2026-11-01 08:00:00,2026-11-01 12:30:00,90000,91200,10,9120.50,120.00,-7.25',
    ].join('\n');

    const res = parseTradesCsv(csv);
    expect(res.exchange).toBe('okx');
    expect(res.trades[0].qtyOrNotional).toBeCloseTo(9120.5);
    expect(res.warnings.some((w) => /contracts/i.test(w))).toBe(false);
  });

  it('parses Binance USD-M Futures trade history CSV and skips zero-PnL open fills', () => {
    const csv = [
      'Time,Symbol,Side,Position Side,Price,Quantity,Quote Quantity,Commission,Realized Profit',
      '2026-11-01 08:00:00,SOLUSDT,BUY,LONG,180,10,1800,0.90,0',
      '2026-11-01 14:00:00,SOLUSDT,SELL,LONG,195,10,1950,0.98,150.00',
      '2026-11-02 10:00:00,BTCUSDT,BUY,SHORT,91000,0.05,4550,2.28,-45.50',
    ].join('\n');

    const res = parseTradesCsv(csv);
    expect(res.exchange).toBe('binance');
    expect(res.requiresMapping).toBe(false);
    expect(res.trades).toHaveLength(2);
    expect(res.warnings.length).toBeGreaterThan(0);
    expect(res.trades[0].symbol).toBe('SOLUSDT');
    expect(res.trades[0].side).toBe('long');
    expect(res.trades[0].pnlUsd).toBeCloseTo(150);
    expect(res.trades[0].qtyOrNotional).toBeCloseTo(1950);
    expect(res.trades[1].symbol).toBe('BTCUSDT');
    expect(res.trades[1].side).toBe('short');
  });

  it('parses Bybit Closed P&L CSV and inverts closing order side accurately', () => {
    const csv = [
      'Contracts,Side,Created Time,Update Time,Qty,Avg. Entry Price,Avg. Exit Price,Open Fee,Close Fee,Closed P&L',
      'BTCUSDT,Sell,2026-11-03 08:00:00,2026-11-03 16:00:00,0.1,90000,92500,3.60,3.70,242.70',
      'DOGEUSDT,Buy,2026-11-04 01:00:00,2026-11-04 03:00:00,10000,0.35,0.36,1.40,1.44,-102.84',
    ].join('\n');

    const res = parseTradesCsv(csv);
    expect(res.exchange).toBe('bybit');
    expect(res.requiresMapping).toBe(false);
    expect(res.trades).toHaveLength(2);
    // Sell closes Long; Buy closes Short
    expect(res.trades[0].side).toBe('long');
    expect(res.trades[0].feesUsd).toBeCloseTo(7.3);
    expect(res.trades[0].pnlUsd).toBeCloseTo(242.7);
    expect(res.trades[1].side).toBe('short');
    expect(res.trades[1].feesUsd).toBeCloseTo(2.84);
  });

  it('parses Hyperliquid fills CSV and drops open-only fills when closes exist', () => {
    const csv = [
      'time,coin,dir,px,sz,ntl,fee,closedPnl',
      '2026-11-05 09:00:00,ETH,Open Long,3100,2,6200,2.17,0',
      '2026-11-05 13:00:00,ETH,Close Long,3220,2,6440,2.25,240.00',
      '2026-11-06 02:00:00,ARB,Close Short,0.85,5000,4250,1.48,-75.00',
    ].join('\n');

    const res = parseTradesCsv(csv);
    expect(res.exchange).toBe('hyperliquid');
    expect(res.requiresMapping).toBe(false);
    expect(res.trades).toHaveLength(2);
    expect(res.trades[0].symbol).toBe('ETH');
    expect(res.trades[0].side).toBe('long');
    expect(res.trades[0].pnlUsd).toBeCloseTo(240);
    expect(res.trades[0].qtyOrNotional).toBeCloseTo(6440);
    expect(res.trades[1].symbol).toBe('ARB');
    expect(res.trades[1].side).toBe('short');
  });

  it('pairs TradingView Strategy Tester entry/exit rows into single trades', () => {
    const csv = [
      'Trade #,Type,Signal,Date/Time,Price USDT,Contracts,Net P&L USDT',
      '1,Entry Long,Breakout,2026-11-01 08:00,90000,0.2,--',
      '1,Exit Long,TP1,2026-11-01 14:00,91500,0.2,295.40',
      '2,Entry Short,Fade,2026-11-02 10:00,92000,0.1,--',
      '2,Exit Short,SL,2026-11-02 12:00,92600,0.1,-62.10',
      '3,Entry Long,Open,2026-11-03 08:00,91000,0.1,--',
    ].join('\n');

    const res = parseTradesCsv(csv);
    expect(res.exchange).toBe('tradingview');
    expect(res.requiresMapping).toBe(false);
    expect(res.trades).toHaveLength(2);
    expect(res.warnings.length).toBeGreaterThan(0); // open trade #3 ignored
    expect(res.trades[0].side).toBe('long');
    expect(res.trades[0].pnlUsd).toBeCloseTo(295.4);
    expect(res.trades[0].entryPrice).toBeCloseTo(90000);
    expect(res.trades[0].exitPrice).toBeCloseTo(91500);
    expect(res.trades[1].side).toBe('short');
    expect(res.trades[1].pnlUsd).toBeCloseTo(-62.1);
  });

  it('supports generic auto-detection and manual ColumnMapping fallback', () => {
    const unknownCsv = [
      'TickerCol,DirCol,ClosedAt,NetOut,NotionalUsd,CostUsd',
      'BTCUSDT,long,2026-11-01T10:00:00Z,88.5,5000,4.0',
      'ETHUSDT,short,2026-11-01T18:00:00Z,-31.2,3000,2.4',
    ].join('\n');

    const autoRes = parseTradesCsv(unknownCsv);
    expect(autoRes.requiresMapping).toBe(true);
    expect(autoRes.headers).toContain('NetOut');

    const mapped = parseWithColumnMapping(unknownCsv, {
      symbol: 'TickerCol',
      side: 'DirCol',
      exitTime: 'ClosedAt',
      pnlUsd: 'NetOut',
      qtyOrNotional: 'NotionalUsd',
      feesUsd: 'CostUsd',
    });
    expect(mapped.requiresMapping).toBe(false);
    expect(mapped.trades).toHaveLength(2);
    expect(mapped.trades[0].pnlUsd).toBeCloseTo(88.5);
    expect(mapped.trades[1].side).toBe('short');
    expect(mapped.trades[1].feesUsd).toBeCloseTo(2.4);
  });

  it('handles empty CSV gracefully with requiresMapping=true', () => {
    const res = parseTradesCsv('   \n\n  ');
    expect(res.trades).toHaveLength(0);
    expect(res.requiresMapping).toBe(true);
  });
});
