import { type IngestedJob, fetchJson, isRemoteLocation, isUSOrRemote, normalizeJobType } from "./normalize";

const API = "https://api.rippling.com/platform/api/ats/v1/board";

type RipplingJob = { uuid: string; name: string; url: string | null; workLocation?: { label?: string } | null };
type RipplingDetail = {
  description?: { company?: string; role?: string } | null;
  employmentType?: { label?: string } | null;
  createdOn?: string | null;
};

/** ats.rippling.com/<slug>/jobs. The list has no text; each role's is fetched on first sight. */
export async function fetchRipplingJobs(slug: string): Promise<IngestedJob[]> {
  const base = `${API}/${encodeURIComponent(slug)}/jobs`;
  const jobs = (await fetchJson<RipplingJob[]>(base)) ?? [];
  return jobs
    .filter((j) => isUSOrRemote(j.workLocation?.label ?? null))
    .map((j) => {
      const location = j.workLocation?.label ?? null;
      return {
        externalJobId: j.uuid,
        title: j.name,
        description: "",
        type: normalizeJobType(null),
        location,
        remote: isRemoteLocation(location) || /\bremote\b/i.test(j.name),
        url: j.url,
        postedAt: null,
        describe: async () => {
          const d = await fetchJson<RipplingDetail>(`${base}/${j.uuid}`);
          return [d?.description?.role, d?.description?.company].filter(Boolean).join("\n");
        },
      };
    });
}

