-- Member cancellation reasons and emergency-cancellation review.
-- Existing rows stay valid: new columns are nullable or defaulted.

ALTER TABLE "gym_settings"
  ADD COLUMN "emergency_trainer_share_percent" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "gym_settings"
  ADD CONSTRAINT "gym_settings_emergency_trainer_share_percent_check"
  CHECK ("emergency_trainer_share_percent" BETWEEN 0 AND 100);

CREATE TYPE "CancelledBy" AS ENUM ('member', 'trainer', 'system');

ALTER TABLE "appointments" ADD COLUMN "cancel_reason" TEXT;
ALTER TABLE "appointments" ADD COLUMN "cancelled_by" "CancelledBy";

CREATE TYPE "CancellationRequestStatus" AS ENUM ('pending', 'approved', 'denied');

CREATE TABLE "cancellation_requests" (
    "id" UUID NOT NULL,
    "appointment_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "CancellationRequestStatus" NOT NULL DEFAULT 'pending',
    "trainer_share_percent" INTEGER NOT NULL,
    "refund_amount_php" DECIMAL(10,2) NOT NULL,
    "trainer_share_php" DECIMAL(10,2) NOT NULL,
    "deny_note" TEXT,
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cancellation_requests_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "cancellation_requests_trainer_share_percent_check" CHECK ("trainer_share_percent" BETWEEN 0 AND 100),
    CONSTRAINT "cancellation_requests_amounts_check" CHECK ("refund_amount_php" >= 0 AND "trainer_share_php" >= 0)
);

CREATE UNIQUE INDEX "cancellation_requests_appointment_id_key" ON "cancellation_requests"("appointment_id");
CREATE INDEX "cancellation_requests_member_id_status_idx" ON "cancellation_requests"("member_id", "status");
CREATE INDEX "cancellation_requests_reviewed_by_id_idx" ON "cancellation_requests"("reviewed_by_id");

-- One open emergency request per session. A decided request stays on that same row.
CREATE UNIQUE INDEX "cancellation_requests_one_pending_idx"
  ON "cancellation_requests"("appointment_id")
  WHERE "status" = 'pending';

ALTER TABLE "cancellation_requests"
  ADD CONSTRAINT "cancellation_requests_appointment_id_fkey"
  FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "cancellation_requests"
  ADD CONSTRAINT "cancellation_requests_member_id_fkey"
  FOREIGN KEY ("member_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "cancellation_requests"
  ADD CONSTRAINT "cancellation_requests_reviewed_by_id_fkey"
  FOREIGN KEY ("reviewed_by_id") REFERENCES "profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- The API uses the table owner. The Data API cannot read or write this table.
ALTER TABLE "cancellation_requests" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "cancellation_requests" FROM anon, authenticated;
