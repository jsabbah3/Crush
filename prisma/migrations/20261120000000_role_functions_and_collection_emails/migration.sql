-- More job boards we can read.
ALTER TYPE "company_source" ADD VALUE IF NOT EXISTS 'workable';
ALTER TYPE "company_source" ADD VALUE IF NOT EXISTS 'rippling';
ALTER TYPE "company_source" ADD VALUE IF NOT EXISTS 'smartrecruiters';
ALTER TYPE "company_source" ADD VALUE IF NOT EXISTS 'breezy';

-- Kind of role, for /collections/<slug>/<function> pages. Backfilled by
-- scripts/backfill-role-functions.ts; set on ingest from then on.
ALTER TABLE "jobs" ADD COLUMN "role_function" TEXT;
CREATE INDEX "jobs_role_function_status_idx" ON "jobs"("role_function", "status");

-- Weekly collection emails.
CREATE TABLE "collection_subscriptions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" TEXT NOT NULL,
    "collection_id" UUID NOT NULL,
    "role_function" TEXT,
    "token" UUID NOT NULL DEFAULT gen_random_uuid(),
    "confirmed_at" TIMESTAMP(3),
    "unsubscribed_at" TIMESTAMP(3),
    "last_sent_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "collection_subscriptions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "collection_subscriptions_token_key" ON "collection_subscriptions"("token");
-- NULLS NOT DISTINCT: one "all roles" subscription per email per collection.
CREATE UNIQUE INDEX "collection_subscriptions_email_collection_id_role_function_key" ON "collection_subscriptions"("email", "collection_id", "role_function") NULLS NOT DISTINCT;
CREATE INDEX "collection_subscriptions_collection_id_idx" ON "collection_subscriptions"("collection_id");
ALTER TABLE "collection_subscriptions" ADD CONSTRAINT "collection_subscriptions_collection_id_fkey" FOREIGN KEY ("collection_id") REFERENCES "collections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Holds email addresses: never reachable through Supabase's REST API.
ALTER TABLE "collection_subscriptions" ENABLE ROW LEVEL SECURITY;

-- Old URLs of duplicate companies merged away (scripts/merge-duplicates.ts).
CREATE TABLE "company_slug_redirects" (
    "slug" TEXT NOT NULL,
    "company_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "company_slug_redirects_pkey" PRIMARY KEY ("slug")
);
CREATE INDEX "company_slug_redirects_company_id_idx" ON "company_slug_redirects"("company_id");
ALTER TABLE "company_slug_redirects" ADD CONSTRAINT "company_slug_redirects_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "company_slug_redirects" ENABLE ROW LEVEL SECURITY;
