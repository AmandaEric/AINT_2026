-- Students can answer a question with a photo (for example, of written working).
-- Written so it is safe to run on a database that already has these.

SET @exists = (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'Questions' AND column_name = 'allow_image_upload');
SET @sql = IF(@exists = 0, 'ALTER TABLE Questions ADD COLUMN allow_image_upload TINYINT(1) NOT NULL DEFAULT 0', 'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

CREATE TABLE IF NOT EXISTS `Answer_Images` (
  `id` int NOT NULL AUTO_INCREMENT,
  `Test_id` int NOT NULL,
  `Question_id` int NOT NULL,
  `mime_type` varchar(100) NOT NULL,
  `data` mediumblob NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `Test_id` (`Test_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

SET @exists = (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'Answer_Images' AND column_name = 'attempt_id');
SET @sql = IF(@exists = 0, 'ALTER TABLE Answer_Images ADD COLUMN attempt_id BIGINT DEFAULT NULL AFTER id, ADD KEY attempt_question (attempt_id, Question_id)', 'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
