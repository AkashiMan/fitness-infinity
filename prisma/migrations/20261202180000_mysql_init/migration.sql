-- CreateTable
CREATE TABLE `profiles` (
    `id` CHAR(36) NOT NULL,
    `email` VARCHAR(191) NOT NULL,
    `role` ENUM('admin', 'member', 'trainer', 'super_admin') NOT NULL DEFAULT 'member',
    `full_name` VARCHAR(191) NULL,
    `phone` VARCHAR(191) NULL,
    `address` TEXT NULL,
    `avatar_path` TEXT NULL,
    `goal` VARCHAR(191) NOT NULL DEFAULT 'Maintenance',
    `dark_mode` BOOLEAN NOT NULL DEFAULT false,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `chosen_trainer_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `profiles_email_key`(`email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `trainers` (
    `id` CHAR(36) NOT NULL,
    `profile_id` CHAR(36) NOT NULL,
    `bio` TEXT NULL,
    `specialization` VARCHAR(191) NOT NULL DEFAULT 'General Fitness',
    `shift_start` VARCHAR(191) NOT NULL DEFAULT '08:00',
    `shift_end` VARCHAR(191) NOT NULL DEFAULT '16:00',
    `payment_qr_path` TEXT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `show_on_website` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `trainers_profile_id_key`(`profile_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `membership_plans` (
    `id` CHAR(36) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `description` TEXT NOT NULL,
    `benefits` JSON NOT NULL,
    `duration_days` INTEGER NOT NULL,
    `price_php` DECIMAL(10, 2) NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `memberships` (
    `id` CHAR(36) NOT NULL,
    `member_id` CHAR(36) NOT NULL,
    `plan_id` CHAR(36) NOT NULL,
    `starts_at` DATETIME(3) NOT NULL,
    `ends_at` DATETIME(3) NOT NULL,
    `status` ENUM('pending', 'active', 'expired', 'cancelled', 'rejected') NOT NULL DEFAULT 'active',
    `reference` VARCHAR(191) NULL,
    `proof_storage_path` TEXT NULL,
    `proof_sha256` VARCHAR(128) NULL,
    `reject_reason` TEXT NULL,
    `reviewed_at` DATETIME(3) NULL,
    `reviewed_by_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `memberships_member_id_status_idx`(`member_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `gym_settings` (
    `id` VARCHAR(191) NOT NULL DEFAULT 'default',
    `session_fee_php` DECIMAL(10, 2) NOT NULL DEFAULT 500,
    `qr_storage_path` TEXT NULL,
    `membership_qr_path` TEXT NULL,
    `cancellation_refund_hours` INTEGER NOT NULL DEFAULT 24,
    `no_show_refund_percent` INTEGER NOT NULL DEFAULT 25,
    `emergency_trainer_share_percent` INTEGER NOT NULL DEFAULT 0,
    `payment_account_name` VARCHAR(191) NULL,
    `timezone` VARCHAR(191) NOT NULL DEFAULT 'Asia/Manila',
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `gym_theme` (
    `id` VARCHAR(191) NOT NULL DEFAULT 'default',
    `bg` VARCHAR(191) NOT NULL DEFAULT '#0B0D10',
    `surface` VARCHAR(191) NOT NULL DEFAULT '#151A21',
    `text` VARCHAR(191) NOT NULL DEFAULT '#F4F6F8',
    `muted` VARCHAR(191) NOT NULL DEFAULT '#9AA4B2',
    `accent` VARCHAR(191) NOT NULL DEFAULT '#FACC15',
    `accent_contrast` VARCHAR(191) NOT NULL DEFAULT '#0F172A',
    `success` VARCHAR(191) NOT NULL DEFAULT '#22C55E',
    `warning` VARCHAR(191) NOT NULL DEFAULT '#F59E0B',
    `danger` VARCHAR(191) NOT NULL DEFAULT '#EF4444',
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `announcements` (
    `id` CHAR(36) NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `body` TEXT NOT NULL,
    `is_published` BOOLEAN NOT NULL DEFAULT true,
    `created_by_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `trainer_availability` (
    `id` CHAR(36) NOT NULL,
    `trainer_id` CHAR(36) NOT NULL,
    `starts_at` DATETIME(3) NOT NULL,
    `ends_at` DATETIME(3) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `trainer_availability_trainer_id_starts_at_idx`(`trainer_id`, `starts_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `trainer_weekly_hours` (
    `id` CHAR(36) NOT NULL,
    `trainer_id` CHAR(36) NOT NULL,
    `weekday` INTEGER NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `start_time` VARCHAR(191) NOT NULL,
    `end_time` VARCHAR(191) NOT NULL,

    UNIQUE INDEX `trainer_weekly_hours_trainer_id_weekday_key`(`trainer_id`, `weekday`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `foods` (
    `id` CHAR(36) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `aliases` JSON NOT NULL,
    `kcal_per_100g` DECIMAL(6, 1) NULL,
    `protein_g_per_100g` DECIMAL(5, 1) NULL,
    `default_serving_label` VARCHAR(191) NOT NULL,
    `default_serving_grams` DECIMAL(6, 1) NOT NULL,
    `source` VARCHAR(191) NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `foods_name_idx`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `food_logs` (
    `id` CHAR(36) NOT NULL,
    `member_id` CHAR(36) NOT NULL,
    `food_id` CHAR(36) NULL,
    `logged_on` DATE NOT NULL,
    `meal` ENUM('breakfast', 'lunch', 'dinner', 'snack') NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `notes` TEXT NULL,
    `grams` DECIMAL(6, 1) NULL,
    `calories` INTEGER NULL,
    `protein_g` DECIMAL(6, 1) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `food_logs_member_id_logged_on_idx`(`member_id`, `logged_on`),
    INDEX `food_logs_food_id_idx`(`food_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `trainer_blocked_slots` (
    `id` CHAR(36) NOT NULL,
    `trainer_id` CHAR(36) NOT NULL,
    `starts_at` DATETIME(3) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `trainer_blocked_slots_trainer_id_starts_at_idx`(`trainer_id`, `starts_at`),
    UNIQUE INDEX `trainer_blocked_slots_trainer_id_starts_at_key`(`trainer_id`, `starts_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `appointments` (
    `id` CHAR(36) NOT NULL,
    `member_id` CHAR(36) NOT NULL,
    `trainer_id` CHAR(36) NOT NULL,
    `starts_at` DATETIME(3) NOT NULL,
    `ends_at` DATETIME(3) NOT NULL,
    `status` ENUM('awaiting_payment', 'verifying', 'paid', 'approved', 'completed', 'no_show', 'cancelled', 'expired') NOT NULL,
    `purpose` VARCHAR(191) NOT NULL DEFAULT 'Training session',
    `notes` TEXT NULL,
    `member_goal` VARCHAR(191) NOT NULL DEFAULT 'Maintenance',
    `hold_expires_at` DATETIME(3) NULL,
    `cancelled_at` DATETIME(3) NULL,
    `cancel_reason` TEXT NULL,
    `cancelled_by` ENUM('member', 'trainer', 'system') NULL,
    `completed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `appointments_trainer_id_starts_at_idx`(`trainer_id`, `starts_at`),
    INDEX `appointments_member_id_status_idx`(`member_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payments` (
    `id` CHAR(36) NOT NULL,
    `appointment_id` CHAR(36) NOT NULL,
    `member_id` CHAR(36) NOT NULL,
    `amount_php` DECIMAL(10, 2) NOT NULL,
    `status` ENUM('awaiting_payment', 'verifying', 'verified', 'rejected', 'expired') NOT NULL,
    `reference` VARCHAR(80) NULL,
    `proof_storage_path` TEXT NULL,
    `proof_sha256` VARCHAR(128) NULL,
    `verified_at` DATETIME(3) NULL,
    `verified_by_id` CHAR(36) NULL,
    `rejected_at` DATETIME(3) NULL,
    `reject_reason` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `payments_appointment_id_key`(`appointment_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `maya_checkouts` (
    `id` CHAR(36) NOT NULL,
    `purpose` ENUM('membership', 'session') NOT NULL,
    `member_id` CHAR(36) NOT NULL,
    `membership_id` CHAR(36) NULL,
    `payment_id` CHAR(36) NULL,
    `checkout_id` VARCHAR(191) NOT NULL,
    `request_reference` VARCHAR(191) NOT NULL,
    `amount_php` DECIMAL(10, 2) NOT NULL,
    `status` ENUM('pending', 'paid', 'failed', 'expired', 'cancelled') NOT NULL DEFAULT 'pending',
    `applied` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `maya_checkouts_checkout_id_key`(`checkout_id`),
    UNIQUE INDEX `maya_checkouts_request_reference_key`(`request_reference`),
    INDEX `maya_checkouts_member_id_idx`(`member_id`),
    INDEX `maya_checkouts_membership_id_idx`(`membership_id`),
    INDEX `maya_checkouts_payment_id_idx`(`payment_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `refunds` (
    `id` CHAR(36) NOT NULL,
    `payment_id` CHAR(36) NULL,
    `membership_id` CHAR(36) NULL,
    `amount_php` DECIMAL(10, 2) NOT NULL,
    `reason` TEXT NOT NULL,
    `status` ENUM('queued', 'sent') NOT NULL DEFAULT 'queued',
    `sent_at` DATETIME(3) NULL,
    `sent_by_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `refunds_payment_id_key`(`payment_id`),
    UNIQUE INDEX `refunds_membership_id_key`(`membership_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `refund_requests` (
    `id` CHAR(36) NOT NULL,
    `member_id` CHAR(36) NOT NULL,
    `membership_id` CHAR(36) NOT NULL,
    `amount_php` DECIMAL(10, 2) NOT NULL,
    `reason` TEXT NOT NULL,
    `account_details` TEXT NOT NULL,
    `status` ENUM('pending', 'approved', 'denied') NOT NULL DEFAULT 'pending',
    `deny_note` TEXT NULL,
    `reviewed_at` DATETIME(3) NULL,
    `reviewed_by_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `refund_requests_member_id_status_idx`(`member_id`, `status`),
    INDEX `refund_requests_membership_id_idx`(`membership_id`),
    INDEX `refund_requests_reviewed_by_id_idx`(`reviewed_by_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `cancellation_requests` (
    `id` CHAR(36) NOT NULL,
    `appointment_id` CHAR(36) NOT NULL,
    `member_id` CHAR(36) NOT NULL,
    `reason` TEXT NOT NULL,
    `status` ENUM('pending', 'approved', 'denied') NOT NULL DEFAULT 'pending',
    `trainer_share_percent` INTEGER NOT NULL,
    `refund_amount_php` DECIMAL(10, 2) NOT NULL,
    `trainer_share_php` DECIMAL(10, 2) NOT NULL,
    `deny_note` TEXT NULL,
    `reviewed_by_id` CHAR(36) NULL,
    `reviewed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `cancellation_requests_appointment_id_key`(`appointment_id`),
    INDEX `cancellation_requests_member_id_status_idx`(`member_id`, `status`),
    INDEX `cancellation_requests_reviewed_by_id_idx`(`reviewed_by_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pending_signups` (
    `email` VARCHAR(191) NOT NULL,
    `full_name` VARCHAR(191) NOT NULL,
    `code_hash` VARCHAR(255) NOT NULL,
    `code_salt` VARCHAR(255) NOT NULL DEFAULT '',
    `verifier` VARCHAR(191) NOT NULL DEFAULT 'scrypt',
    `expires_at` DATETIME(3) NOT NULL,
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `sent_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`email`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `site_settings` (
    `id` VARCHAR(191) NOT NULL DEFAULT 'default',
    `hero_title` TEXT NULL,
    `hero_subtitle` TEXT NULL,
    `about_text` TEXT NULL,
    `address` TEXT NULL,
    `phone` VARCHAR(191) NULL,
    `email` VARCHAR(191) NULL,
    `opening_hours` TEXT NULL,
    `facebook_url` TEXT NULL,
    `instagram_url` TEXT NULL,
    `map_url` TEXT NULL,
    `gym_name` VARCHAR(191) NULL,
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `user_status_changes` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `old_active` BOOLEAN NOT NULL,
    `new_active` BOOLEAN NOT NULL,
    `changed_by_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `user_status_changes_user_id_idx`(`user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `role_changes` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `old_role` ENUM('admin', 'member', 'trainer', 'super_admin') NOT NULL,
    `new_role` ENUM('admin', 'member', 'trainer', 'super_admin') NOT NULL,
    `changed_by_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `role_changes_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `trainer_certificates` (
    `id` CHAR(36) NOT NULL,
    `trainer_id` CHAR(36) NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `issuer` VARCHAR(191) NOT NULL,
    `issued_on` DATE NOT NULL,
    `file_storage_path` TEXT NOT NULL,
    `status` ENUM('pending', 'verified', 'rejected') NOT NULL DEFAULT 'pending',
    `reject_reason` TEXT NULL,
    `show_on_website` BOOLEAN NOT NULL DEFAULT false,
    `reviewed_by_id` CHAR(36) NULL,
    `reviewed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `trainer_certificates_trainer_id_idx`(`trainer_id`),
    INDEX `trainer_certificates_status_created_at_idx`(`status`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `attendance` (
    `id` CHAR(36) NOT NULL,
    `member_id` CHAR(36) NOT NULL,
    `checked_in_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `local_date` DATE NOT NULL,
    `method` ENUM('qr', 'manual') NOT NULL,
    `scanned_by_id` CHAR(36) NULL,
    `kiosk_device_id` CHAR(36) NULL,
    `membership_id` CHAR(36) NULL,
    `membership_status` VARCHAR(191) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `attendance_local_date_idx`(`local_date`),
    INDEX `attendance_kiosk_device_id_idx`(`kiosk_device_id`),
    UNIQUE INDEX `attendance_member_id_local_date_key`(`member_id`, `local_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `front_desk_devices` (
    `id` CHAR(36) NOT NULL,
    `token_hash` VARCHAR(128) NOT NULL,
    `label` VARCHAR(191) NOT NULL DEFAULT 'Front desk',
    `created_by_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `last_used_at` DATETIME(3) NULL,
    `revoked_at` DATETIME(3) NULL,

    UNIQUE INDEX `front_desk_devices_token_hash_key`(`token_hash`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `messages` (
    `id` CHAR(36) NOT NULL,
    `sender_id` CHAR(36) NOT NULL,
    `recipient_id` CHAR(36) NOT NULL,
    `body` TEXT NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `read_at` DATETIME(3) NULL,

    INDEX `messages_sender_id_recipient_id_created_at_idx`(`sender_id`, `recipient_id`, `created_at`),
    INDEX `messages_recipient_id_read_at_idx`(`recipient_id`, `read_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `attendance_deletions` (
    `id` CHAR(36) NOT NULL,
    `attendance_id` CHAR(36) NOT NULL,
    `deleted_by_id` CHAR(36) NULL,
    `reason` TEXT NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `attendance_deletions_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `site_images` (
    `id` CHAR(36) NOT NULL,
    `kind` ENUM('hero', 'gallery', 'login', 'logo') NOT NULL,
    `storage_path` TEXT NOT NULL,
    `alt_text` VARCHAR(180) NOT NULL,
    `caption` VARCHAR(300) NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,
    `is_published` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `site_images_kind_sort_order_idx`(`kind`, `sort_order`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `profiles` ADD CONSTRAINT `profiles_chosen_trainer_id_fkey` FOREIGN KEY (`chosen_trainer_id`) REFERENCES `trainers`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `trainers` ADD CONSTRAINT `trainers_profile_id_fkey` FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `memberships` ADD CONSTRAINT `memberships_member_id_fkey` FOREIGN KEY (`member_id`) REFERENCES `profiles`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `memberships` ADD CONSTRAINT `memberships_plan_id_fkey` FOREIGN KEY (`plan_id`) REFERENCES `membership_plans`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `memberships` ADD CONSTRAINT `memberships_reviewed_by_id_fkey` FOREIGN KEY (`reviewed_by_id`) REFERENCES `profiles`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `announcements` ADD CONSTRAINT `announcements_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `profiles`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `trainer_availability` ADD CONSTRAINT `trainer_availability_trainer_id_fkey` FOREIGN KEY (`trainer_id`) REFERENCES `trainers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `trainer_weekly_hours` ADD CONSTRAINT `trainer_weekly_hours_trainer_id_fkey` FOREIGN KEY (`trainer_id`) REFERENCES `trainers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `food_logs` ADD CONSTRAINT `food_logs_member_id_fkey` FOREIGN KEY (`member_id`) REFERENCES `profiles`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `food_logs` ADD CONSTRAINT `food_logs_food_id_fkey` FOREIGN KEY (`food_id`) REFERENCES `foods`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `trainer_blocked_slots` ADD CONSTRAINT `trainer_blocked_slots_trainer_id_fkey` FOREIGN KEY (`trainer_id`) REFERENCES `trainers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `appointments` ADD CONSTRAINT `appointments_member_id_fkey` FOREIGN KEY (`member_id`) REFERENCES `profiles`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `appointments` ADD CONSTRAINT `appointments_trainer_id_fkey` FOREIGN KEY (`trainer_id`) REFERENCES `trainers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_appointment_id_fkey` FOREIGN KEY (`appointment_id`) REFERENCES `appointments`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_member_id_fkey` FOREIGN KEY (`member_id`) REFERENCES `profiles`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `maya_checkouts` ADD CONSTRAINT `maya_checkouts_member_id_fkey` FOREIGN KEY (`member_id`) REFERENCES `profiles`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `maya_checkouts` ADD CONSTRAINT `maya_checkouts_membership_id_fkey` FOREIGN KEY (`membership_id`) REFERENCES `memberships`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `maya_checkouts` ADD CONSTRAINT `maya_checkouts_payment_id_fkey` FOREIGN KEY (`payment_id`) REFERENCES `payments`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `refunds` ADD CONSTRAINT `refunds_payment_id_fkey` FOREIGN KEY (`payment_id`) REFERENCES `payments`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `refunds` ADD CONSTRAINT `refunds_membership_id_fkey` FOREIGN KEY (`membership_id`) REFERENCES `memberships`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `refund_requests` ADD CONSTRAINT `refund_requests_member_id_fkey` FOREIGN KEY (`member_id`) REFERENCES `profiles`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `refund_requests` ADD CONSTRAINT `refund_requests_membership_id_fkey` FOREIGN KEY (`membership_id`) REFERENCES `memberships`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `refund_requests` ADD CONSTRAINT `refund_requests_reviewed_by_id_fkey` FOREIGN KEY (`reviewed_by_id`) REFERENCES `profiles`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cancellation_requests` ADD CONSTRAINT `cancellation_requests_appointment_id_fkey` FOREIGN KEY (`appointment_id`) REFERENCES `appointments`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cancellation_requests` ADD CONSTRAINT `cancellation_requests_member_id_fkey` FOREIGN KEY (`member_id`) REFERENCES `profiles`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cancellation_requests` ADD CONSTRAINT `cancellation_requests_reviewed_by_id_fkey` FOREIGN KEY (`reviewed_by_id`) REFERENCES `profiles`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_status_changes` ADD CONSTRAINT `user_status_changes_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `profiles`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_status_changes` ADD CONSTRAINT `user_status_changes_changed_by_id_fkey` FOREIGN KEY (`changed_by_id`) REFERENCES `profiles`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `role_changes` ADD CONSTRAINT `role_changes_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `profiles`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `role_changes` ADD CONSTRAINT `role_changes_changed_by_id_fkey` FOREIGN KEY (`changed_by_id`) REFERENCES `profiles`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `trainer_certificates` ADD CONSTRAINT `trainer_certificates_trainer_id_fkey` FOREIGN KEY (`trainer_id`) REFERENCES `trainers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `trainer_certificates` ADD CONSTRAINT `trainer_certificates_reviewed_by_id_fkey` FOREIGN KEY (`reviewed_by_id`) REFERENCES `profiles`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attendance` ADD CONSTRAINT `attendance_member_id_fkey` FOREIGN KEY (`member_id`) REFERENCES `profiles`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attendance` ADD CONSTRAINT `attendance_scanned_by_id_fkey` FOREIGN KEY (`scanned_by_id`) REFERENCES `profiles`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attendance` ADD CONSTRAINT `attendance_kiosk_device_id_fkey` FOREIGN KEY (`kiosk_device_id`) REFERENCES `front_desk_devices`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attendance` ADD CONSTRAINT `attendance_membership_id_fkey` FOREIGN KEY (`membership_id`) REFERENCES `memberships`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `front_desk_devices` ADD CONSTRAINT `front_desk_devices_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `profiles`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `messages` ADD CONSTRAINT `messages_sender_id_fkey` FOREIGN KEY (`sender_id`) REFERENCES `profiles`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `messages` ADD CONSTRAINT `messages_recipient_id_fkey` FOREIGN KEY (`recipient_id`) REFERENCES `profiles`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attendance_deletions` ADD CONSTRAINT `attendance_deletions_deleted_by_id_fkey` FOREIGN KEY (`deleted_by_id`) REFERENCES `profiles`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO `gym_settings` (`id`, `updated_at`) VALUES ('default', CURRENT_TIMESTAMP(3));
INSERT INTO `gym_theme` (`id`, `updated_at`) VALUES ('default', CURRENT_TIMESTAMP(3));
INSERT INTO `site_settings` (`id`, `updated_at`) VALUES ('default', CURRENT_TIMESTAMP(3));

