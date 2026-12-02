"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { prefetchRoute, Q } from "@/lib/queries";
import { useUI } from "@/lib/ui-store";
import { AddExpenseSheet } from "./add-expense";
import { cx } from "./ui";
import { Icon, type IconName } from "./icons";
import { useMe } from "./providers";
import { NavProgress, useNavTracking } from "./nav-progress";
import { ScreenSkeleton } from "./skeleton";

const NAV: Array<{ href: string; label: string; icon: IconName; group: 1 | 2 | 3 }> = [
  { href: "/", label: "Home", icon: "home", group: 1 },
  { href: "/expenses", label: "Expenses", icon: "list", group: 1 },
  { href: "/budget", label: "Budget", icon: "budget", group: 1 },
  { href: "/funds", label: "Funds", icon: "funds", group: 2 },
  { href: "/plan", label: "Plan", icon: "plan", group: 2 },
  { href: "/goals", label: "Goals", icon: "goals", group: 2 },
  { href: "/surplus", label: "Surplus", icon: "surplus", group: 2 },
  { href: "/compare", label: "Compare", icon: "compare", group: 3 },
  { href: "/insights", label: "Insights", icon: "insights", group: 3 },
  { href: "/household", label: "Household", icon: "household", group: 3 },
  { href: "/alerts", label: "Alerts", icon: "alerts", group: 3 },
  { href: "/settings", label: "Settings", icon: "settings", group: 3 },
  { href: "/guide", label: "Guide", icon: "help", group: 3 },
];
const MOBILE: Array<{ href: string; label: string; icon: IconName }> = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/expenses", label: "Expenses", icon: "list" },
  { href: "/funds", label: "Funds", icon: "funds" },
  { href: "/more", label: "More", icon: "more" },
];

function useAlertsCount() {
  const q = useQuery({ ...Q.alerts(), refetchInterval: 120_000 });
  return (q.data ?? []).filter((a) => !a.readAt).length;
}

function OpenAddFromUrl() {
  const sp = useSearchParams();
  const openAdd = useUI((s) => s.openAdd);
  useEffect(() => {
    if (sp.get("add") === "1") openAdd();
  }, [sp, openAdd]);
  return null;
}

function Wordmark() {
  return (
    <span className="flex items-center gap-2 text-[19px] font-medium tracking-tight">
      <img src="/icons/icon-192.png" alt="" width={24} height={24} className="rounded-[5px]" />
      Paisa
    </span>
  );
}

