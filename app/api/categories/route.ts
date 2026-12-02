import { and, eq } from "drizzle-orm";
import { body, HttpError, route, uid } from "@/lib/server/http";
import { categoryInput, categoryMerge } from "@/lib/schemas";
import * as s from "@/drizzle/schema";
import { loadCategories } from "@/lib/server/data";

export const GET = route({}, async ({ db, householdId }) => loadCategories(db, householdId));

export const POST = route({ write: true }, async ({ db, req, householdId }) => {
  const input = await body(req, categoryInput);
  const id = uid();
  await db.insert(s.categories).values({ id, householdId, ...input });
  return { id };
});

/** Merge `fromId` into `intoId` (§7.3). History keeps its rows; comparison resolves to the canonical id. */
export const PUT = route({ write: true }, async ({ db, req, householdId }) => {
  const { fromId, intoId } = await body(req, categoryMerge);
  if (fromId === intoId) throw new HttpError(400, "Pick two different categories");
  const cats = await loadCategories(db, householdId);
  const from = cats.find((c) => c.id === fromId);
  const into = cats.find((c) => c.id === intoId);
  if (!from || !into) throw new HttpError(404, "Category not found");
  if (into.mergedIntoId === fromId) throw new HttpError(400, "That would create a merge loop");
  const aliases = Array.from(new Set([...(into.aliases ?? []), from.name, ...(from.aliases ?? [])]));
  const now = new Date().toISOString();
  await db.update(s.categories).set({ mergedIntoId: intoId, isArchived: true, updatedAt: now }).where(and(eq(s.categories.id, fromId), eq(s.categories.householdId, householdId)));
  await db.update(s.categories).set({ aliases, updatedAt: now }).where(and(eq(s.categories.id, intoId), eq(s.categories.householdId, householdId)));
  return { ok: true };
});
