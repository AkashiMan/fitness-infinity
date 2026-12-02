-- AlterTable
ALTER TABLE "refunds" ALTER COLUMN "payment_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "refunds" ADD COLUMN "membership_id" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "refunds_membership_id_key" ON "refunds"("membership_id");

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_membership_id_fkey" FOREIGN KEY ("membership_id") REFERENCES "memberships"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A refund belongs to a session payment or a membership package, not both.
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_one_source_check" CHECK (
  ("payment_id" IS NOT NULL AND "membership_id" IS NULL)
  OR ("payment_id" IS NULL AND "membership_id" IS NOT NULL)
);
