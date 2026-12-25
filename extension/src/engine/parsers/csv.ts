import type { TradeSide } from '../types';

export interface CsvTable {
  headers: string[];
  rows: Record<string, string>[];
}

/**
 * RFC-4180 compliant CSV parser.
 * Handles UTF-8 BOM, quoted commas/newlines, escaped double quotes (""),
 * CRLF/LF/CR line endings, and trailing blank lines.
 */
export function parseCsvRows(rawCsv: string): string[][] {
  if (!rawCsv) return [];
  const text = rawCsv.charCodeAt(0) === 0xfeff ? rawCsv.slice(1) : rawCsv;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      if (field.length === 0) {
        inQuotes = true;
      } else {
        field += ch;
      }
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = '';
      if (text[i + 1] === '\n') i++;
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  // Flush final field / row
  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) {
    rows.push(row);
  }

  return rows;
}

export function parseCsvTable(rawCsv: string): CsvTable {
  const matrix = parseCsvRows(rawCsv);
  if (matrix.length === 0) {
    return { headers: [], rows: [] };
  }

  const rawHeaders = matrix[0];
  // Deduplicate empty or repeated headers safely
  const seen = new Map<string, number>();
  const headers = rawHeaders.map((h, idx) => {
    const base = h.trim() || `Column ${idx + 1}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base} (${count + 1})`;
  });

  const rows: Record<string, string>[] = [];
  for (let r = 1; r < matrix.length; r++) {
    const cells = matrix[r];
    if (cells.length === 0 || !cells.some((c) => c.length > 0)) continue;
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = cells[c] ?? '';
    }
    rows.push(obj);
  }

  return { headers, rows };
}

export function normalizeHeader(h: string): string {
  return h
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function findHeader(
  headers: string[],
  candidates: string[],
): string | undefined {
  const normalized = headers.map((h) => ({ raw: h, norm: normalizeHeader(h) }));
  // Exact normalized match first
  for (const cand of candidates) {
    const cNorm = normalizeHeader(cand);
    const exact = normalized.find((h) => h.norm === cNorm);
    if (exact) return exact.raw;
  }
  // Substring match fallback
  for (const cand of candidates) {
    const cNorm = normalizeHeader(cand);
    if (cNorm.length < 3) continue;
    const partial = normalized.find(
      (h) => h.norm.includes(cNorm) || (h.raw.toLowerCase().includes(cand.toLowerCase())),
    );
    if (partial) return partial.raw;
  }
  return undefined;
}

/**
 * Parse currency / numeric strings like "-$1,234.56", "+45.2 USDT", "12.3%", "--", "".
 */
export function parseNumber(value: string | undefined | null): number {
  if (value == null) return 0;
  let s = String(value).trim();
  if (!s || s === '--' || s === '-' || s.toLowerCase() === 'n/a' || s.toLowerCase() === 'null') {
    return 0;
  }
  // Detect accounting parentheses e.g. "(123.45)"
  let negative = false;
  if (s.startsWith('(') && s.endsWith(')')) {
    negative = true;
    s = s.slice(1, -1).trim();
  }
  // Remove currency symbols, thousands separators, and trailing unit tokens (e.g. USDT, USD, USDC, BTC)
  s = s.replace(/[$€£¥,]/g, '');
  s = s.replace(/\s+/g, '');
  const match = s.match(/^[+-]?\d*\.?\d+(?:[eE][+-]?\d+)?/);
  if (!match) return 0;
  const num = Number(match[0]);
  if (!Number.isFinite(num)) return 0;
  return negative ? -Math.abs(num) : num;
}

/**
 * Parse numeric string returning undefined if missing or unparseable.
 */
export function parseOptionalNumber(value: string | undefined | null): number | undefined {
  if (value == null) return undefined;
  const s = String(value).trim();
  if (!s || s === '--' || s === '-' || s.toLowerCase() === 'n/a' || s.toLowerCase() === 'null') {
    return undefined;
  }
  const cleaned = s.replace(/[$€£¥,\s]/g, '').replace(/[()]/g, '');
  if (!/^[+-]?\d*\.?\d+(?:[eE][+-]?\d+)?/.test(cleaned)) {
    return undefined;
  }
  return parseNumber(s);
}

/**
 * Parse timestamps in epoch seconds, epoch ms, ISO strings, or common "YYYY-MM-DD HH:mm:ss" formats.
 */
export function parseTimestamp(value: string | undefined | null, fallbackMs = 0): number {
  if (value == null) return fallbackMs;
  const s = String(value).trim();
  if (!s || s === '--' || s === '-') return fallbackMs;

  // Pure numeric epoch timestamp
  if (/^\d+(?:\.\d+)?$/.test(s)) {
    const n = Number(s);
    if (!Number.isFinite(n) || n <= 0) return fallbackMs;
    // Heuristic: < 1e11 means seconds (up to year 5138)
    return n < 1e11 ? Math.round(n * 1000) : Math.round(n);
  }

  // Handle "YYYY/MM/DD HH:mm:ss" or "YYYY-MM-DD HH:mm:ss" (treat naive datetime as UTC)
  const normalizedSlash = s.replace(/\//g, '-');
  const naiveMatch = normalizedSlash.match(
    /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)$/,
  );
  if (naiveMatch) {
    const isoUtc = `${naiveMatch[1]}T${naiveMatch[2]}Z`;
    const ms = Date.parse(isoUtc);
    if (Number.isFinite(ms)) return ms;
  }

  // Handle US/EU Hyperliquid style "MM/DD/YYYY HH:mm:ss" or standard Date.parse
  const ms = Date.parse(s);
  if (Number.isFinite(ms)) return ms;

  const altMs = Date.parse(normalizedSlash);
  if (Number.isFinite(altMs)) return altMs;

  return fallbackMs;
}

export function parseSide(value: string | undefined | null, fallback: TradeSide = 'long'): TradeSide {
  if (!value) return fallback;
  const s = String(value).toLowerCase().trim();

  // Explicit directional labels (Hyperliquid "Open Short", "Close Long", TradingView "Exit Short")
  if (s.includes('close long')) return 'long';
  if (s.includes('close short')) return 'short';
  if (s.includes('open long') || s.includes('entry long') || s.includes('exit long')) return 'long';
  if (s.includes('open short') || s.includes('entry short') || s.includes('exit short')) return 'short';

  if (s === 'short' || s === 's' || s.includes('short')) return 'short';
  if (s === 'long' || s === 'l' || s.includes('long')) return 'long';
  if (s === 'sell' || s === 'ask') return 'short';
  if (s === 'buy' || s === 'bid') return 'long';

  return fallback;
}

export function normalizeSymbol(raw: string | undefined | null): string {
  if (!raw) return 'UNKNOWN';
  return raw
    .trim()
    .toUpperCase()
    .replace(/-SWAP$/i, '')
    .replace(/-PERP$/i, '')
    .replace(/_/g, '')
    .replace(/-/g, '')
    .replace(/\//g, '');
}

/**
 * Normalize fee values so feesUsd is always stored as a non-negative cost.
 * Exchanges report fees either as negative (OKX "-0.45") or positive (Bybit "0.45").
 */
export function normalizeFeeCost(rawFee: number): number {
  return Math.abs(Number.isFinite(rawFee) ? rawFee : 0);
}
