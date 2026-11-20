import type { CompanySource } from "@/generated/prisma/enums";

/** Job boards ingestion can read. (Workday is in the enum but rate-limits
 *  server-side reads, so it isn't one.) */
export const ATS_SOURCES = [
  "greenhouse", "lever", "ashby", "gem", "workable", "rippling", "smartrecruiters", "breezy",
] as const satisfies readonly CompanySource[];
