import { redirect } from "next/navigation";
import { getAuthUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { OnboardingWizard } from "@/components/onboarding-wizard";
import { listedCollections } from "@/lib/collections";

export const metadata = {
  title: "Get started — Crush",
};

export default async function OnboardingPage() {
  const authUser = await getAuthUser();
  if (!authUser) redirect("/login");

  const [user, collections] = await Promise.all([
    prisma.user.findUnique({ where: { id: authUser.id } }),
    prisma.collection.findMany({
      where: listedCollections,
      include: {
        companies: {
          include: { company: { select: { name: true, website: true } } },
          orderBy: { displayOrder: "asc" },
          take: 5,
        },
        _count: { select: { companies: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  if (!user) redirect("/login");
  if (user.onboardingComplete) redirect("/dashboard");

  return <OnboardingWizard collections={collections} />;
}
