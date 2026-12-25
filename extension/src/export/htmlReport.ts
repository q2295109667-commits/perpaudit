import type {
  AttributionResult,
  KellyResult,
  MetricsResult,
  MonteCarloResult,
  StressResult,
  WalkForwardResult,
} from '../engine/types';
import { APP_NAME, APP_VERSION, DISCLAIMER_TEXT } from '../ui/constants';
import {
  formatPct,
  formatProfitFactor,
  formatUsd,
} from '../ui/format';

export interface HtmlReportInput {
  datasetLabel: string;
  exchangeLabel: string;
  initialCapital: number;
  ddMode: 'fixed' | 'peak';
  metrics: MetricsResult;
  walkForward: WalkForwardResult;
  stress: StressResult;
  monteCarlo: MonteCarloResult;
  attribution: AttributionResult;
  kelly: KellyResult;
  generatedAt?: Date;
}

function esc(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildEquitySvg(values: number[], initialCapital: number): string {
  const width = 760;
  const height = 210;
  const padL = 56;
  const padR = 16;
  const padT = 14;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  if (values.length < 2) {
    return `<svg viewBox="0 0 ${width} ${height}" class="chart-svg"><text x="${width / 2}" y="${height / 2}" fill="#94a3b8" text-anchor="middle" font-size="12">Insufficient data</text></svg>`;
  }

  const minV = Math.min(...values, initialCapital);
  const maxV = Math.max(...values, initialCapital);
  const range = maxV - minV || 1;
  const toX = (i: number) => padL + (i / (values.length - 1)) * plotW;
  const toY = (v: number) => padT + (1 - (v - minV) / range) * plotH;

  const linePoints = values.map((v, i) => `${toX(i).toFixed(1)},${toY(v).toFixed(1)}`).join(' ');
  const areaPoints = `${padL},${(padT + plotH).toFixed(1)} ${linePoints} ${(padL + plotW).toFixed(1)},${(padT + plotH).toFixed(1)}`;
  const baseY = toY(initialCapital).toFixed(1);

  return `<svg viewBox="0 0 ${width} ${height}" class="chart-svg" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="eqGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#10b981" stop-opacity="0.32"/>
        <stop offset="100%" stop-color="#10b981" stop-opacity="0.02"/>
      </linearGradient>
    </defs>
    <line x1="${padL}" y1="${padT}" x2="${padL + plotW}" y2="${padT}" stroke="#334155" stroke-dasharray="3,3" stroke-width="0.8"/>
    <line x1="${padL}" y1="${baseY}" x2="${padL + plotW}" y2="${baseY}" stroke="#64748b" stroke-dasharray="4,4" stroke-width="1"/>
    <line x1="${padL}" y1="${padT + plotH}" x2="${padL + plotW}" y2="${padT + plotH}" stroke="#334155" stroke-width="1"/>
    <polygon points="${areaPoints}" fill="url(#eqGrad)"/>
    <polyline points="${linePoints}" fill="none" stroke="#10b981" stroke-width="2" stroke-linejoin="round"/>
    <text x="${padL - 8}" y="${padT + 4}" fill="#94a3b8" text-anchor="end" font-size="10">${esc(formatUsd(maxV, { decimals: 0 }))}</text>
    <text x="${padL - 8}" y="${Number(baseY) + 3}" fill="#cbd5e1" text-anchor="end" font-size="10">${esc(formatUsd(initialCapital, { decimals: 0 }))}</text>
    <text x="${padL - 8}" y="${padT + plotH + 3}" fill="#94a3b8" text-anchor="end" font-size="10">${esc(formatUsd(minV, { decimals: 0 }))}</text>
    <text x="${padL}" y="${height - 6}" fill="#64748b" font-size="10">Trade 0</text>
    <text x="${padL + plotW}" y="${height - 6}" fill="#64748b" text-anchor="end" font-size="10">Trade ${values.length - 1}</text>
  </svg>`;
}

function buildDrawdownSvg(ddPcts: number[]): string {
  const width = 760;
  const height = 140;
  const padL = 56;
  const padR = 16;
  const padT = 12;
  const padB = 22;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  if (ddPcts.length < 2) {
    return `<svg viewBox="0 0 ${width} ${height}" class="chart-svg"><text x="${width / 2}" y="${height / 2}" fill="#94a3b8" text-anchor="middle" font-size="12">Insufficient data</text></svg>`;
  }

  const negVals = ddPcts.map((d) => -Math.abs(d));
  const minV = Math.min(...negVals, -1);
  const range = Math.abs(minV) || 1;
  const toX = (i: number) => padL + (i / (negVals.length - 1)) * plotW;
  const toY = (v: number) => padT + (Math.abs(v) / range) * plotH;

  const linePoints = negVals.map((v, i) => `${toX(i).toFixed(1)},${toY(v).toFixed(1)}`).join(' ');
  const areaPoints = `${padL},${padT} ${linePoints} ${(padL + plotW).toFixed(1)},${padT}`;

  return `<svg viewBox="0 0 ${width} ${height}" class="chart-svg" xmlns="http://www.w3.org/2000/svg">
    <line x1="${padL}" y1="${padT}" x2="${padL + plotW}" y2="${padT}" stroke="#475569" stroke-width="1"/>
    <line x1="${padL}" y1="${padT + plotH}" x2="${padL + plotW}" y2="${padT + plotH}" stroke="#334155" stroke-dasharray="3,3" stroke-width="0.8"/>
    <polygon points="${areaPoints}" fill="#f43f5e" fill-opacity="0.22"/>
    <polyline points="${linePoints}" fill="none" stroke="#f43f5e" stroke-width="1.6" stroke-linejoin="round"/>
    <text x="${padL - 8}" y="${padT + 4}" fill="#94a3b8" text-anchor="end" font-size="10">0%</text>
    <text x="${padL - 8}" y="${padT + plotH + 3}" fill="#fb7185" text-anchor="end" font-size="10">${minV.toFixed(1)}%</text>
  </svg>`;
}

function buildMonteCarloSvg(mc: MonteCarloResult): string {
  const width = 760;
  const height = 210;
  const padL = 56;
  const padR = 16;
  const padT = 14;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const n = mc.bands.steps.length;

  if (n < 2) {
    return `<svg viewBox="0 0 ${width} ${height}" class="chart-svg"><text x="${width / 2}" y="${height / 2}" fill="#94a3b8" text-anchor="middle" font-size="12">Insufficient data</text></svg>`;
  }

  const all = [...mc.bands.p5, ...mc.bands.p95, mc.initialEquity];
  const minV = Math.min(...all);
  const maxV = Math.max(...all);
  const range = maxV - minV || 1;
  const toX = (i: number) => padL + (i / (n - 1)) * plotW;
  const toY = (v: number) => padT + (1 - (v - minV) / range) * plotH;

  const upper = mc.bands.p95.map((v, i) => `${toX(i).toFixed(1)},${toY(v).toFixed(1)}`);
  const lower = [...mc.bands.p5].reverse().map((v, idx) => {
    const i = n - 1 - idx;
    return `${toX(i).toFixed(1)},${toY(v).toFixed(1)}`;
  });
  const bandPoly = [...upper, ...lower].join(' ');
  const p50Line = mc.bands.p50.map((v, i) => `${toX(i).toFixed(1)},${toY(v).toFixed(1)}`).join(' ');
  const p95Line = upper.join(' ');
  const p5Line = mc.bands.p5.map((v, i) => `${toX(i).toFixed(1)},${toY(v).toFixed(1)}`).join(' ');
  const baseY = toY(mc.initialEquity).toFixed(1);

  return `<svg viewBox="0 0 ${width} ${height}" class="chart-svg" xmlns="http://www.w3.org/2000/svg">
    <line x1="${padL}" y1="${baseY}" x2="${padL + plotW}" y2="${baseY}" stroke="#64748b" stroke-dasharray="4,4" stroke-width="1"/>
    <polygon points="${bandPoly}" fill="#38bdf8" fill-opacity="0.16"/>
    <polyline points="${p95Line}" fill="none" stroke="#38bdf8" stroke-width="1.3" stroke-opacity="0.8"/>
    <polyline points="${p5Line}" fill="none" stroke="#f43f5e" stroke-width="1.3" stroke-opacity="0.8"/>
    <polyline points="${p50Line}" fill="none" stroke="#10b981" stroke-width="2.2"/>
    <text x="${padL - 8}" y="${padT + 4}" fill="#38bdf8" text-anchor="end" font-size="10">${esc(formatUsd(maxV, { decimals: 0 }))}</text>
    <text x="${padL - 8}" y="${Number(baseY) + 3}" fill="#cbd5e1" text-anchor="end" font-size="10">${esc(formatUsd(mc.initialEquity, { decimals: 0 }))}</text>
    <text x="${padL - 8}" y="${padT + plotH + 3}" fill="#fb7185" text-anchor="end" font-size="10">${esc(formatUsd(minV, { decimals: 0 }))}</text>
    <text x="${padL + plotW}" y="${height - 6}" fill="#94a3b8" text-anchor="end" font-size="10">P95 (blue) · P50 (green) · P5 (red)</text>
  </svg>`;
}

export function generateHtmlReport(input: HtmlReportInput): string {
  const {
    datasetLabel,
    exchangeLabel,
    initialCapital,
    ddMode,
    metrics,
    walkForward,
    stress,
    monteCarlo,
    attribution,
    kelly,
    generatedAt = new Date(),
  } = input;

  const curve = ddMode === 'fixed' ? metrics.equityCurveFixed : metrics.equityCurvePeak;
  const maxDdPct = ddMode === 'fixed' ? metrics.maxDrawdownPctFixed : metrics.maxDrawdownPctPeak;
  const returnPct = initialCapital > 0 ? (metrics.totalPnlUsd / initialCapital) * 100 : 0;

  const equitySvg = buildEquitySvg(
    curve.map((p) => p.equity),
    initialCapital,
  );
  const ddSvg = buildDrawdownSvg(curve.map((p) => p.drawdownPct));
  const mcSvg = buildMonteCarloSvg(monteCarlo);

  const statusColor =
    walkForward.status === 'HEALTHY'
      ? '#10b981'
      : walkForward.status === 'WATCH'
        ? '#f59e0b'
        : '#f43f5e';

  const topDropsRows = stress.topKDrops
    .map(
      (d) => `<tr>
        <td>Without Top ${d.k}</td>
        <td class="num ${d.totalPnlUsd >= 0 ? 'pos' : 'neg'}">${esc(formatUsd(d.totalPnlUsd, { signed: true }))}</td>
        <td class="num">${esc(formatProfitFactor(d.profitFactor))}</td>
        <td class="num">${esc(formatPct(d.pnlRetentionPct))}</td>
      </tr>`,
    )
    .join('');

  const frictionRows = stress.frictionCurve
    .map(
      (f) => `<tr>
        <td>+${f.extraBpsPerSide} bps/side (${f.extraBpsPerSide * 2} RT)</td>
        <td class="num ${f.adjustedPnlUsd >= 0 ? 'pos' : 'neg'}">${esc(formatUsd(f.adjustedPnlUsd, { signed: true }))}</td>
        <td class="num">${esc(formatProfitFactor(f.profitFactor))}</td>
        <td class="num">${esc(formatUsd(f.expectancyUsd, { signed: true }))}</td>
      </tr>`,
    )
    .join('');

  const attrRows = attribution.bySymbolSide
    .slice(0, 20)
    .map(
      (b) => `<tr>
        <td>${esc(b.key)}</td>
        <td class="num">${b.count}</td>
        <td class="num ${b.pnlUsd >= 0 ? 'pos' : 'neg'}">${esc(formatUsd(b.pnlUsd, { signed: true }))}</td>
        <td class="num">${esc(formatPct(b.winRate * 100))}</td>
        <td class="num">${esc(formatProfitFactor(b.profitFactor))}</td>
      </tr>`,
    )
    .join('');

  const holdRows = attribution.byHoldDuration
    .map(
      (b) => `<tr>
        <td>${esc(b.key)}</td>
        <td class="num">${b.count}</td>
        <td class="num ${b.pnlUsd >= 0 ? 'pos' : 'neg'}">${esc(formatUsd(b.pnlUsd, { signed: true }))}</td>
        <td class="num">${esc(formatPct(b.winRate * 100))}</td>
      </tr>`,
    )
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(APP_NAME)} Audit Report — ${esc(datasetLabel)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px;
      background: #020617;
      color: #e2e8f0;
      font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      line-height: 1.45;
    }
    .wrap { max-width: 860px; margin: 0 auto; }
    header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 1px solid #1e293b;
      padding-bottom: 16px;
      margin-bottom: 20px;
      gap: 16px;
    }
    h1 { margin: 0; font-size: 22px; color: #fff; letter-spacing: -0.02em; }
    h2 { margin: 22px 0 10px; font-size: 13px; text-transform: uppercase; letter-spacing: 0.08em; color: #94a3b8; }
    .meta { font-size: 12px; color: #94a3b8; margin-top: 4px; }
    .badge {
      display: inline-block;
      border: 1px solid rgba(16,185,129,0.4);
      background: rgba(16,185,129,0.12);
      color: #6ee7b7;
      font-size: 11px;
      font-weight: 600;
      padding: 4px 10px;
      border-radius: 999px;
      white-space: nowrap;
    }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 10px;
      margin-bottom: 16px;
    }
    .card {
      background: #0f172a;
      border: 1px solid #1e293b;
      border-radius: 10px;
      padding: 12px 14px;
    }
    .kpi-label { font-size: 11px; color: #94a3b8; }
    .kpi-val { font-size: 18px; font-weight: 700; margin-top: 3px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; }
    .pos { color: #34d399; }
    .neg { color: #fb7185; }
    .chart-svg { width: 100%; height: auto; display: block; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { padding: 7px 10px; border-bottom: 1px solid #1e293b; text-align: left; }
    th { font-size: 10px; text-transform: uppercase; letter-spacing: 0.06em; color: #94a3b8; background: #0b1220; }
    td.num, th.num { text-align: right; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .status-pill { display: inline-block; padding: 2px 9px; border-radius: 999px; font-size: 11px; font-weight: 700; color: #020617; background: ${statusColor}; }
    footer {
      margin-top: 28px;
      padding-top: 14px;
      border-top: 1px solid #1e293b;
      font-size: 11px;
      color: #64748b;
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
    }
    @media print {
      body { background: #ffffff; color: #0f172a; padding: 12px; }
      .card { background: #f8fafc; border-color: #cbd5e1; break-inside: avoid; }
      h1 { color: #0f172a; }
      h2 { color: #475569; }
      th { background: #f1f5f9; color: #334155; }
      th, td { border-color: #cbd5e1; }
      .pos { color: #059669; }
      .neg { color: #e11d48; }
      .badge { border-color: #059669; color: #065f46; background: #ecfdf5; }
      header, footer { border-color: #cbd5e1; }
      .kpi-label, .meta, footer { color: #475569; }
    }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div>
        <h1>${esc(APP_NAME)} Pro — Futures Strategy Audit Report</h1>
        <div class="meta">
          Dataset: <strong>${esc(datasetLabel)}</strong> · Format: ${esc(exchangeLabel)} ·
          Trades: ${metrics.tradeCount} · Initial Capital: ${esc(formatUsd(initialCapital))} ·
          DD Mode: ${ddMode === 'fixed' ? 'Fixed Initial' : 'Peak Equity'}
        </div>
        <div class="meta">Generated ${esc(generatedAt.toISOString().replace('T', ' ').slice(0, 19))} UTC · 100% Offline Local Report</div>
      </div>
      <span class="badge">${esc(APP_NAME)} v${esc(APP_VERSION)}</span>
    </header>

    <div class="kpi-grid">
      <div class="card">
        <div class="kpi-label">Net PnL (${esc(formatPct(returnPct, { signed: true }))})</div>
        <div class="kpi-val ${metrics.totalPnlUsd >= 0 ? 'pos' : 'neg'}">${esc(formatUsd(metrics.totalPnlUsd, { signed: true }))}</div>
      </div>
      <div class="card">
        <div class="kpi-label">Profit Factor</div>
        <div class="kpi-val">${esc(formatProfitFactor(metrics.profitFactor))}</div>
      </div>
      <div class="card">
        <div class="kpi-label">Win Rate</div>
        <div class="kpi-val">${esc(formatPct(metrics.winRate * 100))}</div>
      </div>
      <div class="card">
        <div class="kpi-label">Max Drawdown</div>
        <div class="kpi-val neg">-${esc(formatPct(Math.abs(maxDdPct)))}</div>
      </div>
      <div class="card">
        <div class="kpi-label">Expectancy / Trade</div>
        <div class="kpi-val ${metrics.expectancyUsd >= 0 ? 'pos' : 'neg'}">${esc(formatUsd(metrics.expectancyUsd, { signed: true }))}</div>
      </div>
      <div class="card">
        <div class="kpi-label">SQN / Calmar</div>
        <div class="kpi-val">${metrics.sqn.toFixed(2)} / ${metrics.calmarRatio === Infinity ? '∞' : metrics.calmarRatio.toFixed(2)}</div>
      </div>
      <div class="card">
        <div class="kpi-label">Payoff Ratio</div>
        <div class="kpi-val">${metrics.payoffRatio === Infinity ? '∞' : metrics.payoffRatio.toFixed(2)}</div>
      </div>
      <div class="card">
        <div class="kpi-label">Fees / Funding</div>
        <div class="kpi-val">${esc(formatUsd(metrics.totalFeesUsd))}</div>
      </div>
    </div>

    <h2>Equity &amp; Underwater Drawdown</h2>
    <div class="card" style="margin-bottom:10px">${equitySvg}</div>
    <div class="card">${ddSvg}</div>

    <h2>Walk-Forward Overfitting Check (${Math.round(walkForward.splitRatio * 100)}% IS / ${100 - Math.round(walkForward.splitRatio * 100)}% OOS)</h2>
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px;">
        <span>Edge Drift Risk Score: <strong>${Math.round(walkForward.edgeDriftScore)} / 100</strong></span>
        <span class="status-pill">${esc(walkForward.status)}</span>
      </div>
      <table>
        <thead><tr><th>Window</th><th class="num">Trades</th><th class="num">PnL</th><th class="num">Profit Factor</th><th class="num">Win Rate</th><th class="num">Max DD</th></tr></thead>
        <tbody>
          <tr>
            <td>In-Sample (IS)</td>
            <td class="num">${walkForward.is.count}</td>
            <td class="num ${walkForward.is.pnlUsd >= 0 ? 'pos' : 'neg'}">${esc(formatUsd(walkForward.is.pnlUsd, { signed: true }))}</td>
            <td class="num">${esc(formatProfitFactor(walkForward.is.profitFactor))}</td>
            <td class="num">${esc(formatPct(walkForward.is.winRate * 100))}</td>
            <td class="num neg">-${esc(formatPct(Math.abs(walkForward.is.maxDrawdownPct)))}</td>
          </tr>
          <tr>
            <td>Out-of-Sample (OOS)</td>
            <td class="num">${walkForward.oos.count}</td>
            <td class="num ${walkForward.oos.pnlUsd >= 0 ? 'pos' : 'neg'}">${esc(formatUsd(walkForward.oos.pnlUsd, { signed: true }))}</td>
            <td class="num">${esc(formatProfitFactor(walkForward.oos.profitFactor))}</td>
            <td class="num">${esc(formatPct(walkForward.oos.winRate * 100))}</td>
            <td class="num neg">-${esc(formatPct(Math.abs(walkForward.oos.maxDrawdownPct)))}</td>
          </tr>
        </tbody>
      </table>
      <p class="meta" style="margin-top:8px">${esc(walkForward.summary)}</p>
    </div>

    <h2>Stress Testing (Outlier Removal &amp; Friction Sensitivity)</h2>
    <div class="grid-2">
      <div class="card">
        <div class="kpi-label" style="margin-bottom:8px">Top Lucky-Trade Removal · Luck Dependency: <strong>${esc(stress.luckDependencyFlag)}</strong></div>
        <table>
          <thead><tr><th>Scenario</th><th class="num">Net PnL</th><th class="num">PF</th><th class="num">Kept</th></tr></thead>
          <tbody>${topDropsRows}</tbody>
        </table>
      </div>
      <div class="card">
        <div class="kpi-label" style="margin-bottom:8px">Extra Slippage / Fees · Breakeven: <strong>${stress.breakevenExtraBps === null ? '> 20 bps/side' : `${stress.breakevenExtraBps.toFixed(1)} bps/side`}</strong></div>
        <table>
          <thead><tr><th>Extra Friction</th><th class="num">Adj. PnL</th><th class="num">PF</th><th class="num">Exp.</th></tr></thead>
          <tbody>${frictionRows}</tbody>
        </table>
      </div>
    </div>

    <h2>Monte Carlo Simulation (${monteCarlo.runs.toLocaleString()} Runs · ${esc(monteCarlo.mode)} · Seed #${monteCarlo.seed})</h2>
    <div class="card" style="margin-bottom:10px">${mcSvg}</div>
    <div class="kpi-grid">
      <div class="card">
        <div class="kpi-label">Ruin Risk (-${monteCarlo.ruinThresholdPct}% DD)</div>
        <div class="kpi-val neg">${esc(formatPct(monteCarlo.ruinProbability * 100))}</div>
      </div>
      <div class="card">
        <div class="kpi-label">Target Hit (+${monteCarlo.targetReturnPct}%)</div>
        <div class="kpi-val pos">${esc(formatPct(monteCarlo.targetProbability * 100))}</div>
      </div>
      <div class="card">
        <div class="kpi-label">P5 / P50 / P95 Final</div>
        <div class="kpi-val" style="font-size:13px">${esc(formatUsd(monteCarlo.p5FinalEquity, { decimals: 0 }))} / ${esc(formatUsd(monteCarlo.medianFinalEquity, { decimals: 0 }))} / ${esc(formatUsd(monteCarlo.p95FinalEquity, { decimals: 0 }))}</div>
      </div>
      <div class="card">
        <div class="kpi-label">1/4 Kelly Risk / Liq Buffer</div>
        <div class="kpi-val" style="font-size:14px">${esc(formatUsd(kelly.suggestedRiskUsd, { decimals: 0 }))} / ${esc(formatPct(kelly.estimatedLiqBufferPct))}</div>
      </div>
    </div>

    <h2>Symbol × Side &amp; Hold Duration Attribution</h2>
    <div class="grid-2">
      <div class="card">
        <table>
          <thead><tr><th>Symbol × Side</th><th class="num">Trades</th><th class="num">PnL</th><th class="num">WR</th><th class="num">PF</th></tr></thead>
          <tbody>${attrRows}</tbody>
        </table>
      </div>
      <div class="card">
        <table>
          <thead><tr><th>Hold Window</th><th class="num">Trades</th><th class="num">PnL</th><th class="num">WR</th></tr></thead>
          <tbody>${holdRows}</tbody>
        </table>
      </div>
    </div>

    <footer>
      <span>${esc(DISCLAIMER_TEXT)}</span>
      <span>${esc(APP_NAME)} · 100% Local-First (0 Bytes Uploaded)</span>
    </footer>
  </div>
</body>
</html>`;
}

export function downloadHtmlReport(input: HtmlReportInput): void {
  const html = generateHtmlReport(input);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const slug = input.datasetLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'audit';
  const datePart = (input.generatedAt ?? new Date()).toISOString().slice(0, 10);
  const a = document.createElement('a');
  a.href = url;
  a.download = `perpaudit-report-${slug}-${datePart}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
