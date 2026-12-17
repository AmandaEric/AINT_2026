-- Question_Attachments was never used: nothing in AINT writes to it or reads
-- from it (question images are stored in Questions.image). Drop it, but only
-- if it is empty, so nothing can be lost. Safe to run more than once.
SET @exists = (SELECT COUNT(*) FROM information_schema.tables
    WHERE table_schema = DATABASE() AND table_name = 'Question_Attachments');
SET @sql = IF(@exists > 0, 'SELECT COUNT(*) INTO @rows FROM Question_Attachments', 'SET @rows = 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = IF(@exists > 0 AND @rows = 0, 'DROP TABLE Question_Attachments', 'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
