-- Existing rows were checked before these indexes were added.
-- No occupying appointment shared a trainer and start time.
-- No payment or membership reference collided within or across those tables.
-- Rejected rows keep their reference and receipt hash.

CREATE UNIQUE INDEX appointments_one_slot_per_trainer
ON appointments (trainer_id, starts_at)
WHERE status IN (
  'awaiting_payment'::"AppointmentStatus",
  'verifying'::"AppointmentStatus",
  'paid'::"AppointmentStatus",
  'approved'::"AppointmentStatus",
  'completed'::"AppointmentStatus",
  'no_show'::"AppointmentStatus"
);

CREATE UNIQUE INDEX payments_reference_lower_key
ON payments (lower(reference))
WHERE reference IS NOT NULL;

CREATE UNIQUE INDEX memberships_reference_lower_key
ON memberships (lower(reference))
WHERE reference IS NOT NULL;

ALTER TABLE payments ADD COLUMN proof_sha256 TEXT;
ALTER TABLE memberships ADD COLUMN proof_sha256 TEXT;

ALTER TABLE site_settings ADD COLUMN gym_name TEXT;

ALTER TABLE profiles ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE "user_status_changes" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "old_active" BOOLEAN NOT NULL,
    "new_active" BOOLEAN NOT NULL,
    "changed_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_status_changes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "user_status_changes_user_id_idx" ON "user_status_changes"("user_id");

ALTER TABLE "user_status_changes"
  ADD CONSTRAINT "user_status_changes_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "user_status_changes"
  ADD CONSTRAINT "user_status_changes_changed_by_id_fkey"
  FOREIGN KEY ("changed_by_id") REFERENCES "profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "user_status_changes" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "user_status_changes" FROM anon, authenticated;
