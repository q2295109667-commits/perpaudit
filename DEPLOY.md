# PerpAudit Deployment Checklist

Follow these 4 steps to take **PerpAudit** from source to a live, zero-cost-infrastructure Chrome extension with automated on-chain Circle native USDC licensing (`19 USDC` one-time lifetime unlock).

---

## Security Red Lines (Read First)

- **Dedicated receiving wallet:** Generate a fresh, independent cold or hardware-backed EVM wallet for `MERCHANT_WALLET`. Do **not** reuse a personal hot wallet or trading wallet.
- **Never commit secrets:** Keep `ED25519_PRIVATE_KEY` only inside Cloudflare Worker Secrets (`wrangler secret put`). Never paste it into `extension/`, `docs/`, `git`, or chat logs.
- **Official Circle native USDC only:** Verify on **Base (`8453`)** first with a real `19 USDC` test transfer before announcing publicly.
- **No trademarks in listing assets:** Do not put `OKX`, `Binance`, `Bybit`, `Hyperliquid`, or `TradingView` in the extension title, filename, or icons. Keep them only as descriptive compatibility notes.

---

## Step 1: Generate Ed25519 Keypair

Run the key generator inside the repository root:

```bash
node worker/scripts/generate-keys.mjs
```

1. Copy the printed **public key** (`PERPAUDIT_ED25519_PUBLIC_KEY_B64URL`) into:
   - `extension/src/license/verifier.ts`
2. Store the printed **private key** temporarily in your clipboard/password manager for Step 2 only. **Do not save it inside the repository.**

---

## Step 2: Deploy Cloudflare Worker + KV (3 Commands)

From the `worker/` directory:

```bash
cd worker
npm install
npm test
npm run typecheck
```

Then provision KV, upload secrets, and deploy:

```bash
# 1. Create KV namespace for idempotent txHash replay protection
npx wrangler kv namespace create CLAIMED_TXS
# Copy the returned namespace id into worker/wrangler.toml (replace REPLACE_WITH_KV_NAMESPACE_ID)

# 2. Set runtime secrets (never stored in wrangler.toml)
npx wrangler secret put MERCHANT_WALLET
npx wrangler secret put ED25519_PRIVATE_KEY

# 3. Deploy Worker
npx wrangler deploy
```

Note the deployed HTTPS URL printed by Wrangler, e.g.:

```text
https://perpaudit-license.<your-subdomain>.workers.dev
```

Verify health:

```bash
curl https://perpaudit-license.<your-subdomain>.workers.dev/api/health
```

Expected response: `{"ok":true,"service":"perpaudit-license-worker","chains":[8453,42161,137]}`.

> **Optional RPC Overrides:** By default, the Worker uses public RPCs (`https://mainnet.base.org`, `https://arb1.arbitrum.io/rpc`, `https://polygon-bor-rpc.publicnode.com`). For higher reliability under traffic, optionally set `BASE_RPC_URL`, `ARBITRUM_RPC_URL`, or `POLYGON_RPC_URL` via `npx wrangler secret put`.

---

## Step 3: Configure & Publish GitHub Pages (`/docs`)

1. Open `docs/activate.html` and replace the two placeholder constants at the top of `<script>`:
   ```js
   const WORKER_BASE_URL = "https://perpaudit-license.<your-subdomain>.workers.dev";
   const MERCHANT_WALLET = "0xYOUR_DEDICATED_RECEIVING_WALLET";
   ```
2. Confirm the warning banner disappears when opening `docs/activate.html`.
3. Update `ACTIVATE_URL` and `PRIVACY_URL` in `extension/src/ui/` if hosting Pages on a custom domain.
4. Commit and push to GitHub:
   ```bash
   git add docs/ extension/src/license/verifier.ts worker/wrangler.toml
   git commit -m "chore: configure PerpAudit production license endpoints"
   git push origin main
   ```
5. In GitHub repository **Settings &rarr; Pages**:
   - **Source:** Deploy from a branch
   - **Branch:** `main`
   - **Folder:** `/docs`
   - Click **Save** and wait ~60 seconds for HTTPS provisioning.
6. Confirm all 3 pages load cleanly:
   - `index.html` (Landing page)
   - `privacy.html` (Chrome Web Store Privacy Policy URL)
   - `activate.html` (USDC payment & claim page)

---

## Step 4: Build, Package & Submit to Chrome Web Store

Build and zip the extension:

```bash
cd extension
npm install
npm test
npm run package
```

Output archive: `extension/perpaudit-v1.0.0.zip`.

### Pre-Submission Smoke Test (Load Unpacked)

1. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, select `extension/dist/`.
2. Click the toolbar icon &rarr; **Open Audit Workbench**.
3. Click **Load Sample Dataset** and verify KPIs, equity/drawdown charts, walk-forward, and Free-tier preview locks.
4. Test a real **19 USDC** transfer on **Base (`8453`)** via `docs/activate.html`:
   - Confirm `Pay 19 USDC` sends to your dedicated `MERCHANT_WALLET`.
   - Confirm `Sign & Claim Pro Key` issues a `PA1.<payload>.<sig>` key.
   - Paste key into extension &rarr; confirm instant offline Pro unlock.
   - Test **Recover Existing License** with the same `txHash` &amp; wallet &rarr; confirm identical key returns (`reused: true`).
   - Reload extension offline &rarr; confirm Pro remains unlocked with zero network calls.

### Chrome Web Store Submission Checklist (2026 Policy)

- **Upload file:** `extension/perpaudit-v1.0.0.zip`
- **Privacy Policy URL:** Your published `https://<host>/.../privacy.html`
- **Single Purpose Statement:**
  > PerpAudit performs 100% local-first statistical analysis, walk-forward overfitting checks, slippage stress testing, and Monte Carlo risk simulation on user-supplied perpetual futures CSV files inside the browser.
- **Permission Justification (`storage`):**
  > Used solely to persist the user's optional offline Ed25519 Pro license key locally in `chrome.storage.local`. Zero host permissions or remote data uploads are requested.
- **Data Usage Disclosures:** Declare **No user data collected** inside the extension.
- **Remote Code:** Select **No, I am not using remote code**.
- **Listing Copy Check:**
  - Include compatibility phrasing: *"Compatible with CSV exports from OKX, Binance, Bybit, Hyperliquid &amp; TradingView."*
  - Include disclaimer: *"Statistical review &amp; risk simulation only. Not financial advice."*
  - Verify no third-party trademarks appear in the extension title or icons.

---

## Constants Reference (Must Match Across All Packages)

| Constant | Value |
| --- | --- |
| Product Name | `PerpAudit` |
| Pro Price | `19 USDC` (`19000000` raw units, 6 decimals, hex `0x121eac0`) |
| Base (`8453` / `0x2105`) Native USDC | `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` |
| Arbitrum One (`42161` / `0xa4b1`) Native USDC | `0xaf88d065e77c8cC2239327C5EDb3A432268e5831` |
| Polygon PoS (`137` / `0x89`) Native USDC | `0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359` |
| License Prefix | `PA1.<payloadB64Url>.<sigB64Url>` |
| Claim Endpoint | `POST ${WORKER_BASE_URL}/api/claim` |
| Claim Message | `PerpAudit Pro License Claim\nChainID: <chainId>\nTxHash: <txHashLower>` |
