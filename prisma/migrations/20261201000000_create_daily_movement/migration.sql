CREATE TABLE `daily_movement` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `date` VARCHAR(10) NOT NULL,
    `carrier` VARCHAR(64) NOT NULL,
    `inImport` JSON NOT NULL,
    `inOB` JSON NOT NULL,
    `inOnHire` JSON NOT NULL,
    `outExport` JSON NOT NULL,
    `outRepo` JSON NOT NULL,
    `outFreeUse` JSON NOT NULL,
    `outOffHire` JSON NOT NULL,
    `openingStock` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `daily_movement_date_carrier_key`(`date`, `carrier`),
    INDEX `daily_movement_carrier_date_idx`(`carrier`, `date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
