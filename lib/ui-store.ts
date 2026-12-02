/** Zustand — UI state only (SPEC §2). Server data lives in TanStack Query. */
import { create } from "zustand";
import { monthOf, todayIST } from "@/lib/money/dates";

interface UIState {
  month: string;
  who: string;
  addOpen: boolean;
  addPrefill: { categoryId?: string; amountPaise?: number } | null;
  locked: boolean;
  toast: { id: number; text: string; action?: { label: string; run: () => void } } | null;
  /** the screen a link was just clicked for, until it opens (drives the top bar + instant skeleton) */
  navTo: string | null;
  /** a skeleton is already on screen for this navigation, so the route's own one shows without delay */
  navSkeleton: boolean;
  setMonth: (m: string) => void;
  setWho: (w: string) => void;
  openAdd: (prefill?: UIState["addPrefill"]) => void;
  closeAdd: () => void;
  setLocked: (v: boolean) => void;
  showToast: (text: string, action?: { label: string; run: () => void }) => void;
  clearToast: () => void;
  startNav: (path: string) => void;
  endNav: () => void;
  setNavSkeleton: (v: boolean) => void;
}

export const useUI = create<UIState>((set) => ({
  month: monthOf(todayIST()),
  who: "all",
  addOpen: false,
  addPrefill: null,
  locked: false,
  toast: null,
  navTo: null,
  navSkeleton: false,
  setMonth: (month) => set({ month }),
  setWho: (who) => set({ who }),
  openAdd: (prefill) => set({ addOpen: true, addPrefill: prefill ?? null }),
  closeAdd: () => set({ addOpen: false, addPrefill: null }),
  setLocked: (locked) => set({ locked }),
  showToast: (text, action) => set({ toast: { id: Date.now(), text, action } }),
  clearToast: () => set({ toast: null }),
  startNav: (navTo) => set({ navTo, navSkeleton: false }),
  endNav: () => set({ navTo: null }),
  setNavSkeleton: (navSkeleton) => set({ navSkeleton }),
}));
