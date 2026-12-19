-- Teachers log in with a password they choose. New teachers, and teachers
-- who forgot their password, get a one-time code by email first.
--   password_set: 1 once the teacher has chosen a password. 0 means
--                 code_hash still holds an old permanent login code.
--   email_code_*: the emailed one-time code (only its hash), when it
--                 stops working, and how many wrong tries it has had.
-- Safe to run more than once.
SET @exists = (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'Admin' AND column_name = 'password_set');
SET @sql = IF(@exists = 0,
    'ALTER TABLE Admin
        ADD COLUMN password_set TINYINT(1) NOT NULL DEFAULT 0,
        ADD COLUMN email_code_hash CHAR(64) DEFAULT NULL,
        ADD COLUMN email_code_expires_at BIGINT NOT NULL DEFAULT 0,
        ADD COLUMN email_code_attempts INT NOT NULL DEFAULT 0',
    'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
