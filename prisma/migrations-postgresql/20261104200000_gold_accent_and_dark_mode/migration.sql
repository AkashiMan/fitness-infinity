-- AlterTable
ALTER TABLE "profiles" ADD COLUMN "dark_mode" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "gym_theme" ALTER COLUMN "accent" SET DEFAULT '#FACC15';
ALTER TABLE "gym_theme" ALTER COLUMN "accent_contrast" SET DEFAULT '#0F172A';

UPDATE "gym_theme"
SET "accent" = '#FACC15', "accent_contrast" = '#0F172A'
WHERE "id" = 'default' AND "accent" = '#E11D2E';
