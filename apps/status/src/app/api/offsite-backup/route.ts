import { NextResponse } from "next/server";
import { readBackupFreshness } from "../backup/freshness";

// The heartbeat changes nightly; never serve a build-time answer.
export const dynamic = "force-dynamic";

/**
 * 200 when the last encrypted off-site copy is recent, 503 otherwise. The host's offsite-copy.sh
 * writes the time of the copied backup, and only when every configured remote received every copy, so a storage account that
 * stops accepting uploads shows here instead of being found on the day the copy is needed.
 */
export async function GET() {
  const freshness = await readBackupFreshness(
    process.env.OFFSITE_HEARTBEAT_FILE ?? "/backup-heartbeat/offsite-last-success",
  );
  return NextResponse.json(freshness, { status: freshness.status === "ok" ? 200 : 503 });
}
