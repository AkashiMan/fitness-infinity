-- CreateEnum
CREATE TYPE "RefundRequestStatus" AS ENUM ('pending', 'approved', 'denied');

-- CreateTable
CREATE TABLE "refund_requests" (
    "id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "membership_id" UUID NOT NULL,
    "amount_php" DECIMAL(10,2) NOT NULL,
    "reason" TEXT NOT NULL,
    "account_details" TEXT NOT NULL,
    "status" "RefundRequestStatus" NOT NULL DEFAULT 'pending',
    "deny_note" TEXT,
    "reviewed_at" TIMESTAMP(3),
    "reviewed_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "refund_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "refund_requests_member_id_status_idx" ON "refund_requests"("member_id", "status");

-- CreateIndex
CREATE INDEX "refund_requests_membership_id_idx" ON "refund_requests"("membership_id");

-- CreateIndex
CREATE INDEX "refund_requests_reviewed_by_id_idx" ON "refund_requests"("reviewed_by_id");

-- One open request per package. A denied request can be replaced.
CREATE UNIQUE INDEX "refund_requests_one_pending_key" ON "refund_requests"("membership_id") WHERE "status" = 'pending';

-- AddForeignKey
ALTER TABLE "refund_requests" ADD CONSTRAINT "refund_requests_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refund_requests" ADD CONSTRAINT "refund_requests_membership_id_fkey" FOREIGN KEY ("membership_id") REFERENCES "memberships"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refund_requests" ADD CONSTRAINT "refund_requests_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Enable RLS so the table is not exposed through the Data API. The API uses the table owner.
ALTER TABLE "refund_requests" ENABLE ROW LEVEL SECURITY;
