import { NextResponse } from "next/server";
import { devLoginEnabled, googleEnabled } from "@/lib/auth";

/** Public: which sign-in buttons the login screen should show. */
export function GET() {
  return NextResponse.json({ google: googleEnabled, dev: devLoginEnabled });
}
