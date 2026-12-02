/**
 * Offline-first write queue (SPEC §10 Tier 1). Every new expense is written to
 * IndexedDB first with a client-generated id, then sent. If the network is down
 * it stays queued and is replayed on reconnect / focus. The server treats a
 * replayed id as idempotent, so double-sends are harmless.
 */
import Dexie, { type Table } from "dexie";
import type { ExpenseInput } from "@/lib/schemas";
import { api, ApiError, OfflineError } from "@/lib/api/client";

export interface QueuedExpense {
  id: string;
  input: ExpenseInput & { id: string };
  queuedAt: string;
  attempts: number;
  lastError?: string;
}

class PaisaLocal extends Dexie {
  queue!: Table<QueuedExpense, string>;
  kv!: Table<{ key: string; value: string }, string>;
  constructor() {
    super("paisa");
    this.version(1).stores({ queue: "id, queuedAt", kv: "key" });
  }
}

let _db: PaisaLocal | null = null;
export function localDb(): PaisaLocal {
  if (!_db) _db = new PaisaLocal();
  return _db;
}

export function newId(): string {
  return crypto.randomUUID();
}

export type SubmitResult = { status: "saved"; id: string } | { status: "queued"; id: string } | { status: "needs_confirm"; code: "OVER_CAP" | "DUPLICATE"; message: string };

/** Write-through: queue locally, then try the server. */
export async function submitExpense(input: ExpenseInput): Promise<SubmitResult> {
  const withId = { ...input, id: input.id ?? newId() };
  await localDb().queue.put({ id: withId.id, input: withId, queuedAt: new Date().toISOString(), attempts: 0 });
  try {
    await api.createExpense(withId);
    await localDb().queue.delete(withId.id);
    return { status: "saved", id: withId.id };
  } catch (e) {
    if (e instanceof OfflineError) return { status: "queued", id: withId.id };
    await localDb().queue.delete(withId.id);
    if (e instanceof ApiError && (e.code === "OVER_CAP" || e.code === "DUPLICATE")) return { status: "needs_confirm", code: e.code, message: e.message };
    throw e;
  }
}

/** Undo a just-saved entry: drop it from the queue if it never left the phone, else soft-delete it. */
export async function undoExpense(id: string, queued: boolean): Promise<void> {
  if (queued && (await localDb().queue.get(id))) {
    await localDb().queue.delete(id);
    return;
  }
  await api.deleteExpense(id);
}

let flushing = false;
/** Replay everything queued. Offline entries can't be prompted, so they replay with confirmations set (over-cap still gets tagged). */
export async function flushQueue(): Promise<{ sent: number; left: number }> {
  if (flushing) return { sent: 0, left: await localDb().queue.count() };
  flushing = true;
  let sent = 0;
  try {
    const items = await localDb().queue.orderBy("queuedAt").toArray();
    for (const it of items) {
      try {
        await api.createExpense({ ...it.input, confirmOverCap: true, confirmDuplicate: true });
        await localDb().queue.delete(it.id);
        sent++;
      } catch (e) {
        if (e instanceof OfflineError) break;
        await localDb().queue.update(it.id, { attempts: it.attempts + 1, lastError: e instanceof Error ? e.message : String(e) });
        if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 401) await localDb().queue.delete(it.id);
      }
    }
  } finally {
    flushing = false;
  }
  return { sent, left: await localDb().queue.count() };
}

export async function queuedExpenses(): Promise<QueuedExpense[]> {
  return localDb().queue.orderBy("queuedAt").toArray();
}
