CREATE TYPE "MayaPurpose" AS ENUM ('membership', 'session');

CREATE TYPE "MayaCheckoutStatus" AS ENUM ('pending', 'paid', 'failed', 'expired', 'cancelled');

CREATE TABLE "maya_checkouts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "purpose" "MayaPurpose" NOT NULL,
    "member_id" UUID NOT NULL,
    "membership_id" UUID,
    "payment_id" UUID,
    "checkout_id" TEXT NOT NULL,
    "request_reference" TEXT NOT NULL,
    "amount_php" DECIMAL(10,2) NOT NULL,
    "status" "MayaCheckoutStatus" NOT NULL DEFAULT 'pending',
    "applied" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "maya_checkouts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "maya_checkouts_target_check" CHECK (
        ("purpose" = 'membership' AND "membership_id" IS NOT NULL AND "payment_id" IS NULL)
        OR ("purpose" = 'session' AND "payment_id" IS NOT NULL AND "membership_id" IS NULL)
    )
);

CREATE UNIQUE INDEX "maya_checkouts_checkout_id_key" ON "maya_checkouts"("checkout_id");
CREATE UNIQUE INDEX "maya_checkouts_request_reference_key" ON "maya_checkouts"("request_reference");
CREATE INDEX "maya_checkouts_member_id_idx" ON "maya_checkouts"("member_id");
CREATE INDEX "maya_checkouts_membership_id_idx" ON "maya_checkouts"("membership_id");
CREATE INDEX "maya_checkouts_payment_id_idx" ON "maya_checkouts"("payment_id");

ALTER TABLE "maya_checkouts" ADD CONSTRAINT "maya_checkouts_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "maya_checkouts" ADD CONSTRAINT "maya_checkouts_membership_id_fkey" FOREIGN KEY ("membership_id") REFERENCES "memberships"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "maya_checkouts" ADD CONSTRAINT "maya_checkouts_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "maya_checkouts" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "maya_checkouts" FROM anon, authenticated;
