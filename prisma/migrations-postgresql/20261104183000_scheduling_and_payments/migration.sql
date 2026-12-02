ALTER TYPE "MembershipStatus" ADD VALUE IF NOT EXISTS 'pending';
ALTER TYPE "MembershipStatus" ADD VALUE IF NOT EXISTS 'rejected';

ALTER TABLE "profiles" ADD COLUMN "goal" TEXT NOT NULL DEFAULT 'Maintenance';

ALTER TABLE "trainers" ADD COLUMN "specialization" TEXT NOT NULL DEFAULT 'General Fitness';
ALTER TABLE "trainers" ADD COLUMN "shift_start" TEXT NOT NULL DEFAULT '08:00';
ALTER TABLE "trainers" ADD COLUMN "shift_end" TEXT NOT NULL DEFAULT '16:00';
ALTER TABLE "trainers" ADD COLUMN "payment_qr_path" TEXT;

ALTER TABLE "membership_plans" ADD COLUMN "description" TEXT NOT NULL DEFAULT '';
ALTER TABLE "membership_plans" ADD COLUMN "benefits" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "memberships" ADD COLUMN "reference" TEXT;
ALTER TABLE "memberships" ADD COLUMN "proof_storage_path" TEXT;
ALTER TABLE "memberships" ADD COLUMN "reject_reason" TEXT;
ALTER TABLE "memberships" ADD COLUMN "reviewed_at" TIMESTAMP(3);
ALTER TABLE "memberships" ADD COLUMN "reviewed_by_id" UUID;

ALTER TABLE "memberships" ADD CONSTRAINT "memberships_reviewed_by_id_fkey"
  FOREIGN KEY ("reviewed_by_id") REFERENCES "profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "gym_settings" ADD COLUMN "membership_qr_path" TEXT;
ALTER TABLE "gym_settings" ADD COLUMN "cancellation_refund_hours" INTEGER NOT NULL DEFAULT 24;
ALTER TABLE "gym_settings" ADD COLUMN "no_show_refund_percent" INTEGER NOT NULL DEFAULT 25;

CREATE TABLE "trainer_blocked_slots" (
    "id" UUID NOT NULL,
    "trainer_id" UUID NOT NULL,
    "starts_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "trainer_blocked_slots_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "trainer_blocked_slots_trainer_id_starts_at_key" ON "trainer_blocked_slots"("trainer_id", "starts_at");
CREATE INDEX "trainer_blocked_slots_trainer_id_starts_at_idx" ON "trainer_blocked_slots"("trainer_id", "starts_at");

ALTER TABLE "trainer_blocked_slots" ADD CONSTRAINT "trainer_blocked_slots_trainer_id_fkey"
  FOREIGN KEY ("trainer_id") REFERENCES "trainers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "appointments" ADD COLUMN "purpose" TEXT NOT NULL DEFAULT 'Training session';
ALTER TABLE "appointments" ADD COLUMN "notes" TEXT;
ALTER TABLE "appointments" ADD COLUMN "member_goal" TEXT NOT NULL DEFAULT 'Maintenance';

ALTER TABLE "payments" ADD COLUMN "proof_storage_path" TEXT;

ALTER TABLE "trainer_blocked_slots" ENABLE ROW LEVEL SECURITY;

UPDATE "membership_plans"
SET "description" = 'Gym access for one month.',
    "benefits" = ARRAY['Gym floor access', 'Book trainers while active']
WHERE "name" = 'Monthly' AND "description" = '';

UPDATE "membership_plans"
SET "description" = 'Gym access for three months.',
    "benefits" = ARRAY['Gym floor access', 'Book trainers while active', 'Lower monthly cost']
WHERE "name" = 'Quarterly' AND "description" = '';

UPDATE "membership_plans"
SET "description" = 'Gym access for one year.',
    "benefits" = ARRAY['Gym floor access', 'Book trainers while active', 'Best yearly rate']
WHERE "name" = 'Annual' AND "description" = '';
