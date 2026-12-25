import React, { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Crown,
  FlaskConical,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { verifyLicenseKey } from '../license/verifier';
import {
  ACTIVATE_URL,
  APP_NAME,
  APP_VERSION,
  DISCLAIMER_TEXT,
  PRIVACY_URL,
  PRO_PRICE_LABEL,
} from './constants';
import { LogoMark } from './Logo';
import { loadStoredLicenseKey } from './storage';

function openWorkbench(query = ''): void {
  const path = `index.html${query}`;
  if (
    typeof chrome !== 'undefined' &&
    chrome.runtime?.getURL &&
    chrome.tabs?.create
  ) {
    chrome.tabs.create({ url: chrome.runtime.getURL(path) });
    window.close();
    return;
  }
  window.open(path, '_blank', 'noopener,noreferrer');
}

export const PopupApp: React.FC = () => {
  const [isPro, setIsPro] = useState(false);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const key = await loadStoredLicenseKey();
      if (key) {
        const res = await verifyLicenseKey(key);
        if (active) setIsPro(res.valid);
      }
      if (active) setChecked(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="w-[340px] bg-slate-950 p-4 text-slate-100">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <LogoMark size={34} />
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-bold tracking-tight text-white">{APP_NAME}</span>
              <span className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                v{APP_VERSION}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">Futures Backtest &amp; Risk Audit</p>
          </div>
        </div>

        {checked && (
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
              isPro
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            {isPro && <Crown className="h-2.5 w-2.5" />}
            {isPro ? 'Pro' : 'Free'}
          </span>
        )}
      </div>

      {/* Privacy badge */}
      <div className="mt-4 flex items-center gap-2.5 rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-3 py-2.5">
        <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
        <div className="min-w-0">
          <div className="text-[11px] font-semibold text-emerald-300">
            100% Local-First · 0 Bytes Uploaded
          </div>
          <p className="text-[10px] leading-snug text-slate-400">
            CSV parsing, Monte Carlo &amp; license checks run completely offline inside your browser.
          </p>
        </div>
      </div>

      {/* Actions */}
      <div className="mt-4 space-y-2">
        <button
          type="button"
          onClick={() => openWorkbench()}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
        >
          Open Audit Workbench
          <ArrowUpRight className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => openWorkbench('?sample=1')}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
        >
          <FlaskConical className="h-3.5 w-3.5 text-emerald-400" />
          Load Sample &amp; Preview
        </button>
      </div>

      {/* Upgrade link when Free */}
      {checked && !isPro && (
        <a
          href={ACTIVATE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 text-[11px] text-slate-300 transition hover:border-emerald-500/40 hover:text-white"
        >
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
            Unlock Pro ({PRO_PRICE_LABEL} one-time)
          </span>
          <ArrowUpRight className="h-3 w-3 text-slate-500" />
        </a>
      )}

      {/* Footer */}
      <div className="mt-4 border-t border-slate-800/80 pt-2.5 text-center">
        <p className="text-[10px] leading-snug text-slate-500">{DISCLAIMER_TEXT}</p>
        <a
          href={PRIVACY_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1 inline-block text-[10px] text-slate-500 underline-offset-2 hover:text-slate-300 hover:underline"
        >
          Privacy Policy
        </a>
      </div>
    </div>
  );
};
