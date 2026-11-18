-- Gym check-ins. The API uses the table owner. The Data API cannot read or write these tables.

CREATE TYPE "AttendanceMethod" AS ENUM ('qr', 'manual');

CREATE TABLE "attendance" (
    "id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "checked_in_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "local_date" DATE NOT NULL,
    "method" "AttendanceMethod" NOT NULL,
    "scanned_by_id" UUID NOT NULL,
    "membership_id" UUID,
    "membership_status" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attendance_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "attendance_member_id_local_date_key" ON "attendance"("member_id", "local_date");
CREATE INDEX "attendance_local_date_idx" ON "attendance"("local_date");

ALTER TABLE "attendance"
  ADD CONSTRAINT "attendance_member_id_fkey"
  FOREIGN KEY ("member_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "attendance"
  ADD CONSTRAINT "attendance_scanned_by_id_fkey"
  FOREIGN KEY ("scanned_by_id") REFERENCES "profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "attendance"
  ADD CONSTRAINT "attendance_membership_id_fkey"
  FOREIGN KEY ("membership_id") REFERENCES "memberships"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "attendance_deletions" (
    "id" UUID NOT NULL,
    "attendance_id" UUID NOT NULL,
    "deleted_by_id" UUID,
    "reason" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attendance_deletions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "attendance_deletions_created_at_idx" ON "attendance_deletions"("created_at");

ALTER TABLE "attendance_deletions"
  ADD CONSTRAINT "attendance_deletions_deleted_by_id_fkey"
  FOREIGN KEY ("deleted_by_id") REFERENCES "profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "attendance" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "attendance" FROM anon, authenticated;

ALTER TABLE "attendance_deletions" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "attendance_deletions" FROM anon, authenticated;
