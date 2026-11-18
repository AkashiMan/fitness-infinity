-- Role audit and trainer certificates. This file does not insert or update
-- super_admin. Create that account with a separate UPDATE after both
-- migrations have committed.

CREATE TYPE "CertificateStatus" AS ENUM ('pending', 'verified', 'rejected');

CREATE TABLE "role_changes" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "old_role" "Role" NOT NULL,
    "new_role" "Role" NOT NULL,
    "changed_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "role_changes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "role_changes_created_at_idx" ON "role_changes"("created_at");

ALTER TABLE "role_changes"
  ADD CONSTRAINT "role_changes_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "role_changes"
  ADD CONSTRAINT "role_changes_changed_by_id_fkey"
  FOREIGN KEY ("changed_by_id") REFERENCES "profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "trainer_certificates" (
    "id" UUID NOT NULL,
    "trainer_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "issuer" TEXT NOT NULL,
    "issued_on" DATE NOT NULL,
    "file_storage_path" TEXT NOT NULL,
    "status" "CertificateStatus" NOT NULL DEFAULT 'pending',
    "reject_reason" TEXT,
    "show_on_website" BOOLEAN NOT NULL DEFAULT false,
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "trainer_certificates_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "trainer_certificates_trainer_id_idx" ON "trainer_certificates"("trainer_id");
CREATE INDEX "trainer_certificates_status_created_at_idx" ON "trainer_certificates"("status", "created_at");

ALTER TABLE "trainer_certificates"
  ADD CONSTRAINT "trainer_certificates_trainer_id_fkey"
  FOREIGN KEY ("trainer_id") REFERENCES "trainers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "trainer_certificates"
  ADD CONSTRAINT "trainer_certificates_reviewed_by_id_fkey"
  FOREIGN KEY ("reviewed_by_id") REFERENCES "profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- The API uses the table owner. The Data API cannot read or write these tables.
ALTER TABLE "role_changes" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "role_changes" FROM anon, authenticated;

ALTER TABLE "trainer_certificates" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "trainer_certificates" FROM anon, authenticated;
