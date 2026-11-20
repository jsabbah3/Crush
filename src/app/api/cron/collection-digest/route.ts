import { type NextRequest } from "next/server";
import { sendCollectionDigests } from "@/lib/collection-email";

export const maxDuration = 300;

/** Mondays: "N new roles at <collection>" to everyone who asked for it. */
export async function GET(request: NextRequest) {
  if (request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  return Response.json(await sendCollectionDigests());
}
