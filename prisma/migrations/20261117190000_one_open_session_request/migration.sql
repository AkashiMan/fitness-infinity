CREATE UNIQUE INDEX appointments_one_open_request_per_member
ON appointments (member_id)
WHERE status IN (
  'awaiting_payment'::"AppointmentStatus",
  'verifying'::"AppointmentStatus",
  'paid'::"AppointmentStatus"
);