/** Load a screen's data the moment a hand moves toward its link (hover, keyboard focus, touch). */
function useIntent() {
  const qc = useQueryClient();
  const month = useUI((s) => s.month);
  const who = useUI((s) => s.who);
  return (href: string) => ({
    onPointerEnter: () => prefetchRoute(qc, href, month, who),
    onFocus: () => prefetchRoute(qc, href, month, who),
    onTouchStart: () => prefetchRoute(qc, href, month, who),
  });
}

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const intent = useIntent();
  const qc = useQueryClient();
  // once the first screen is up, warm the screens one tap away so they open with data
  useEffect(() => {
    const run = () => ["/expenses", "/funds", "/budget"].forEach((h) => prefetchRoute(qc, h));
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(run, { timeout: 4000 });
      return () => w.cancelIdleCallback?.(id);
    }
    const t = window.setTimeout(run, 2000);
    return () => window.clearTimeout(t);
  }, [qc]);
  const openAdd = useUI((s) => s.openAdd);
  const me = useMe();
  const unread = useAlertsCount();
  const viewer = me.data?.user.role === "viewer";

  // feedback from the click itself: the highlight moves at once; if the screen isn't up within
  // 150ms its skeleton takes the old screen's place (a fast open never flashes)
  useNavTracking();
  const navTo = useUI((s) => s.navTo);
  const setNavSkeleton = useUI((s) => s.setNavSkeleton);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!navTo) return;
    const t = window.setTimeout(() => {
      setSlow(true);
      setNavSkeleton(true);
      window.scrollTo({ top: 0 });
    }, 150);
    return () => window.clearTimeout(t);
  }, [navTo, setNavSkeleton]);
  const pendingSkeleton = slow && navTo !== null && navTo !== path;

  const here = navTo ?? path;
  const active = (href: string) => (href === "/" ? here === "/" : here.startsWith(href) || (href === "/funds" && here.startsWith("/fund")));
  const firstThree = MOBILE.slice(0, 3).findIndex((m) => active(m.href));
  const mobileIndex = firstThree === -1 ? 3 : firstThree;

  useEffect(() => {
    const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    if (unread > 0) void nav.setAppBadge?.(unread).catch(() => undefined);
    else void nav.clearAppBadge?.().catch(() => undefined);
  }, [unread]);

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[232px_1fr]">
      <NavProgress />
      <Suspense>
        <OpenAddFromUrl />
      </Suspense>
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-surface md:flex" aria-label="Sections">
        <Link href="/" className="flex h-16 items-center px-5" aria-label="Paisa home">
          <Wordmark />
        </Link>
        {!viewer && (
          <div className="px-4 pb-3">
            <button onClick={() => openAdd()} className="btn btn--primary w-full">
              <Icon name="plus" size={18} />
              Add expense
            </button>
          </div>
        )}
        <nav className="flex-1 overflow-y-auto px-3 pb-4">
          {[1, 2, 3].map((g) => (
            <ul key={g} className={cx("space-y-0.5", g > 1 && "mt-3 border-t border-line pt-3")}>
              {NAV.filter((n) => n.group === g).map((n) => {
                const on = active(n.href);
                return (
                  <li key={n.href}>
                    <Link
                      href={n.href}
                      {...intent(n.href)}
                      aria-current={on ? "page" : undefined}
                      className={cx(
                        "relative flex h-10 items-center gap-3 rounded-[var(--r-sm)] px-3 text-[15px] transition-colors duration-150",
                        on ? "bg-[color-mix(in_oklab,var(--ink)_9%,var(--card))] font-medium text-ink" : "text-muted hover:bg-bg hover:text-ink",
                      )}
                    >
                      <Icon name={n.icon} size={18} />
                      {n.label}
                      {n.href === "/alerts" && unread > 0 && (
                        <span className="num ml-auto rounded-[var(--r-sm)] bg-ink px-1.5 text-xs leading-5 font-medium text-surface" aria-label={`${unread} unread`}>
                          {unread}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          ))}
        </nav>
        <div className="border-t border-line px-5 py-3 text-xs text-muted">
          <p className="truncate font-medium text-ink">{me.data?.household?.name}</p>
          <p className="truncate">{me.data?.user.email}</p>
        </div>
      </aside>

      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-surface px-4 md:hidden">
        <Link href="/" aria-label="Paisa home">
          <Wordmark />
        </Link>
        <Link href="/alerts" aria-label={unread ? `Alerts, ${unread} unread` : "Alerts"} className="tap relative grid place-items-center text-muted">
          <Icon name="alerts" />
          {unread > 0 && <span className="absolute top-2.5 right-2.5 h-2 w-2 rounded-full bg-bad" />}
        </Link>
      </header>

      <main className="mx-auto w-full max-w-[1120px] px-4 pt-5 pb-32 md:px-10 md:pt-10 md:pb-16">
        {/* the old screen stays mounted (hidden) so an abandoned navigation returns to it intact */}
        <div key={path} className={pendingSkeleton ? "hidden" : "page-in"}>
          {children}
        </div>
        {pendingSkeleton && navTo && <ScreenSkeleton path={navTo} now />}
      </main>

      {!viewer && (
        <button
          onClick={() => openAdd()}
          className="btn btn--primary press fixed right-4 bottom-[76px] z-40 !min-h-14 gap-2 !pr-5 !pl-4 text-[17px] shadow-[0_10px_24px_-12px_rgb(15_30_36/0.5)] md:hidden"
        >
          <Icon name="plus" size={22} />
          Add expense
        </button>
      )}

      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-line bg-surface md:hidden" aria-label="Primary">
        {/* one marker that travels to the tab you picked, from the tap itself */}
        <span aria-hidden className="tab-marker pointer-events-none absolute top-0 left-0 flex w-1/4 justify-center" style={{ "--i": mobileIndex } as CSSProperties}>
          <span className="h-0.5 w-8 bg-ink" />
        </span>
        {MOBILE.map((item, i) => {
          const isActive = i === mobileIndex;
          return (
            <Link key={item.href} href={item.href} {...intent(item.href)} aria-current={isActive ? "page" : undefined} className={cx("press relative flex min-h-[60px] flex-col items-center justify-center gap-1 text-xs font-medium transition-colors duration-150", isActive ? "text-ink" : "text-muted")}>
              <Icon name={item.icon} />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <AddExpenseSheet />
      <Toast />
    </div>
  );
}

export function MoreMenu() {
  const unread = useAlertsCount();
  const intent = useIntent();
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {NAV.filter((n) => !["/", "/expenses", "/funds"].includes(n.href)).map((n) => (
        <Link key={n.href} href={n.href} {...intent(n.href)} className="card flex min-h-24 flex-col justify-between p-4">
          <Icon name={n.icon} size={22} className="text-muted" />
          <span className="flex items-center gap-2 font-medium">
            {n.label}
            {n.href === "/alerts" && unread > 0 && <span className="num rounded-[var(--r-sm)] bg-ink px-1.5 text-xs leading-5 text-surface">{unread}</span>}
          </span>
        </Link>
      ))}
    </div>
  );
}

type ToastValue = NonNullable<ReturnType<typeof useUI.getState>["toast"]>;

/** Rises in above the Add button (never over it), and settles away instead of vanishing. */
function Toast() {
  const toast = useUI((s) => s.toast);
  const clear = useUI((s) => s.clearToast);
  const [shown, setShown] = useState<{ t: ToastValue; n: number } | null>(null);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (toast) {
      setShown((s) => ({ t: toast, n: (s?.n ?? 0) + 1 }));
      setLeaving(false);
      const t = window.setTimeout(clear, toast.action ? 6000 : 3500);
      return () => window.clearTimeout(t);
    }
    setLeaving(true);
    const t = window.setTimeout(() => setShown(null), 180);
    return () => window.clearTimeout(t);
  }, [toast, clear]);
  if (!shown) return null;
  const { t } = shown;
  return (
    <div
      key={shown.n}
      role="status"
      data-state={leaving ? "leaving" : "open"}
      className="toast fixed inset-x-4 bottom-[148px] z-50 mx-auto flex max-w-md items-center gap-3 rounded-[var(--r-md)] bg-ink px-4 py-3 text-[15px] text-surface shadow-[0_12px_28px_-14px_rgb(15_30_36/0.55)] md:bottom-8"
    >
      <span className="flex-1">{t.text}</span>
      {t.action && (
        <button
          className="tap font-medium underline underline-offset-4"
          disabled={leaving}
          onClick={() => {
            t.action?.run();
            clear();
          }}
        >
          {t.action.label}
        </button>
      )}
    </div>
  );
}
