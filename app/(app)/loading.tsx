"use client";

import { usePathname } from "next/navigation";
import { ScreenSkeleton } from "@/components/skeleton";
import { useUI } from "@/lib/ui-store";

/** Shown inside the app frame while the next screen's code arrives: that screen's own shape. */
export default function Loading() {
  const path = usePathname();
  // if the shell already showed a skeleton for this navigation, continue it without a blank gap
  const now = useUI((s) => s.navSkeleton);
  return <ScreenSkeleton path={path} now={now} />;
}
