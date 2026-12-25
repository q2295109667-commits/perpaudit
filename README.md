# PerpAudit

**100% local-first statistical review, walk-forward overfitting check, slippage stress test, and Monte Carlo simulator for perpetual futures CSV exports.**

Compatible with CSV exports from OKX, Binance, Bybit, Hyperliquid &amp; TradingView (plus flexible generic CSV column mapping).

> Statistical review &amp; risk simulation only. Not financial advice.

---

## Architecture Overview

| Directory | Purpose | Runtime |
| --- | --- | --- |
| `extension/` | Chrome Manifest V3 workbench, quantitative engine, multi-exchange CSV parsers, offline Ed25519 license verifier, and standalone HTML/PDF report exporter | Browser (0 network uploads) |
| `worker/` | Stateless Cloudflare Worker + KV backend verifying official Circle native USDC transfers (`19 USDC`) on Base, Arbitrum One, and Polygon PoS and issuing Ed25519 `PA1.` keys | Cloudflare Workers |
| `docs/` | GitHub Pages static site: landing page (`index.html`), Chrome Web Store privacy policy (`privacy.html`), and EIP-1193 USDC payment/claim page (`activate.html`) | Static HTTPS |
| `DEPLOY.md` | Step-by-step production deployment &amp; Chrome Web Store submission checklist | Docs |

---

## Key Features &amp; Licensing

- **Free Tier**
  - Generic &amp; TradingView CSV import (up to 50 trades on live CSVs)
  - Core KPIs: Equity curve, Drawdown curve, Win Rate, Profit Factor, Max Drawdown, Long/Short split
  - Basic In-Sample / Out-of-Sample comparison badge
  - 100-run Monte Carlo preview
- **Pro Tier (`19 USDC` one-time lifetime unlock)**
  - Unlimited trades + OKX, Binance, Bybit, and Hyperliquid auto-detection
  - Full SQN, Calmar, payoff ratio, PnL histogram, streaks, and max underwater duration
  - Full Walk-Forward Edge Drift score (0&ndash;100), Top 1/3/5 lucky-trade removal, and live `0–20 bps` per-side slippage stress slider
  - `1,000–5,000` run Bootstrap/Shuffle Monte Carlo with P5/P50/P95 bands, ruin/target probabilities, and 1/4 Kelly sizing
  - Symbol &times; Side matrix, hold duration breakdown, and 7&times;24 UTC heatmap
  - One-click self-contained offline HTML/PDF report export

Pro keys use offline **Ed25519** signatures (`PA1.<payload>.<sig>`). Verification runs locally inside the extension with zero outbound network calls.

---

## Local Development, Testing &amp; Build

### Extension (`extension/`)

```bash
cd extension
npm install
npm test        # Vitest unit tests (parsers, quant engine, Ed25519 verifier)
npm run dev     # Vite dev server for workbench preview
npm run build   # Type-check + multi-page MV3 production build into extension/dist/
npm run package # Build + zip into extension/perpaudit-v1.0.0.zip
```

### License Worker (`worker/`)

```bash
cd worker
npm install
npm test          # Vitest tests with mocked RPC & in-memory KV
npm run typecheck # Strict TypeScript check
npm run dev       # Local Wrangler dev server
npm run deploy    # Deploy to Cloudflare Workers
```

### Key Generation

```bash
node worker/scripts/generate-keys.mjs
```

Embed **only the public key** in `extension/src/license/verifier.ts` and upload the private key via `npx wrangler secret put ED25519_PRIVATE_KEY`.

---

## Chrome Web Store 2026 Compliance Summary

- **Manifest V3** with `permissions: ["storage"]` only
- **Zero** `host_permissions`, `tabs`, `cookies`, `webRequest`, `scripting`, or remote scripts
- **Zero** CSV, PnL, or analytics data uploaded from the extension
- **Dedicated privacy policy:** `docs/privacy.html`
- **No third-party trademarks** in extension name, filenames, or icons

For full deployment instructions, see [`DEPLOY.md`](./DEPLOY.md).

---

*Statistical review &amp; risk simulation only. Not financial advice.*
