/**
 * Skeletons shaped like the screen that is coming, so content lands where the eye already is.
 * Shown only after 120ms (a fast load never flashes grey); the shimmer is a linear transform
 * sweep (compositor-only) and stops under reduced motion.
 */
import type { ReactNode } from "react";
const cx = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(" ");

export type SkeletonVariant = "dashboard" | "list" | "cards" | "chart" | "form" | "detail" | "page";

export function Skel({ className, round }: { className?: string; round?: boolean }) {
  return <span aria-hidden className={cx("skel block", round ? "rounded-full" : "rounded-[var(--r-sm)]", className)} />;
}

function Box({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("card p-5", className)}>{children}</div>;
}

function Rows({ n, icon }: { n: number; icon?: boolean }) {
  return (
    <div className="divide-y divide-line">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="flex items-center gap-3 py-3">
          {icon && <Skel round className="h-7 w-7 shrink-0" />}
          <div className="min-w-0 flex-1 space-y-2">
            <Skel className={cx("h-3.5", ["w-2/5", "w-1/2", "w-1/3", "w-3/5", "w-2/5"][i % 5])} />
            {icon && <Skel className="h-3 w-1/5" />}
          </div>
          <Skel className="h-4 w-16 shrink-0" />
        </div>
      ))}
    </div>
  );
}

/** `now`: a wait has already happened (a navigation running >150ms), so skip the 120ms show delay. */
export function PageSkeleton({ variant = "page", now }: { variant?: SkeletonVariant; now?: boolean }) {
  return (
    <div className={cx("skel-wrap space-y-4", now && "skel-wrap--now")} aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading</span>
      {variant === "dashboard" && (
        <>
          <Box className="p-6 md:p-8">
            <Skel className="h-3.5 w-36" />
            <Skel className="mt-3 h-12 w-64 md:h-14" />
            <Skel className="mt-3 h-4 w-56" />
            <Skel className="mt-6 h-1.5 w-full" />
          </Box>
          <div className="grid gap-4 md:grid-cols-2">
            <Box>
              <Skel className="h-4 w-40" />
              <div className="mt-5 grid grid-cols-2 gap-4">
                <Skel className="h-8 w-28" />
                <Skel className="h-8 w-28" />
              </div>
              <div className="mt-4">
                <Rows n={4} />
              </div>
            </Box>
            <Box>
              <Skel className="h-4 w-32" />
              <div className="mt-5 space-y-5">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="space-y-2">
                    <Skel className="h-3.5 w-2/5" />
                    <Skel className="h-1.5 w-full" />
                  </div>
                ))}
              </div>
            </Box>
          </div>
          <Box>
            <Skel className="h-4 w-20" />
            <Rows n={4} icon />
          </Box>
        </>
      )}
      {variant === "list" && (
        <>
          <Box>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="space-y-2">
                  <Skel className="h-3 w-20" />
                  <Skel className="h-11 w-full" />
                </div>
              ))}
            </div>
          </Box>
          {[5, 3].map((n, i) => (
            <Box key={i}>
              <div className="flex justify-between">
                <Skel className="h-3 w-16" />
                <Skel className="h-3 w-14" />
              </div>
              <Rows n={n} icon />
            </Box>
          ))}
        </>
      )}
      {variant === "cards" && (
        <div className="grid gap-3 md:grid-cols-2">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Box key={i} className="flex items-start gap-3">
              <Skel round className="h-14 w-14 shrink-0" />
              <div className="flex-1 space-y-2.5 pt-1">
                <Skel className="h-4 w-2/5" />
                <Skel className="h-5 w-1/3" />
                <Skel className="h-3 w-3/5" />
              </div>
            </Box>
          ))}
        </div>
      )}
      {variant === "chart" && (
        <>
          <Box>
            <Skel className="h-4 w-48" />
            <Skel className="mt-3 h-8 w-40" />
            <div className="mt-4 grid grid-cols-3 gap-2">
              <Skel className="h-12" />
              <Skel className="h-12" />
              <Skel className="h-12" />
            </div>
          </Box>
          <Box>
            <Skel className="h-4 w-56" />
            <div className="mt-5 flex h-56 items-end gap-3">
              {[45, 70, 35, 85, 55, 65, 40, 75].map((h, i) => (
                <div key={i} className="flex flex-1 items-end" style={{ height: `${h}%` }}>
                  <Skel className="h-full w-full" />
                </div>
              ))}
            </div>
          </Box>
        </>
      )}
      {variant === "form" && (
        <>
          {[2, 4, 3].map((n, i) => (
            <Box key={i}>
              <Skel className="h-4 w-28" />
              <div className="mt-5 space-y-4">
                {Array.from({ length: n }, (_, k) => (
                  <div key={k} className="grid grid-cols-[1fr_160px] items-center gap-4">
                    <Skel className="h-3.5 w-1/2" />
                    <Skel className="h-11" />
                  </div>
                ))}
              </div>
            </Box>
          ))}
        </>
      )}
      {variant === "detail" && (
        <>
          <Box>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="space-y-2">
                  <Skel className="h-3 w-20" />
                  <Skel className="h-6 w-24" />
                  <Skel className="h-3 w-28" />
                </div>
              ))}
            </div>
          </Box>
          <Box>
            <Skel className="h-4 w-40" />
            <Skel className="mt-5 h-48 w-full" />
          </Box>
          <Box>
            <Skel className="h-4 w-36" />
            <Rows n={4} />
          </Box>
        </>
      )}
      {variant === "page" && (
        <>
          <Box>
            <Skel className="h-4 w-40" />
            <Skel className="mt-4 h-4 w-3/4" />
            <Skel className="mt-2 h-4 w-2/3" />
          </Box>
          <Box>
            <Rows n={5} />
          </Box>
        </>
      )}
    </div>
  );
}

