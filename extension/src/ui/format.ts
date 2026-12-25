export function formatUsd(value: number, opts?: { signed?: boolean; decimals?: number }): string {
  if (!Number.isFinite(value)) return '—';
  const decimals = opts?.decimals ?? (Math.abs(value) >= 1000 ? 0 : 2);
  const absFormatted = Math.abs(value).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  if (value < 0) return `-$${absFormatted}`;
  if (opts?.signed && value > 0) return `+$${absFormatted}`;
  return `$${absFormatted}`;
}

export function formatPct(value: number, opts?: { signed?: boolean; decimals?: number }): string {
  if (!Number.isFinite(value)) return '—';
  const decimals = opts?.decimals ?? 1;
  const absVal = Math.abs(value).toFixed(decimals);
  if (value < 0) return `-${absVal}%`;
  if (opts?.signed && value > 0) return `+${absVal}%`;
  return `${absVal}%`;
}

export function formatProfitFactor(pf: number): string {
  if (pf === Infinity) return '∞';
  if (!Number.isFinite(pf) || pf < 0) return '0.00';
  return pf.toFixed(2);
}

export function formatNumber(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return '—';
  return value.toFixed(decimals);
}

export function formatDateShort(ts: number): string {
  if (!Number.isFinite(ts) || ts <= 0) return '—';
  const d = new Date(ts);
  return d.toISOString().slice(5, 10);
}

export function formatDateTimeUtc(ts: number): string {
  if (!Number.isFinite(ts) || ts <= 0) return '—';
  const d = new Date(ts);
  return `${d.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

export function formatDurationHours(hours: number): string {
  if (!Number.isFinite(hours) || hours <= 0) return '0m';
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))}m`;
  if (hours < 48) return `${hours.toFixed(1)}h`;
  return `${(hours / 24).toFixed(1)}d`;
}

export function pnlTone(value: number): string {
  if (value > 0) return 'text-emerald-400';
  if (value < 0) return 'text-rose-400';
  return 'text-slate-300';
}

export function pfTone(pf: number): string {
  if (pf === Infinity || pf >= 1.5) return 'text-emerald-400';
  if (pf >= 1.1) return 'text-amber-300';
  return 'text-rose-400';
}
