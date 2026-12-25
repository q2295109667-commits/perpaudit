import React, { useState } from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  Crown,
  KeyRound,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { LicensePayload } from '../engine/types';
import { verifyLicenseKey } from '../license/verifier';
import {
  ACTIVATE_URL,
  CHAIN_LABELS,
  PRO_PRICE_LABEL,
} from './constants';
import { clearStoredLicenseKey, saveStoredLicenseKey } from './storage';

interface LicenseModalProps {
  open: boolean;
  isPro: boolean;
  licensePayload: LicensePayload | null;
  onClose: () => void;
  onUnlocked: (key: string, payload: LicensePayload) => void;
  onCleared: () => void;
}

export const LicenseModal: React.FC<LicenseModalProps> = ({
  open,
  isPro,
  licensePayload,
  onClose,
  onUnlocked,
  onCleared,
}) => {
  const [keyInput, setKeyInput] = useState('');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  if (!open) return null;

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = keyInput.trim();
    if (!trimmed) {
      setError('Paste your PA1.<payload>.<signature> license key first.');
      return;
    }
    setChecking(true);
    setError(null);
    setSuccess(false);
    try {
      const result = await verifyLicenseKey(trimmed);
      if (!result.valid || !result.payload) {
        setError(result.error || 'License signature could not be verified offline.');
        return;
      }
      await saveStoredLicenseKey(trimmed);
      setSuccess(true);
      setKeyInput('');
      onUnlocked(trimmed, result.payload);
    } catch {
      setError('Unexpected verification error. Check the key format and try again.');
    } finally {
      setChecking(false);
    }
  };

  const handleClear = async () => {
    await clearStoredLicenseKey();
    setSuccess(false);
    setError(null);
    onCleared();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
              <Crown className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">
                {isPro ? 'PerpAudit Pro Active' : `Activate PerpAudit Pro — ${PRO_PRICE_LABEL}`}
              </h2>
              <p className="text-[11px] text-slate-400">
                Lifetime one-time unlock · Offline Ed25519 signature check
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Close license modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 px-6 py-5">
          {isPro && licensePayload ? (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
                Pro License Verified Offline
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div>
                  <dt className="text-slate-400">Network</dt>
                  <dd className="font-medium text-slate-100">
                    {CHAIN_LABELS[licensePayload.chain] ?? `Chain ${licensePayload.chain}`}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-400">Issued</dt>
                  <dd className="font-mono text-slate-100">
                    {new Date(licensePayload.iat * 1000).toISOString().slice(0, 10)}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-slate-400">Wallet</dt>
                  <dd className="truncate font-mono text-[11px] text-slate-200">
                    {licensePayload.wallet}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-slate-400">Transaction</dt>
                  <dd className="truncate font-mono text-[11px] text-slate-200">
                    {licensePayload.tx}
                  </dd>
                </div>
              </dl>

              <button
                type="button"
                onClick={handleClear}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950/60 px-3 py-1.5 text-xs text-slate-300 hover:border-rose-500/40 hover:text-rose-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove License from This Browser
              </button>
            </div>
          ) : (
            <>
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                <div className="text-xs font-semibold text-white">What Pro Unlocks (Lifetime)</div>
                <ul className="mt-2 grid grid-cols-1 gap-1.5 text-[11px] text-slate-300 sm:grid-cols-2">
                  <li>• Unlimited trades (no 50-trade cap)</li>
                  <li>• OKX, Binance, Bybit &amp; Hyperliquid auto-detect</li>
                  <li>• Edge Drift overfitting score &amp; SQN / Calmar</li>
                  <li>• Top 1/3/5 drop &amp; 0–20 bps slippage stress</li>
                  <li>• 1,000–5,000 run Monte Carlo bands + 1/4 Kelly</li>
                  <li>• Symbol × Side, 7×24 UTC heatmap &amp; PDF export</li>
                </ul>
                <a
                  href={ACTIVATE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
                >
                  Pay {PRO_PRICE_LABEL} on Base / Arbitrum / Polygon
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
                <p className="mt-2 text-center text-[10px] text-slate-500">
                  Opens our separate HTTPS activation page. Zero wallet code runs inside the extension.
                </p>
              </div>

              <form onSubmit={handleVerify} className="space-y-3">
                <label className="block">
                  <span className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-200">
                    <KeyRound className="h-3.5 w-3.5 text-emerald-400" />
                    Already have a license key? Paste it below
                  </span>
                  <textarea
                    rows={3}
                    value={keyInput}
                    onChange={(e) => {
                      setKeyInput(e.target.value);
                      setError(null);
                    }}
                    placeholder="PA1.eyJ2IjoxLCJ0aWVyIjoicHJvIi4uLn0u..."
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-[11px] text-slate-100 placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
                  />
                </label>

                {error && (
                  <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                    {error}
                  </div>
                )}

                {success && (
                  <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                    Pro unlocked! All analytics and export features are now active.
                  </div>
                )}

                <div className="flex items-center justify-between pt-1">
                  <span className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                    <ShieldCheck className="h-3 w-3 text-emerald-400" />
                    Verified 100% offline via Ed25519
                  </span>
                  <button
                    type="submit"
                    disabled={checking}
                    className="rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-4 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25 disabled:opacity-50"
                  >
                    {checking ? 'Verifying…' : 'Verify & Unlock Offline'}
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
