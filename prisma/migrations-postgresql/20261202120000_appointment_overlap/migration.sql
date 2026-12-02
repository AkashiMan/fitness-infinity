CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE appointments
ADD CONSTRAINT appointments_no_overlapping_time
EXCLUDE USING gist (
  trainer_id WITH =,
  tsrange(starts_at, ends_at, '[)') WITH &&
)
WHERE (status IN (
  'awaiting_payment'::"AppointmentStatus",
  'verifying'::"AppointmentStatus",
  'paid'::"AppointmentStatus",
  'approved'::"AppointmentStatus",
  'completed'::"AppointmentStatus",
  'no_show'::"AppointmentStatus"
));
