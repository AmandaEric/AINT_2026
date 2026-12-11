-- Feedback assessments: tests that give written feedback instead of a score.
-- Written so it is safe to run on a database that already has the columns.

SET @exists = (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'tests' AND column_name = 'test_type');
SET @sql = IF(@exists = 0, 'ALTER TABLE tests ADD COLUMN test_type VARCHAR(20) NOT NULL DEFAULT ''GRADED''', 'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @exists = (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'tests' AND column_name = 'feedback_release');
SET @sql = IF(@exists = 0, 'ALTER TABLE tests ADD COLUMN feedback_release VARCHAR(20) NOT NULL DEFAULT ''REVIEW''', 'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @exists = (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'tests' AND column_name = 'show_examples');
SET @sql = IF(@exists = 0, 'ALTER TABLE tests ADD COLUMN show_examples TINYINT(1) NOT NULL DEFAULT 1', 'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @exists = (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'tests' AND column_name = 'feedback_level');
SET @sql = IF(@exists = 0, 'ALTER TABLE tests ADD COLUMN feedback_level VARCHAR(40) DEFAULT NULL', 'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @exists = (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'tests' AND column_name = 'feedback_tone');
SET @sql = IF(@exists = 0, 'ALTER TABLE tests ADD COLUMN feedback_tone VARCHAR(40) DEFAULT NULL', 'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @exists = (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'tests' AND column_name = 'class_overview_json');
SET @sql = IF(@exists = 0, 'ALTER TABLE tests ADD COLUMN class_overview_json LONGTEXT', 'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @exists = (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'tests' AND column_name = 'class_overview_at');
SET @sql = IF(@exists = 0, 'ALTER TABLE tests ADD COLUMN class_overview_at DATETIME DEFAULT NULL', 'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @exists = (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'Questions' AND column_name = 'example_answer');
SET @sql = IF(@exists = 0, 'ALTER TABLE Questions ADD COLUMN example_answer TEXT', 'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @exists = (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'Test_Scores' AND column_name = 'feedback_json');
SET @sql = IF(@exists = 0, 'ALTER TABLE Test_Scores ADD COLUMN feedback_json LONGTEXT', 'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @exists = (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'Test_Scores' AND column_name = 'feedback_released');
SET @sql = IF(@exists = 0, 'ALTER TABLE Test_Scores ADD COLUMN feedback_released TINYINT(1) NOT NULL DEFAULT 0', 'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
