import { type IngestedJob, fetchJson, isRemoteLocation, isUSOrRemote, normalizeJobType, parseSalary } from "./normalize";

type WorkableJob = {
  title: string;
  shortcode: string;
  employment_type: string | null;
  telecommuting: boolean | null;
  url: string | null;
  published_on: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  description: string | null;
};

/** apply.workable.com/<slug> — the widget API includes descriptions. */
export async function fetchWorkableJobs(slug: string): Promise<IngestedJob[]> {
  const data = await fetchJson<{ jobs?: WorkableJob[] }>(
    `https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(slug)}?details=true`,
  );
  return (data?.jobs ?? [])
    .map((j) => ({ j, location: [j.city, j.state, j.country].filter(Boolean).join(", ") || null }))
    .filter(({ j, location }) => j.telecommuting || isUSOrRemote(location))
    .map(({ j, location }) => {
      const description = j.description ?? "";
      const salary = parseSalary(description);
      return {
        externalJobId: j.shortcode,
        title: j.title,
        description,
        type: normalizeJobType(j.employment_type),
        location,
        remote: !!j.telecommuting || isRemoteLocation(location),
        url: j.url,
        postedAt: j.published_on ? new Date(j.published_on) : null,
        salaryMin: salary?.min ?? null,
        salaryMax: salary?.max ?? null,
        currency: salary?.currency ?? "USD",
      };
    });
}
