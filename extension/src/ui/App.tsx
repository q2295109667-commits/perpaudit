import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Columns3,
  Crown,
  Download,
  FlaskConical,
  Lock,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  SAMPLE_INITIAL_CAPITAL,
  computeAttribution,
  computeKelly,
  computeMetrics,
  computeStress,
  computeWalkForward,
  getSampleTrades,
  parseTradesCsv,
  parseWithColumnMapping,
  runMonteCarlo,
} from '../engine';
import type {
  ColumnMapping,
  LicensePayload,
  MonteCarloMode,
  NormalizedTrade,
  ParsedCsvResult,
} from '../engine/types';
import { verifyLicenseKey } from '../license/verifier';
import { downloadHtmlReport } from '../export/htmlReport';
import { AttributionSection } from './AttributionSection';
import { ColumnMapperModal } from './ColumnMapperModal';
import {
  APP_NAME,
  DEFAULT_INITIAL_CAPITAL,
  DISCLAIMER_TEXT,
  FREE_MC_RUNS,
  FREE_TRADE_LIMIT,
  PRIVACY_URL,
  PRO_EXCHANGES,
  PRO_PRICE_LABEL,
} from './constants';
import { EmptyState } from './EmptyState';
import { LicenseModal } from './LicenseModal';
import { LogoMark } from './Logo';
import { MonteCarloSection } from './MonteCarloSection';
import { OverviewSection } from './OverviewSection';
import { loadStoredLicenseKey } from './storage';
import { WalkForwardSection } from './WalkForwardSection';

type ActiveTab = 'all' | 'overview' | 'walkforward' | 'montecarlo' | 'attribution';

