import { type IngestedJob, fetchJson, isUSOrRemote, normalizeJobType } from "./normalize";

const API = "https://api.smartrecruiters.com/v1/companies";
const MAX = 1000;

type SrPosting = {
  id: string;
  name: string;
  releasedDate: string | null;
  location?: { fullLocation?: string; country?: string; remote?: boolean } | null;
  typeOfEmployment?: { label?: string } | null;
};
type SrDetail = {
  postingUrl?: string;
  jobAd?: { sections?: Record<string, { title?: string; text?: string }> };
};

/** jobs.smartrecruiters.com/<CompanyId>. US and remote postings only. */
export async function fetchSmartRecruitersJobs(slug: string): Promise<IngestedJob[]> {
  const base = `${API}/${encodeURIComponent(slug)}/postings`;
  const all: SrPosting[] = [];
  for (let offset = 0; offset < MAX; offset += 100) {
    const page = await fetchJson<{ totalFound: number; content: SrPosting[] }>(`${base}?limit=100&offset=${offset}`);
    if (!page?.content.length) break;
    all.push(...page.content);
    if (all.length >= page.totalFound) break;
  }
  return all
    .filter((p) => p.location?.remote || p.location?.country === "us" || (!p.location?.country && isUSOrRemote(p.location?.fullLocation)))
    .map((p) => ({
      externalJobId: p.id,
      title: p.name,
      description: "",
      type: normalizeJobType(p.typeOfEmployment?.label),
      location: p.location?.fullLocation ?? null,
      remote: !!p.location?.remote,
      url: `https://jobs.smartrecruiters.com/${slug}/${p.id}`,
      postedAt: p.releasedDate ? new Date(p.releasedDate) : null,
      describe: async () => {
        const d = await fetchJson<SrDetail>(`${base}/${p.id}`);
        const s = d?.jobAd?.sections ?? {};
        return ["jobDescription", "qualifications", "additionalInformation", "companyDescription"]
          .map((k) => s[k]?.text)
          .filter(Boolean)
          .join("\n");
      },
    }));
}
