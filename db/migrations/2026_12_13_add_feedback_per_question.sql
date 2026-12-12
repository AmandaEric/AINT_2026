-- Feedback assessments: optional short feedback after each question.
-- Written so it is safe to run on a database that already has the column.

SET @exists = (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'tests' AND column_name = 'feedback_per_question');
SET @sql = IF(@exists = 0, 'ALTER TABLE tests ADD COLUMN feedback_per_question TINYINT(1) NOT NULL DEFAULT 0', 'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
