import React from 'react';

interface LogoProps {
  size?: number;
  className?: string;
}

export const LogoMark: React.FC<LogoProps> = ({ size = 32, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="pa-bg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
        <stop stopColor="#0f172a" />
        <stop offset="1" stopColor="#020617" />
      </linearGradient>
      <linearGradient id="pa-line" x1="12" y1="44" x2="52" y2="17" gradientUnits="userSpaceOnUse">
        <stop stopColor="#10b981" />
        <stop offset="1" stopColor="#6ee7b7" />
      </linearGradient>
    </defs>
    <rect
      x="2"
      y="2"
      width="60"
      height="60"
      rx="14"
      fill="url(#pa-bg)"
      stroke="#10b981"
      strokeOpacity="0.55"
      strokeWidth="2.2"
    />
    <line x1="12" y1="22" x2="52" y2="22" stroke="#94a3b8" strokeOpacity="0.14" strokeWidth="1" />
    <line x1="12" y1="34" x2="52" y2="34" stroke="#94a3b8" strokeOpacity="0.14" strokeWidth="1" />
    <line x1="12" y1="46" x2="52" y2="46" stroke="#94a3b8" strokeOpacity="0.14" strokeWidth="1" />
    <rect x="14" y="47" width="4.5" height="6" rx="1.2" fill="#10b981" fillOpacity="0.28" />
    <rect x="22" y="44" width="4.5" height="9" rx="1.2" fill="#10b981" fillOpacity="0.28" />
    <rect x="30" y="41" width="4.5" height="12" rx="1.2" fill="#10b981" fillOpacity="0.28" />
    <rect x="38" y="35" width="4.5" height="18" rx="1.2" fill="#10b981" fillOpacity="0.28" />
    <rect x="46" y="30" width="4.5" height="23" rx="1.2" fill="#10b981" fillOpacity="0.28" />
    <path
      d="M12 43L22 36L29.5 40.5L40 24.5L46 28.5L52.5 17.5"
      stroke="url(#pa-line)"
      strokeWidth="3.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="52.5" cy="17.5" r="3.4" fill="#ecfdf5" />
  </svg>
);
