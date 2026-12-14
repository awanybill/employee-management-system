-- Runs once, the first time the Docker volume is created.
-- The image already creates the application database and user.
CREATE DATABASE IF NOT EXISTS ems_test
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

GRANT ALL PRIVILEGES ON ems_test.* TO 'ems_user'@'%';
FLUSH PRIVILEGES;
