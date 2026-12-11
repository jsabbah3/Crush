import { NextRequest } from "next/server";
import { recheckFollowedBoards } from "@/lib/board-check";

export const maxDuration = 300;

/** Daily, before ingest: find boards for followed companies we can't read yet. */
export async function GET(request: NextRequest) {
  if (request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  return Response.json(await recheckFollowedBoards());
}
