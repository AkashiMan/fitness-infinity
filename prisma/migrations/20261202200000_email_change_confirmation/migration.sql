-- AlterTable
ALTER TABLE `login_accounts`
    ADD COLUMN `pending_email` VARCHAR(191) NULL,
    ADD COLUMN `email_change_token_hash` CHAR(64) NULL,
    ADD COLUMN `email_change_expires_at` DATETIME(3) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `login_accounts_email_change_token_hash_key` ON `login_accounts`(`email_change_token_hash`);
