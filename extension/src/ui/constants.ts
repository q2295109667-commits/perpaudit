// Configurable external links (user only navigates when clicking Upgrade / Privacy)
export const ACTIVATE_URL =
  'https://q2295109667-commits.github.io/perpaudit/activate.html';
export const PRIVACY_URL =
  'https://q2295109667-commits.github.io/perpaudit/privacy.html';

export const APP_NAME = 'PerpAudit';
export const APP_VERSION = '1.0.0';
export const PRO_PRICE_LABEL = '19 USDC';
export const FREE_TRADE_LIMIT = 50;
export const LICENSE_STORAGE_KEY = 'perpaudit_license_key';
export const DEFAULT_INITIAL_CAPITAL = 1000;

export const DISCLAIMER_TEXT =
  'Statistical review & risk simulation only. Not financial advice.';

export const PRO_EXCHANGES: ReadonlySet<string> = new Set([
  'okx',
  'binance',
  'bybit',
  'hyperliquid',
]);

export const FREE_MC_RUNS = 100;
export const PRO_MC_RUN_OPTIONS = [1000, 2500, 5000] as const;

export const CHAIN_LABELS: Record<number, string> = {
  8453: 'Base',
  42161: 'Arbitrum One',
  137: 'Polygon PoS',
};
