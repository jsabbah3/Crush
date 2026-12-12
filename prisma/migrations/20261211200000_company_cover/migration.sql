-- The company's own share image, shown as the cover on its card.
ALTER TABLE "companies" ADD COLUMN "cover_url" TEXT;
ALTER TABLE "companies" ADD COLUMN "cover_checked_at" TIMESTAMP(3);
