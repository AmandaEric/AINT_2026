
/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;
SET @MYSQLDUMP_TEMP_LOG_BIN = @@SESSION.SQL_LOG_BIN;
SET @@SESSION.SQL_LOG_BIN= 0;
SET @@GLOBAL.GTID_PURGED=/*!80000 '+'*/ '625cfe24-f02c-11f0-b71d-9efe1fa1cb17:1-337';
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Admin` (
  `Admin_id` int NOT NULL AUTO_INCREMENT,
  `admin_email` varchar(255) NOT NULL,
  `code_hash` varchar(64) DEFAULT NULL,
  `code_salt` varchar(32) DEFAULT NULL,
  `failed_attempts` int NOT NULL DEFAULT '0',
  `locked_until` bigint NOT NULL DEFAULT '0',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`Admin_id`),
  UNIQUE KEY `admin_email` (`admin_email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `AI_Settings` (
  `AI_Settings_id` int NOT NULL AUTO_INCREMENT,
  `Admin_id` int NOT NULL,
  `provider` varchar(50) NOT NULL,
  `api_key_encrypted` text NOT NULL,
  `model` varchar(150) NOT NULL,
  `backup_provider` varchar(50) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`AI_Settings_id`),
  UNIQUE KEY `unique_admin_ai_settings` (`Admin_id`),
  CONSTRAINT `fk_ai_settings_admin` FOREIGN KEY (`Admin_id`) REFERENCES `Admin` (`Admin_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Allowed_Tabs` (
  `id` int NOT NULL AUTO_INCREMENT,
  `test_id` int NOT NULL,
  `allowed_url` varchar(500) NOT NULL,
  `match_type` enum('EXACT','DOMAIN') NOT NULL DEFAULT 'DOMAIN',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `unique_allowed_tab` (`test_id`,`allowed_url`),
  KEY `idx_allowed_tabs_test` (`test_id`),
  CONSTRAINT `fk_allowed_tabs_test` FOREIGN KEY (`test_id`) REFERENCES `tests` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Answer_Images` (
  `id` int NOT NULL AUTO_INCREMENT,
  `attempt_id` bigint DEFAULT NULL,
  `Test_id` int NOT NULL,
  `Question_id` int NOT NULL,
  `mime_type` varchar(100) NOT NULL,
  `data` mediumblob NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `Test_id` (`Test_id`),
  KEY `attempt_question` (`attempt_id`,`Question_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Answer_Recordings` (
  `id` int NOT NULL AUTO_INCREMENT,
  `attempt_id` bigint NOT NULL,
  `test_code` varchar(20) NOT NULL,
  `question_id` int DEFAULT NULL,
  `question_text` varchar(1000) DEFAULT NULL,
  `kind` varchar(20) NOT NULL,
  `mime_type` varchar(100) NOT NULL,
  `duration_ms` int NOT NULL DEFAULT '0',
  `started_at` datetime(3) DEFAULT NULL,
  `video_data` longblob NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `viewed_at` timestamp NULL DEFAULT NULL,
  `downloaded_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `attempt_id` (`attempt_id`),
  KEY `test_code` (`test_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Exam_Attempts` (
  `attempt_id` bigint NOT NULL AUTO_INCREMENT,
  `test_code` varchar(10) NOT NULL,
  `student_name` varchar(255) NOT NULL,
  `attempt_token_hash` char(64) DEFAULT NULL,
  `started_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `submitted_at` timestamp NULL DEFAULT NULL,
  `status` enum('IN_PROGRESS','SUBMITTED','ABANDONED') DEFAULT 'IN_PROGRESS',
  PRIMARY KEY (`attempt_id`),
  UNIQUE KEY `uq_exam_attempt_token_hash` (`attempt_token_hash`),
  KEY `idx_attempt_test` (`test_code`),
  KEY `idx_attempt_student` (`student_name`),
  KEY `idx_attempts_lookup` (`test_code`,`student_name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Proctoring_Events` (
  `id` int NOT NULL AUTO_INCREMENT,
  `exam_code` varchar(32) NOT NULL,
  `event_type` varchar(100) NOT NULL,
  `details` text,
  `url` varchar(1000) DEFAULT NULL,
  `event_timestamp` datetime(3) DEFAULT NULL,
  `last_seen_at` datetime(3) DEFAULT NULL,
  `ended_at` datetime(3) DEFAULT NULL,
  `away_ms` int unsigned NOT NULL DEFAULT '0',
  `repeat_count` int unsigned NOT NULL DEFAULT '1',
  `attempt_id` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_proctoring_exam_time` (`exam_code`,`event_timestamp`),
  KEY `idx_proctoring_attempt` (`attempt_id`),
  KEY `idx_proctoring_attempt_type` (`attempt_id`,`event_type`,`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Question_Attachments` (
  `Question_id` int NOT NULL,
  `file_name` varchar(255) NOT NULL,
  `mime_type` varchar(100) NOT NULL,
  `data` mediumblob NOT NULL,
  PRIMARY KEY (`Question_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Questions` (
  `Question_id` int NOT NULL AUTO_INCREMENT,
  `Test_id` int NOT NULL,
  `category` enum('objective','semi','qualitative') NOT NULL,
  `question_text` varchar(1000) NOT NULL,
  `points` int NOT NULL DEFAULT '10',
  `allow_image_upload` tinyint(1) NOT NULL DEFAULT '0',
  `image` mediumtext,
  `example_answer` text,
  PRIMARY KEY (`Question_id`),
  KEY `fk_questions_test` (`Test_id`),
  CONSTRAINT `fk_questions_test` FOREIGN KEY (`Test_id`) REFERENCES `tests` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `schema_migrations` (
  `name` varchar(255) NOT NULL,
  `applied_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `School_Settings` (
  `id` int NOT NULL AUTO_INCREMENT,
  `school_name` varchar(255) DEFAULT NULL,
  `ai_provider` varchar(50) DEFAULT NULL,
  `ai_api_key_encrypted` text,
  `ai_model` varchar(150) DEFAULT NULL,
  `ai_backup_provider` varchar(50) DEFAULT NULL,
  `ai_backup_model` varchar(150) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `ai_backup_api_key_encrypted` text,
  `allowed_admin_domains` text,
  `email_from_name` varchar(255) DEFAULT NULL,
  `email_from_address` varchar(255) DEFAULT NULL,
  `smtp_host` varchar(255) DEFAULT NULL,
  `smtp_port` int DEFAULT NULL,
  `smtp_secure` tinyint(1) NOT NULL DEFAULT '0',
  `smtp_require_tls` tinyint(1) NOT NULL DEFAULT '0',
  `smtp_username` varchar(255) DEFAULT NULL,
  `smtp_password_encrypted` text,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Sessions` (
  `token_hash` char(64) NOT NULL,
  `Admin_id` int NOT NULL,
  `expires_at` bigint NOT NULL,
  PRIMARY KEY (`token_hash`),
  KEY `fk_sessions_admin` (`Admin_id`),
  CONSTRAINT `fk_sessions_admin` FOREIGN KEY (`Admin_id`) REFERENCES `Admin` (`Admin_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Students` (
  `Students_id` int NOT NULL AUTO_INCREMENT,
  `student_name` varchar(100) NOT NULL,
  PRIMARY KEY (`Students_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Test_Reading_Materials` (
  `id` int NOT NULL AUTO_INCREMENT,
  `test_code` varchar(4) NOT NULL,
  `file_name` varchar(255) NOT NULL,
  `mime_type` varchar(100) NOT NULL DEFAULT 'application/pdf',
  `file_data` mediumblob NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `unique_test_material` (`test_code`),
  CONSTRAINT `fk_reading_material_test` FOREIGN KEY (`test_code`) REFERENCES `tests` (`test_code`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `Test_Scores` (
  `Test_Scores_id` int NOT NULL AUTO_INCREMENT,
  `Test_id` int NOT NULL,
  `Students_id` int NOT NULL,
  `score_percent` int DEFAULT NULL,
  `grading_failed` tinyint(1) NOT NULL DEFAULT '0',
  `summary` text,
  `duration_seconds` int DEFAULT NULL,
  `submitted_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `details_json` longtext,
  `email_sent` tinyint(1) NOT NULL DEFAULT '0',
  `attempt_id` bigint DEFAULT NULL,
  `feedback_json` longtext,
  `feedback_released` tinyint(1) NOT NULL DEFAULT '0',
  PRIMARY KEY (`Test_Scores_id`),
  UNIQUE KEY `uq_score_attempt` (`attempt_id`),
  KEY `fk_test_scores_test` (`Test_id`),
  KEY `fk_test_scores_student` (`Students_id`),
  CONSTRAINT `fk_test_scores_student` FOREIGN KEY (`Students_id`) REFERENCES `Students` (`Students_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_test_scores_test` FOREIGN KEY (`Test_id`) REFERENCES `tests` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `tests` (
  `id` int NOT NULL AUTO_INCREMENT,
  `admin_id` int NOT NULL,
  `test_code` varchar(4) NOT NULL,
  `test_name` varchar(255) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `grading_guidelines` text,
  `timer_enabled` tinyint(1) NOT NULL DEFAULT '0',
  `time_limit_minutes` int DEFAULT NULL,
  `max_attempts` int DEFAULT '1',
  `test_type` varchar(20) NOT NULL DEFAULT 'GRADED',
  `feedback_release` varchar(20) NOT NULL DEFAULT 'REVIEW',
  `show_examples` tinyint(1) NOT NULL DEFAULT '1',
  `feedback_level` varchar(40) DEFAULT NULL,
  `feedback_tone` varchar(40) DEFAULT NULL,
  `feedback_per_question` tinyint(1) NOT NULL DEFAULT '0',
  `class_overview_json` longtext,
  `class_overview_at` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `test_code` (`test_code`),
  KEY `fk_tests_admin` (`admin_id`),
  CONSTRAINT `fk_tests_admin` FOREIGN KEY (`admin_id`) REFERENCES `Admin` (`Admin_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
SET @@SESSION.SQL_LOG_BIN = @MYSQLDUMP_TEMP_LOG_BIN;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

