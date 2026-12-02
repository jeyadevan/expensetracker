/** Web Push (VAPID) — free, no vendor. Silently no-ops until VAPID keys are configured. */
import "server-only";
import * as webpush from "web-push";
import { eq } from "drizzle-orm";
import type { DB } from "@/lib/db";
import * as s from "@/drizzle/schema";

let configured: boolean | null = null;
function ready() {
  if (configured !== null) return configured;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  configured = !!(pub && priv);
  if (configured) webpush.setVapidDetails(process.env.VAPID_SUBJECT ?? "mailto:admin@example.com", pub as string, priv as string);
  return configured;
}

export async function sendPushToHousehold(db: DB, hh: string, msg: { title: string; body: string; url?: string }) {
  if (!ready()) return 0;
  const subs = await db.select().from(s.pushSubscriptions).where(eq(s.pushSubscriptions.householdId, hh));
  let sent = 0;
  for (const sub of subs) {
    try {
      await webpush.sendNotification(sub.subscription as unknown as webpush.PushSubscription, JSON.stringify(msg));
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await db.delete(s.pushSubscriptions).where(eq(s.pushSubscriptions.id, sub.id));
    }
  }
  return sent;
}
