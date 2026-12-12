import { NextRequest } from "next/server";
import { recheckFollowedBoards } from "@/lib/board-check";
import { refreshCovers } from "@/lib/covers";

export const maxDuration = 300;

/**
 * Daily, before ingest: find boards for followed companies we can't read yet,
 * then covers for companies that have none on file.
 */
export async function GET(request: NextRequest) {
  if (request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const boards = await recheckFollowedBoards();
  const covers = await refreshCovers(80).catch((err) => ({ error: String(err) }));
  return Response.json({ boards, covers });
}
