import { type IngestedJob, fetchJson, isUSOrRemote, normalizeJobType, parseSalary } from "./normalize";

type BreezyJob = {
  id: string;
  name: string;
  url: string | null;
  published_date: string | null;
  type?: { name?: string } | null;
  location?: { name?: string; is_remote?: boolean; country?: { id?: string } } | null;
  description?: string | null;
};

/** <slug>.breezy.hr — verbose JSON includes descriptions. */
export async function fetchBreezyJobs(slug: string): Promise<IngestedJob[]> {
  const jobs = (await fetchJson<BreezyJob[]>(`https://${encodeURIComponent(slug)}.breezy.hr/json?verbose=true`)) ?? [];
  return jobs
    .filter((j) => j.location?.is_remote || j.location?.country?.id === "US" || (!j.location?.country?.id && isUSOrRemote(j.location?.name)))
    .map((j) => {
      const description = j.description ?? "";
      const salary = parseSalary(description);
      return {
        externalJobId: j.id,
        title: j.name,
        description,
        type: normalizeJobType(j.type?.name),
        location: j.location?.name ?? null,
        remote: !!j.location?.is_remote,
        url: j.url,
        postedAt: j.published_date ? new Date(j.published_date) : null,
        salaryMin: salary?.min ?? null,
        salaryMax: salary?.max ?? null,
        currency: salary?.currency ?? "USD",
      };
    });
}
