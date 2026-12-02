import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { ZodError, type ZodType } from "zod";
import { getDb, type DB } from "@/lib/db";
import { getSession, type AppSession } from "./session";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public extra?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export interface Ctx {
  db: DB;
  session: AppSession;
  /** always from the session — never from the client (SPEC §11) */
  householdId: string;
  userId: string;
  req: NextRequest;
  params: Record<string, string>;
}

type RouteOpts = { write?: boolean; owner?: boolean; noHousehold?: boolean };
type RouteParams = { params: Promise<Record<string, string>> };

function errorResponse(e: unknown) {
  if (e instanceof HttpError) return NextResponse.json({ error: e.message, ...e.extra }, { status: e.status });
  if (e instanceof ZodError) return NextResponse.json({ error: "Invalid input", issues: e.issues }, { status: 400 });
  console.error(e);
  return NextResponse.json({ error: "Server error" }, { status: 500 });
}

/** Wraps a route handler with auth, household scoping and role checks. */
export function route<T>(opts: RouteOpts, fn: (ctx: Ctx) => Promise<T>) {
  return async (req: NextRequest, rp: RouteParams) => {
    try {
      const session = await getSession();
      if (!session) throw new HttpError(401, "Not signed in");
      if (!session.householdId && !opts.noHousehold) throw new HttpError(409, "No household yet", { code: "NO_HOUSEHOLD" });
      if (opts.write && session.role === "viewer") throw new HttpError(403, "Viewers cannot make changes");
      if (opts.owner && session.role !== "owner") throw new HttpError(403, "Only the household owner can do this");
      const params = (await rp?.params) ?? {};
      const result = await fn({ db: getDb(), session, householdId: session.householdId ?? "", userId: session.userId, req, params });
      if (result instanceof Response) return result;
      return NextResponse.json(result ?? { ok: true });
    } catch (e) {
      return errorResponse(e);
    }
  };
}

/** Cron routes: Vercel sends `Authorization: Bearer $CRON_SECRET`. */
export function cronRoute<T>(fn: (db: DB, req: NextRequest) => Promise<T>) {
  return async (req: NextRequest) => {
    try {
      const secret = process.env.CRON_SECRET;
      if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) throw new HttpError(401, "Bad cron secret");
      return NextResponse.json(await fn(getDb(), req));
    } catch (e) {
      return errorResponse(e);
    }
  };
}

export async function body<T>(req: NextRequest, schema: ZodType<T>): Promise<T> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    throw new HttpError(400, "Body must be JSON");
  }
  return schema.parse(json);
}

export function q(req: NextRequest, key: string): string | null {
  return req.nextUrl.searchParams.get(key);
}

export const nowIso = () => new Date().toISOString();
export const uid = () => crypto.randomUUID();
