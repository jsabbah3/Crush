"use server";

import { prisma } from "@/lib/prisma";
import { descriptionParagraphs } from "@/lib/job-text";

/** The opening of a posting's description, as plain paragraphs (public data). */
export async function getJobBrief(jobId: string): Promise<string[]> {
  if (!/^[0-9a-f-]{36}$/i.test(jobId)) return [];
  const job = await prisma.job.findUnique({ where: { id: jobId }, select: { description: true } });
  return job ? descriptionParagraphs(job.description) : [];
}
