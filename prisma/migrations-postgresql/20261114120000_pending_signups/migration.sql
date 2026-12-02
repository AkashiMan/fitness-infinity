CREATE TABLE "pending_signups" (
    "email" TEXT NOT NULL,
    "full_name" TEXT NOT NULL,
    "code_hash" TEXT NOT NULL,
    "code_salt" TEXT NOT NULL DEFAULT '',
    "verifier" TEXT NOT NULL DEFAULT 'scrypt',
    "expires_at" TIMESTAMP(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "sent_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pending_signups_pkey" PRIMARY KEY ("email")
);

ALTER TABLE "pending_signups" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "pending_signups" FROM anon, authenticated;
