ALTER TABLE `app_user` DROP INDEX `app_user_username_key`;
ALTER TABLE `app_user` DROP COLUMN `username`;
CREATE UNIQUE INDEX `app_user_name_key` ON `app_user`(`name`);
