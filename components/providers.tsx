"use client";

import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, ApiError } from "@/lib/api/client";
import { prefetchRoute, Q } from "@/lib/queries";
import { ShellSkeleton } from "./skeleton";
import { flushQueue, localDb } from "@/lib/offline/queue";
import { useUI } from "@/lib/ui-store";
import { formatINR } from "@/lib/money/paise";

function makeClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: true,
        retry: (n, e) => !(e instanceof ApiError && e.status < 500) && n < 2,
      },
    },
  });
}

const PUBLIC = ["/login", "/onboarding", "/join"];

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(makeClient);
  return (
    <QueryClientProvider client={client}>
      <Theme />
      <AuthGate>{children}</AuthGate>
    </QueryClientProvider>
  );
}

export function useMe() {
  return useQuery(Q.me());
}

function Theme() {
  const { data } = useMe();
  const theme = data?.settings?.theme ?? "system";
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => document.documentElement.classList.toggle("dark", theme === "dark" || (theme === "system" && mq.matches));
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme]);
  return null;
}

function AuthGate({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const isPublic = PUBLIC.some((p) => path.startsWith(p));
  const me = useMe();
  const err = me.error;
  const qc = useQueryClient();
  // fetch this screen's data alongside the sign-in check instead of after it (no waterfall).
  // Signed-out requests just fail with 401 and are not retried.
  const started = useRef(false);
  if (!started.current && !isPublic && typeof window !== "undefined") {
    started.current = true;
    prefetchRoute(qc, path, useUI.getState().month, useUI.getState().who);
  }
  useEffect(() => {
    if (isPublic) return;
    if (err instanceof ApiError && err.status === 401) router.replace(`/login?next=${encodeURIComponent(path)}`);
    else if (me.data && !me.data.user.householdId) router.replace("/onboarding");
  }, [err, me.data, isPublic, path, router]);
  if (isPublic) return <>{children}</>;
  if (!me.data?.user.householdId) {
    if (err && !(err instanceof ApiError && err.status === 401))
      return (
        <div className="grid min-h-dvh place-items-center p-6 text-center text-muted">
          <p>Couldn’t reach the server. Entries you add offline are kept on this device.</p>
        </div>
      );
    return <ShellSkeleton path={path} />;
  }
  return (
    <>
      <SyncAgent />
      <PinLock hasPin={me.data.user.hasPin} />
      {children}
    </>
  );
}

/**
 * §6.4 — cursor sync: on focus, on reconnect and every 60s. Flushes the offline
 * queue first, then invalidates queries when the other member changed something.
 */
function SyncAgent() {
  const qc = useQueryClient();
  const showToast = useUI((s) => s.showToast);
  const cursor = useRef<string | null>(null);
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      if (!navigator.onLine) return;
      const f = await flushQueue();
      if (f.sent) qc.invalidateQueries();
      try {
        if (!cursor.current) cursor.current = (await localDb().kv.get("sync_cursor"))?.value ?? new Date().toISOString();
        const r = await api.sync(cursor.current);
        if (!alive) return;
        const changed = r.expenses.length + r.contributions.length + r.categories.length + r.funds.length;
        if (changed) qc.invalidateQueries();
        const latest = r.othersAdded[r.othersAdded.length - 1];
        if (latest) {
          const mins = Math.max(0, Math.round((Date.now() - Date.parse(latest.createdAt)) / 60_000));
          showToast(`${formatINR(latest.amountPaise)} added by ${latest.byName}, ${mins === 0 ? "just now" : `${mins} min ago`}`);
        }
        cursor.current = r.serverTime;
        await localDb().kv.put({ key: "sync_cursor", value: r.serverTime });
      } catch {
        /* offline or signed out — next tick retries */
      }
    };
    void tick();
    const id = window.setInterval(tick, 60_000);
    const onVis = () => document.visibilityState === "visible" && tick();
    window.addEventListener("online", tick);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      alive = false;
      window.clearInterval(id);
      window.removeEventListener("online", tick);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [qc, showToast]);

  useEffect(() => {
    // register the service worker only once the page is idle, so its shell caching never competes
    // with the first screen's own requests
    if (!("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return;
    const register = () => void navigator.serviceWorker.register("/sw.js");
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    const later = () => (w.requestIdleCallback ? w.requestIdleCallback(register, { timeout: 10_000 }) : window.setTimeout(register, 3000));
    if (document.readyState === "complete") later();
    else window.addEventListener("load", later, { once: true });
  }, []);
  return null;
}

/** PIN lock on resume after 2 minutes in the background (SPEC §10). */
function PinLock({ hasPin }: { hasPin: boolean }) {
  const locked = useUI((s) => s.locked);
  const setLocked = useUI((s) => s.setLocked);
  const [pin, setPin] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [misses, setMisses] = useState(0); // re-keys the dots so each wrong PIN shakes again
  useEffect(() => {
    if (!hasPin) return;
    if (!sessionStorage.getItem("paisa_unlocked")) setLocked(true);
    let hiddenAt = 0;
    const onVis = () => {
      if (document.visibilityState === "hidden") hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > 120_000) {
        sessionStorage.removeItem("paisa_unlocked");
        setLocked(true);
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [hasPin, setLocked]);
  if (!locked || !hasPin) return null;
  const submit = async (value: string) => {
    try {
      await api.verifyPin(value);
      sessionStorage.setItem("paisa_unlocked", "1");
      setLocked(false);
      setPin("");
      setErr(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Wrong PIN");
      setPin("");
      setMisses((n) => n + 1);
      navigator.vibrate?.([30, 40, 30]);
    }
  };
  const press = (d: string) => {
    const next = (pin + d).slice(0, 6);
    setPin(next);
    if (next.length === 1) setErr(null);
    if (next.length >= 4) void submit(next).catch(() => undefined);
  };
  return (
    <div className="fixed inset-0 z-[100] grid place-items-center bg-bg p-6">
      <div className="w-full max-w-xs text-center">
        <p className="text-lg font-semibold">Enter PIN</p>
        <p className="mt-1 h-5 text-sm text-bad" role="alert">
          {err}
        </p>
        <div key={misses} className={`my-4 flex justify-center gap-3 ${misses ? "shake" : ""}`} aria-label={`${pin.length} digits entered`}>
          {[0, 1, 2, 3].map((k) => (
            <span key={k} data-on={k < pin.length ? "" : undefined} className={`pin-dot h-3 w-3 rounded-full ${k < pin.length ? "bg-ink" : err ? "bg-bad/40" : "bg-line"}`} />
          ))}
        </div>
        <div className="grid grid-cols-3 gap-3">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"].map((k) => (
            <button
              key={k || "blank"}
              disabled={!k}
              onClick={() => (k === "⌫" ? setPin(pin.slice(0, -1)) : press(k))}
              aria-label={k === "⌫" ? "Delete last digit" : undefined}
              className="key tap h-16 text-xl font-medium disabled:invisible"
            >
              {k}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
