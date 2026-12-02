import { NextResponse } from "next/server";
import pkg from "@/package.json";

/** SPEC §13.2: the APK checks this against its own build to warn when the API contract moved. */
export function GET() {
  return NextResponse.json({ version: pkg.version, apiContract: 1 });
}
