CREATE TABLE `app_role` (
    `code` VARCHAR(32) NOT NULL,
    `division` VARCHAR(128) NOT NULL,

    PRIMARY KEY (`code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

INSERT INTO `app_role` (`code`, `division`) VALUES
  ('finance', 'Finance & Billing'),
  ('equipment', 'Equipment & Depot'),
  ('operational', 'Operations & Management'),
  ('repair', 'Repair Operation'),
  ('hrmanagement', 'HR Management'),
  ('it', 'Information Technology'),
  ('surveyor', 'Surveyor Division');

ALTER TABLE `app_user` DROP COLUMN `division`;

ALTER TABLE `app_user` ADD CONSTRAINT `app_user_role_fkey` FOREIGN KEY (`role`) REFERENCES `app_role`(`code`) ON DELETE RESTRICT ON UPDATE CASCADE;
