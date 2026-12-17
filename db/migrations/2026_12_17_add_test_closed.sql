-- A teacher can close a test: nobody new can start it, and students
-- already taking it can still finish. Safe to run more than once.
SET @exists = (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'tests' AND column_name = 'is_closed');
SET @sql = IF(@exists = 0, 'ALTER TABLE tests ADD COLUMN is_closed TINYINT(1) NOT NULL DEFAULT 0', 'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