/** Which skeleton shape each screen gets, so a first load already looks like the screen it becomes. */
export const SCREEN_SKELETON: Record<string, SkeletonVariant> = {
  "/": "dashboard",
  "/expenses": "list",
  "/alerts": "list",
  "/funds": "cards",
  "/goals": "cards",
  "/household": "cards",
  "/budget": "form",
  "/settings": "form",
  "/compare": "chart",
  "/insights": "chart",
  "/plan": "chart",
  "/fund": "detail",
  "/surplus": "detail",
};

/** The skeleton for a screen's path, title line included: what a slow navigation shows inside the app frame. */
export function ScreenSkeleton({ path, now }: { path: string; now?: boolean }) {
  return (
    <div className={cx("skel-wrap", now && "skel-wrap--now")}>
      <Skel className="mb-6 h-11 w-44" />
      <PageSkeleton variant={SCREEN_SKELETON[path] ?? "page"} now />
    </div>
  );
}

/** The whole app frame, while we find out who you are (first paint after sign-in). */
export function ShellSkeleton({ path = "/" }: { path?: string }) {
  const variant = SCREEN_SKELETON[path] ?? "page";
  return (
    <div className="skel-wrap min-h-dvh md:grid md:grid-cols-[232px_1fr]" aria-busy="true">
      <span className="sr-only">Loading Paisa</span>
      <aside className="hidden h-dvh flex-col border-r border-line bg-surface md:flex">
        <div className="flex h-16 items-center gap-2 px-5">
          <img src="/icons/icon-192.png" alt="" width={24} height={24} className="rounded-[5px]" />
          <span className="text-[19px] font-medium tracking-tight">Paisa</span>
        </div>
        <div className="px-4 pb-3">
          <Skel className="h-11 w-full" />
        </div>
        <div className="space-y-3 px-6 pt-2">
          {Array.from({ length: 12 }, (_, i) => (
            <Skel key={i} className={cx("h-3.5", i % 3 === 0 ? "w-24" : "w-20")} />
          ))}
        </div>
      </aside>
      <header className="flex h-14 items-center border-b border-line bg-surface px-4 md:hidden">
        <img src="/icons/icon-192.png" alt="" width={24} height={24} className="rounded-[5px]" />
        <span className="ml-2 text-[19px] font-medium tracking-tight">Paisa</span>
      </header>
      <main className="mx-auto w-full max-w-[1120px] px-4 pt-5 md:px-10 md:pt-10">
        <Skel className="mb-6 h-11 w-44" />
        <PageSkeleton variant={variant} />
      </main>
    </div>
  );
}
