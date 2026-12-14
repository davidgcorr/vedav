import type { ReactNode } from "react";

const symbols: Record<string, ReactNode> = {
  "type-in": (
    <>
      <path d="M3 5h10M8 5v14M17 7v10M14 14l3 3 3-3" />
      <path d="M14 20h7" strokeDasharray="1 2" />
    </>
  ),
  "type-out": (
    <>
      <path d="M3 5h10M8 5v14M17 17V7M14 10l3-3 3 3" />
      <path d="M14 20h7" strokeDasharray="1 2" />
    </>
  ),
  "fade-in": (
    <>
      <rect x="3" y="4" width="13" height="16" rx="2" opacity=".4" />
      <path d="M4 5h5v14H4" fill="currentColor" opacity=".2" />
      <path d="M12 12h10m-3-3 3 3-3 3" />
    </>
  ),
  "fade-out": (
    <>
      <rect x="3" y="4" width="13" height="16" rx="2" opacity=".4" />
      <path d="M4 5h5v14H4" fill="currentColor" opacity=".2" />
      <path d="M22 12H12m3-3-3 3 3 3" />
    </>
  ),
  none: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="m6 18 12-12" />
    </>
  ),
  dots: (
    <>
      <path d="M2 12h20" opacity=".3" />
      {[5, 12, 19].map((x) => (
        <circle key={x} cx={x} cy="12" r="2" fill="currentColor" />
      ))}
    </>
  ),
  pulse: <path d="M2 12h5l3-7 4 14 3-7h5" />,
  dashes: (
    <>
      <path d="M2 12h4m4 0h4m4 0h4" strokeWidth="3" />
      <path d="m19 5 3 2-3 2" />
    </>
  ),
  arrows: <path d="M2 12h20M3 8l4 4-4 4m7-8 4 4-4 4m7-8 4 4-4 4" />,
  forward: <path d="M3 12h18m-6-6 6 6-6 6" />,
  reverse: <path d="M21 12H3m6-6-6 6 6 6" />,
  triangle: <path d="m5 4 15 8-15 8Z" fill="currentColor" />,
  circle: <circle cx="12" cy="12" r="6" fill="currentColor" />,
  circle_outline: <circle cx="12" cy="12" r="7" />,
  cross: <path d="m6 6 12 12M6 18 18 6" strokeWidth="2" />,
  plus: <path d="M12 4v16M4 12h16" strokeWidth="2" />,
  diamond: <path d="m12 3 9 9-9 9-9-9Z" fill="currentColor" />,
  square: (
    <rect x="5" y="5" width="14" height="14" rx="1" fill="currentColor" />
  ),
  chevron: <path d="m8 4 8 8-8 8" strokeWidth="2.5" />,
  glow: (
    <>
      <rect x="7" y="7" width="10" height="10" rx="2" />
      <path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2" />
    </>
  ),
  fade: (
    <>
      <rect x="5" y="5" width="14" height="14" rx="2" strokeDasharray="2 3" />
      <path d="M5 5h7v14H5Z" fill="currentColor" opacity=".25" />
    </>
  ),
  bounce: (
    <>
      <rect x="5" y="9" width="9" height="9" rx="2" />
      <path d="M20 3v18m-3-15 3-3 3 3m-6 12 3 3 3-3" />
    </>
  ),
  shake: (
    <>
      <rect x="7" y="6" width="10" height="12" rx="2" />
      <path d="m3 4-2 4 2 4-2 4 2 4m18-16 2 4-2 4 2 4-2 4" />
    </>
  ),
  spin: (
    <>
      <path d="M20 8A9 9 0 1 0 21 15M20 2v6h-6" />
      <path d="m12 8 4 4-4 4-4-4Z" />
    </>
  ),
};
export const AnimationIcon = ({ kind }: { kind: string }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {symbols[kind] ?? symbols.pulse}
  </svg>
);
