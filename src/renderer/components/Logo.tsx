import type { JSX } from 'react';

export function Logo({ size = 38 }: { size?: number }): JSX.Element {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      role="img"
      aria-label="KadrFit"
      className="logo"
    >
      <defs>
        <linearGradient id="rd-logo-gradient" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#15826F" />
          <stop offset="1" stopColor="#0A5246" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="36" height="36" rx="10" fill="url(#rd-logo-gradient)" />
      <g fill="none" stroke="#ffffff" strokeWidth="2.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 28 28 12" />
        <path d="M22 11h7v7" />
        <path d="M18 29h-7v-7" />
      </g>
    </svg>
  );
}
