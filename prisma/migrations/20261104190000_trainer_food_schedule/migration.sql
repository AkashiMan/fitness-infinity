-- AlterTable
ALTER TABLE "profiles" ADD COLUMN "chosen_trainer_id" UUID;

-- CreateEnum
CREATE TYPE "Meal" AS ENUM ('breakfast', 'lunch', 'dinner', 'snack');

-- CreateTable
CREATE TABLE "trainer_weekly_hours" (
    "id" UUID NOT NULL,
    "trainer_id" UUID NOT NULL,
    "weekday" INTEGER NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "start_time" TEXT NOT NULL,
    "end_time" TEXT NOT NULL,

    CONSTRAINT "trainer_weekly_hours_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_logs" (
    "id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "logged_on" DATE NOT NULL,
    "meal" "Meal" NOT NULL,
    "name" TEXT NOT NULL,
    "notes" TEXT,
    "calories" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "food_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "trainer_weekly_hours_trainer_id_weekday_key" ON "trainer_weekly_hours"("trainer_id", "weekday");

-- CreateIndex
CREATE INDEX "food_logs_member_id_logged_on_idx" ON "food_logs"("member_id", "logged_on");

-- AddForeignKey
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_chosen_trainer_id_fkey" FOREIGN KEY ("chosen_trainer_id") REFERENCES "trainers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trainer_weekly_hours" ADD CONSTRAINT "trainer_weekly_hours_trainer_id_fkey" FOREIGN KEY ("trainer_id") REFERENCES "trainers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_logs" ADD CONSTRAINT "food_logs_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "trainer_weekly_hours" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "food_logs" ENABLE ROW LEVEL SECURITY;
