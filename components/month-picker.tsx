"use client";

import { addMonths, formatMonth } from "@/lib/money/dates";

export function MonthPicker({ value, onChange }: { value: string; onChange: (m: string) => void }) {
  return (
    <div className="inline-flex items-center rounded-[var(--r-md)] border border-line bg-surface">
      <button className="tap px-3 text-muted" aria-label="Previous month" onClick={() => onChange(addMonths(value, -1))}>
        ‹
      </button>
      <span className="min-w-24 text-center text-sm font-medium">{formatMonth(value)}</span>
      <button className="tap px-3 text-muted" aria-label="Next month" onClick={() => onChange(addMonths(value, 1))}>
        ›
      </button>
    </div>
  );
}