export const App: React.FC = () => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // License state
  const [isPro, setIsPro] = useState(false);
  const [licensePayload, setLicensePayload] = useState<LicensePayload | null>(null);
  const [licenseModalOpen, setLicenseModalOpen] = useState(false);

  // Data state
  const [rawCsv, setRawCsv] = useState<string>('');
  const [parsed, setParsed] = useState<ParsedCsvResult | null>(null);
  const [datasetLabel, setDatasetLabel] = useState<string>('');
  const [isSample, setIsSample] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [mapperOpen, setMapperOpen] = useState(false);

  // Analysis parameters
  const [initialCapital, setInitialCapital] = useState<number>(DEFAULT_INITIAL_CAPITAL);
  const [ddMode, setDdMode] = useState<'fixed' | 'peak'>('peak');
  const [splitRatio, setSplitRatio] = useState<number>(0.6);
  const [extraBps, setExtraBps] = useState<number>(0);
  const [mcRuns, setMcRuns] = useState<number>(1000);
  const [mcMode, setMcMode] = useState<MonteCarloMode>('bootstrap');
  const [activeTab, setActiveTab] = useState<ActiveTab>('all');

  const handleLoadSample = useCallback(() => {
    const sampleTrades = getSampleTrades();
    setRawCsv('');
    setIsSample(true);
    setUploadError(null);
    setDatasetLabel('Sample Perp Portfolio (120 Trades)');
    setInitialCapital(SAMPLE_INITIAL_CAPITAL);
    setParsed({
      exchange: 'generic',
      detectedLabel: 'Sample Dataset (5 Perp Pairs)',
      trades: sampleTrades,
      headers: [],
      sampleRows: [],
      warnings: [],
      requiresMapping: false,
    });
  }, []);

  // Load saved license offline on boot & handle ?sample=1 from popup
  useEffect(() => {
    let mounted = true;
    (async () => {
      const savedKey = await loadStoredLicenseKey();
      if (savedKey) {
        const res = await verifyLicenseKey(savedKey);
        if (mounted && res.valid && res.payload) {
          setIsPro(true);
          setLicensePayload(res.payload);
        }
      }
    })();

    const params = new URLSearchParams(window.location.search);
    if (params.get('sample') === '1') {
      handleLoadSample();
    }

    return () => {
      mounted = false;
    };
  }, [handleLoadSample]);

  const handleFileSelected = useCallback((file: File) => {
    setUploadError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      if (!text.trim()) {
        setUploadError('The selected CSV file is empty.');
        return;
      }
      const res = parseTradesCsv(text);
      setRawCsv(text);
      setIsSample(false);
      setDatasetLabel(file.name);
      setParsed(res);
      if (res.requiresMapping || res.trades.length === 0) {
        setMapperOpen(true);
      }
    };
    reader.onerror = () => {
      setUploadError('Could not read the selected file. Please try again.');
    };
    reader.readAsText(file);
  }, []);

  const handleApplyMapping = useCallback(
    (mapping: ColumnMapping) => {
      if (!rawCsv) {
        setMapperOpen(false);
        return;
      }
      const remapped = parseWithColumnMapping(rawCsv, mapping);
      setParsed(remapped);
      setMapperOpen(false);
      if (remapped.trades.length === 0) {
        setUploadError('No valid trades were parsed with that column mapping. Try adjusting Symbol / PnL.');
      } else {
        setUploadError(null);
      }
    },
    [rawCsv],
  );

  // Free vs Pro trade gating (Sample dataset loads full 120 trades for rich preview!)
  const isProExchangeBlocked = Boolean(
    parsed && !isSample && !isPro && PRO_EXCHANGES.has(parsed.exchange),
  );
  const wasCapped = Boolean(
    parsed && !isSample && !isPro && parsed.trades.length > FREE_TRADE_LIMIT,
  );

  const activeTrades: NormalizedTrade[] = useMemo(() => {
    if (!parsed) return [];
    if (isSample || isPro) return parsed.trades;
    return parsed.trades.slice(0, FREE_TRADE_LIMIT);
  }, [parsed, isSample, isPro]);

  // Memoized quantitative computations
  const metrics = useMemo(
    () => computeMetrics(activeTrades, initialCapital),
    [activeTrades, initialCapital],
  );
  const walkForward = useMemo(
    () => computeWalkForward(activeTrades, splitRatio, initialCapital),
    [activeTrades, splitRatio, initialCapital],
  );
  const stress = useMemo(
    () => computeStress(activeTrades, extraBps, initialCapital),
    [activeTrades, extraBps, initialCapital],
  );
  const effectiveMcRuns = isPro ? mcRuns : FREE_MC_RUNS;
  const monteCarlo = useMemo(
    () =>
      runMonteCarlo(activeTrades, {
        runs: effectiveMcRuns,
        mode: mcMode,
        initialEquity: initialCapital,
        ruinThresholdPct: 30,
        targetReturnPct: 50,
        seed: 20260420,
      }),
    [activeTrades, effectiveMcRuns, mcMode, initialCapital],
  );
  const attribution = useMemo(
    () => computeAttribution(activeTrades),
    [activeTrades],
  );
  const kelly = useMemo(
    () => computeKelly(metrics, initialCapital, 2.0, 5),
    [metrics, initialCapital],
  );

  const handleExportReport = () => {
    if (!isPro) {
      setLicenseModalOpen(true);
      return;
    }
    if (!parsed || activeTrades.length === 0) return;
    downloadHtmlReport({
      datasetLabel,
      exchangeLabel: parsed.detectedLabel,
      initialCapital,
      ddMode,
      metrics,
      walkForward,
      stress,
      monteCarlo,
      attribution,
      kelly,
    });
  };

  const hasData = parsed !== null && activeTrades.length > 0;

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      {/* Hidden global file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFileSelected(file);
          e.target.value = '';
        }}
      />

      {/* Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-3">
            <LogoMark size={30} />
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold tracking-tight text-white">{APP_NAME}</span>
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                  <ShieldCheck className="h-3 w-3" />
                  0 Bytes Uploaded
                </span>
              </div>
              {hasData && (
                <div className="flex items-center gap-2 text-[10px] text-slate-400">
                  <span className="max-w-[200px] truncate font-mono text-slate-300">
                    {datasetLabel}
                  </span>
                  <span>·</span>
                  <span>{parsed.detectedLabel}</span>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Upload / Replace CSV */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
            >
              <Upload className="h-3.5 w-3.5 text-emerald-400" />
              {hasData ? 'Replace CSV' : 'Upload CSV'}
            </button>

            {/* Load Sample */}
            <button
              type="button"
              onClick={handleLoadSample}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
            >
              <FlaskConical className="h-3.5 w-3.5 text-sky-400" />
              Load Sample
            </button>

            {/* Remap Columns (only when CSV headers exist) */}
            {parsed && parsed.headers.length > 0 && (
              <button
                type="button"
                onClick={() => setMapperOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
                title="Remap CSV columns"
              >
                <Columns3 className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">Remap</span>
              </button>
            )}

            {/* Initial Capital Input */}
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs">
              <span className="text-[10px] uppercase text-slate-400">Capital</span>
              <span className="text-slate-500">$</span>
              <input
                type="number"
                min={10}
                step={100}
                value={initialCapital}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val) && val > 0) setInitialCapital(val);
                }}
                className="w-20 bg-transparent font-mono text-xs text-white tabular-nums focus:outline-none"
              />
            </label>

            {/* Fixed vs Peak DD toggle */}
            <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setDdMode('fixed')}
                className={`rounded-md px-2 py-1 font-medium transition ${
                  ddMode === 'fixed' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Fixed DD
              </button>
              <button
                type="button"
                onClick={() => setDdMode('peak')}
                className={`rounded-md px-2 py-1 font-medium transition ${
                  ddMode === 'peak' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Peak DD
              </button>
            </div>

            {/* Export HTML/PDF Report */}
            <button
              type="button"
              onClick={handleExportReport}
              disabled={!hasData}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/40 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
              title={isPro ? 'Download standalone offline HTML/PDF report' : 'Pro feature'}
            >
              {isPro ? (
                <Download className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Lock className="h-3 w-3 text-slate-400" />
              )}
              Export Report
            </button>

            {/* License / Pro Button */}
            <button
              type="button"
              onClick={() => setLicenseModalOpen(true)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                isPro
                  ? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                  : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
              }`}
            >
              {isPro ? (
                <>
                  <Crown className="h-3.5 w-3.5" />
                  Pro Active
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  Activate Pro ({PRO_PRICE_LABEL})
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6">
        {!hasData ? (
          <EmptyState
            onFileSelected={handleFileSelected}
            onLoadSample={handleLoadSample}
            onOpenLicense={() => setLicenseModalOpen(true)}
            isPro={isPro}
            errorMessage={uploadError}
          />
        ) : (
          <div className="space-y-6">
            {/* Free tier banners */}
            {(isProExchangeBlocked || wasCapped) && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-100">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <div>
                    {isProExchangeBlocked ? (
                      <>
                        <strong>{parsed.detectedLabel}</strong> auto-detection is a Pro feature.
                        Showing a <strong>{Math.min(parsed.trades.length, FREE_TRADE_LIMIT)}-trade</strong> preview
                        so you can inspect your equity curve first.
                      </>
                    ) : (
                      <>
                        Free tier analyzes the first <strong>{FREE_TRADE_LIMIT} trades</strong> of{' '}
                        <strong>{parsed.trades.length}</strong> imported. Unlock Pro for unlimited
                        trades plus OKX, Binance, Bybit &amp; Hyperliquid auto-recognition.
                      </>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setLicenseModalOpen(true)}
                  className="shrink-0 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                >
                  Unlock Pro — {PRO_PRICE_LABEL}
                </button>
              </div>
            )}

            {/* Parser warnings */}
            {parsed.warnings.length > 0 && (
              <div className="rounded-lg border border-slate-800 bg-slate-900/70 px-4 py-2 text-[11px] text-slate-400">
                <strong className="text-slate-200">Parser note:</strong> {parsed.warnings[0]}
              </div>
            )}

            {/* Section View Tabs */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['all', 'All Sections'],
                    ['overview', '1. Overview'],
                    ['walkforward', '2. Walk-Forward & Stress'],
                    ['montecarlo', '3. Monte Carlo & Kelly'],
                    ['attribution', '4. Attribution & Heatmap'],
                  ] as Array<[ActiveTab, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveTab(id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                      activeTab === id
                        ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40'
                        : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                Analyzing {activeTrades.length} trade{activeTrades.length === 1 ? '' : 's'}
                {isSample && !isPro ? ' (full sample preview)' : ''}
              </span>
            </div>

            {(activeTab === 'all' || activeTab === 'overview') && (
              <OverviewSection
                metrics={metrics}
                initialCapital={initialCapital}
                ddMode={ddMode}
                isPro={isPro}
                onUnlock={() => setLicenseModalOpen(true)}
              />
            )}

            {(activeTab === 'all' || activeTab === 'walkforward') && (
              <WalkForwardSection
                walkForward={walkForward}
                stress={stress}
                splitRatio={splitRatio}
                onSplitRatioChange={setSplitRatio}
                extraBps={extraBps}
                onExtraBpsChange={setExtraBps}
                isPro={isPro}
                onUnlock={() => setLicenseModalOpen(true)}
              />
            )}

            {(activeTab === 'all' || activeTab === 'montecarlo') && (
              <MonteCarloSection
                monteCarlo={monteCarlo}
                kelly={kelly}
                mcRuns={mcRuns}
                onMcRunsChange={setMcRuns}
                mcMode={mcMode}
                onMcModeChange={setMcMode}
                isPro={isPro}
                onUnlock={() => setLicenseModalOpen(true)}
              />
            )}

            {(activeTab === 'all' || activeTab === 'attribution') && (
              <AttributionSection
                attribution={attribution}
                isPro={isPro}
                onUnlock={() => setLicenseModalOpen(true)}
              />
            )}
          </div>
        )}
      </main>

      {/* Mandatory Compliance Footer */}
      <footer className="mt-8 border-t border-slate-800/80 bg-slate-950 py-4">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 text-[11px] text-slate-500 sm:px-6">
          <span>{DISCLAIMER_TEXT}</span>
          <div className="flex items-center gap-4">
            <a
              href={PRIVACY_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-slate-300 hover:underline"
            >
              Privacy Policy
            </a>
            <span>100% Local-First · Chrome MV3</span>
          </div>
        </div>
      </footer>

      {/* Modals */}
      <ColumnMapperModal
        open={mapperOpen}
        headers={parsed?.headers ?? []}
        sampleRows={parsed?.sampleRows ?? []}
        fileName={datasetLabel}
        initialWarnings={parsed?.warnings ?? []}
        onClose={() => setMapperOpen(false)}
        onApply={handleApplyMapping}
      />

      <LicenseModal
        open={licenseModalOpen}
        isPro={isPro}
        licensePayload={licensePayload}
        onClose={() => setLicenseModalOpen(false)}
        onUnlocked={(_, payload) => {
          setIsPro(true);
          setLicensePayload(payload);
        }}
        onCleared={() => {
          setIsPro(false);
          setLicensePayload(null);
        }}
      />
    </div>
  );
};
