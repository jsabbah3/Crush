import type { CompanySource } from "@/generated/prisma/enums";
import { ATS_SOURCES } from "@/lib/ats-sources";

const BOARD_NAMES: Partial<Record<CompanySource, string>> = {
  greenhouse: "Greenhouse",
  lever: "Lever",
  ashby: "Ashby",
  gem: "Gem",
  workday: "Workday",
  workable: "Workable",
  rippling: "Rippling",
  smartrecruiters: "SmartRecruiters",
  breezy: "Breezy",
};

// The boards ingestion can actually read.
const READABLE: readonly CompanySource[] = ATS_SOURCES;

export type BoardStatus =
  | { connected: true; board: string }
  | { connected: false; board: string | null };

/**
 * Can Crush actually see this company's openings? Everything a user is told
 * about a company ("we check daily", "no open roles right now") is only true
 * when this says connected — otherwise "no roles" just means "we can't look",
 * and the interface has to say that instead.
 */
export function boardStatus(company: { sourceType: string; sourceId: string | null }): BoardStatus {
  const type = company.sourceType as CompanySource;
  const board = BOARD_NAMES[type] ?? null;
  if (company.sourceId && READABLE.includes(type) && board) return { connected: true, board };
  return { connected: false, board };
}
