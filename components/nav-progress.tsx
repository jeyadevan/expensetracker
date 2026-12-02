"use client";

/**
 * Feedback the moment a link is clicked, before Next has the next screen ready.
 * A click on any same-site link to another screen sets `navTo`; it clears when the
 * pathname changes. While set: a thin bar runs along the top, the nav highlight has
 * already moved, and after 150ms the shell swaps in that screen's skeleton.
 */
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { useUI } from "@/lib/ui-store";

const LABEL: Record<string, string> = {
  "/": "Home",
  "/expenses": "Expenses",
  "/budget": "Budget",
  "/funds": "Funds",
  "/fund": "Fund",
  "/plan": "Plan",
  "/goals": "Goals",
  "/surplus": "Surplus",
  "/compare": "Compare",
  "/insights": "Insights",
  "/household": "Household",
  "/alerts": "Alerts",
  "/settings": "Settings",
  "/guide": "Guide",
  "/more": "More",
};

/** Watch link clicks app-wide; capture phase, because Next's Link has already called preventDefault by bubble time. */
export function useNavTracking() {
  const path = usePathname();
  const startNav = useUI((s) => s.startNav);
  const endNav = useUI((s) => s.endNav);
  const navTo = useUI((s) => s.navTo);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname || url.pathname.startsWith("/api/")) return;
      startNav(url.pathname);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [startNav]);

  // the new screen has committed
  useEffect(() => endNav(), [path, endNav]);

  // never leave the bar running if a navigation is abandoned (offline, cancelled); a cold dev compile can take ~15s
  useEffect(() => {
    if (!navTo) return;
    const t = window.setTimeout(endNav, 20_000);
    return () => window.clearTimeout(t);
  }, [navTo, endNav]);
}

/**
 * The top bar. Driven by transitions rather than keyframes so finishing can interrupt the crawl
 * mid-way: it shoots to ~30% at once, crawls toward 90% (it can't know the real progress), then
 * snaps to full and fades when the screen opens. Reduced motion: a still bar, no crawl.
 */
export function NavProgress() {
  const navTo = useUI((s) => s.navTo);
  const ref = useRef<HTMLDivElement>(null);
  const running = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (navTo) {
      running.current = true;
      el.style.transition = "none";
      el.style.opacity = "1";
      el.style.transform = "scaleX(0.04)";
      void el.offsetWidth; // commit the start position before the crawl begins
      el.style.transition = "transform 9s cubic-bezier(0.05, 0.75, 0.1, 1)";
      el.style.transform = "scaleX(0.9)";
    } else if (running.current) {
      running.current = false;
      el.style.transition = "transform 160ms var(--ease-out), opacity 200ms ease 140ms";
      el.style.transform = "scaleX(1)";
      el.style.opacity = "0";
    }
  }, [navTo]);

  return (
    <>
      <div ref={ref} aria-hidden className="nav-progress" />
      <span role="status" className="sr-only">
        {navTo ? `Opening ${LABEL[navTo] ?? "screen"}` : ""}
      </span>
    </>
  );
}
