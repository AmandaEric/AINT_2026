-- When each clip actually started recording (UTC). created_at is only when
-- the upload arrived, which can be later and out of order.
-- Safe to run on a database that already has this column.
SET @exists = (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'Answer_Recordings' AND column_name = 'started_at');
SET @sql = IF(@exists = 0, 'ALTER TABLE Answer_Recordings ADD COLUMN started_at DATETIME(3) DEFAULT NULL AFTER duration_ms', 'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
