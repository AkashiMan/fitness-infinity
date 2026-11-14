CREATE TYPE "SiteImageKind" AS ENUM ('hero', 'gallery', 'login');

CREATE TABLE "site_settings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "hero_title" TEXT,
    "hero_subtitle" TEXT,
    "about_text" TEXT,
    "address" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "opening_hours" TEXT,
    "facebook_url" TEXT,
    "instagram_url" TEXT,
    "map_url" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "site_settings_pkey" PRIMARY KEY ("id")
);

INSERT INTO "site_settings" ("id", "updated_at") VALUES ('default', CURRENT_TIMESTAMP);

ALTER TABLE "site_settings" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "site_settings" FROM anon, authenticated;

CREATE TABLE "site_images" (
    "id" UUID NOT NULL,
    "kind" "SiteImageKind" NOT NULL,
    "storage_path" TEXT NOT NULL,
    "alt_text" TEXT NOT NULL,
    "caption" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_published" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "site_images_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "site_images_kind_sort_order_idx" ON "site_images"("kind", "sort_order");

ALTER TABLE "site_images" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "site_images" FROM anon, authenticated;

ALTER TABLE "trainers" ADD COLUMN "show_on_website" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "gym_settings" ADD COLUMN "payment_account_name" TEXT;
