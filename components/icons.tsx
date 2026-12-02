/** Interface glyphs: one 20px line set, 1.6 stroke, round joins. Decorative (aria-hidden). */
import type { ReactNode } from "react";

const P: Record<string, ReactNode> = {
  home: <path d="M3.5 9 10 3.5 16.5 9v7.5h-4.5v-5h-4v5H3.5z" />,
  list: (
    <>
      <path d="M7 5.5h9.5M7 10h9.5M7 14.5h9.5" />
      <circle cx="3.75" cy="5.5" r=".9" />
      <circle cx="3.75" cy="10" r=".9" />
      <circle cx="3.75" cy="14.5" r=".9" />
    </>
  ),
  budget: (
    <>
      <rect x="3" y="3.5" width="14" height="13" rx="1.5" />
      <path d="M3 8h14M7.5 8v8.5" />
    </>
  ),
  funds: (
    <>
      <circle cx="10" cy="10" r="6.5" />
      <path d="M10 3.5V10l4.6 4.6" />
    </>
  ),
  plan: <path d="M3 15.5 8 10.5l3 3 6-7M12.5 6.5H17V11" />,
  goals: (
    <>
      <circle cx="10" cy="10" r="6.5" />
      <circle cx="10" cy="10" r="3" />
    </>
  ),
  compare: <path d="M4 7h11.5m0 0-3-3m3 3-3 3M16 13H4.5m0 0 3-3m-3 3 3 3" />,
  surplus: <path d="M10 3v14M6.5 6.5h5a2.5 2.5 0 0 1 0 5h-3a2.5 2.5 0 0 0 0 5H14" />,
  insights: <path d="M4 16.5V11M8.5 16.5V7M13 16.5v-5.5M17 16.5V4" />,
  household: (
    <>
      <circle cx="7.5" cy="7" r="2.75" />
      <circle cx="13.75" cy="8" r="2.25" />
      <path d="M2.5 16.5c.6-2.8 2.6-4.5 5-4.5s4.4 1.7 5 4.5M12.5 12.2c2.4-.3 4.3 1.2 5 4.3" />
    </>
  ),
  alerts: <path d="M5.5 13.5V9a4.5 4.5 0 0 1 9 0v4.5l1.5 2h-12zM8.5 17.5h3" />,
  settings: (
    <>
      <circle cx="10" cy="10" r="2.5" />
      <path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4" />
    </>
  ),
  more: (
    <>
      <circle cx="4.5" cy="10" r="1.1" />
      <circle cx="10" cy="10" r="1.1" />
      <circle cx="15.5" cy="10" r="1.1" />
    </>
  ),
  plus: <path d="M10 4v12M4 10h12" />,
  help: (
    <>
      <circle cx="10" cy="10" r="7" />
      <path d="M7.9 7.6a2.2 2.2 0 0 1 4.2.9c0 1.4-2.1 1.9-2.1 3.2" />
      <circle cx="10" cy="14.4" r=".55" fill="currentColor" stroke="none" />
    </>
  ),
  check: <path d="M4.5 10.5 8.5 14.5 15.5 6" />,
  close: <path d="M5 5l10 10M15 5 5 15" />,
};

export type IconName = keyof typeof P;

export function Icon({ name, size = 20, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      {P[name]}
    </svg>
  );
}
