CREATE TABLE `daily_movement_email_schedule` (
    `id` INTEGER NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `time` VARCHAR(5) NOT NULL,
    `days` JSON NOT NULL,
    `recipients` JSON NOT NULL,
    `lastSentDate` VARCHAR(10) NULL,
    `updatedAt` DATETIME(3) NOT NULL,
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;