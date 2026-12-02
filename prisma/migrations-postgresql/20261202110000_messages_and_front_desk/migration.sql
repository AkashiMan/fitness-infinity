CREATE TABLE "messages" (
    "id" UUID NOT NULL,
    "sender_id" UUID NOT NULL,
    "recipient_id" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "read_at" TIMESTAMP(3),

    CONSTRAINT "messages_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "messages" ADD CONSTRAINT "messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "messages" ADD CONSTRAINT "messages_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX "messages_sender_id_recipient_id_created_at_idx" ON "messages"("sender_id", "recipient_id", "created_at");
CREATE INDEX "messages_recipient_id_read_at_idx" ON "messages"("recipient_id", "read_at");

ALTER TABLE "messages" ADD CONSTRAINT "messages_not_self" CHECK ("sender_id" <> "recipient_id");
ALTER TABLE "messages" ADD CONSTRAINT "messages_body_len" CHECK (char_length("body") BETWEEN 1 AND 1000);

ALTER TABLE "attendance" ALTER COLUMN "scanned_by_id" DROP NOT NULL;

CREATE TABLE "front_desk_devices" (
    "id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "label" TEXT NOT NULL DEFAULT 'Front desk',
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),

    CONSTRAINT "front_desk_devices_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "front_desk_devices_token_hash_key" ON "front_desk_devices"("token_hash");

ALTER TABLE "front_desk_devices" ADD CONSTRAINT "front_desk_devices_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "attendance" ADD COLUMN "kiosk_device_id" UUID;

ALTER TABLE "attendance" ADD CONSTRAINT "attendance_kiosk_device_id_fkey" FOREIGN KEY ("kiosk_device_id") REFERENCES "front_desk_devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "attendance_kiosk_device_id_idx" ON "attendance"("kiosk_device_id");

ALTER TABLE "messages" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "messages" FROM anon, authenticated;

ALTER TABLE "front_desk_devices" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "front_desk_devices" FROM anon, authenticated;
