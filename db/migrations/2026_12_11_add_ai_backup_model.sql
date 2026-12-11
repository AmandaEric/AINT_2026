-- The backup AI provider needs its own model name: a model from one
-- provider (for example gemini-2.5-flash) does not exist on another.
-- Written so it is safe to run on a database that already has the column.
SET @column_exists = (
    SELECT COUNT(*)
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND table_name = 'School_Settings'
      AND column_name = 'ai_backup_model'
);

SET @sql = IF(
    @column_exists = 0,
    'ALTER TABLE School_Settings ADD COLUMN ai_backup_model VARCHAR(150) DEFAULT NULL AFTER ai_backup_provider',
    'SELECT 1'
);

PREPARE add_backup_model_stmt FROM @sql;
EXECUTE add_backup_model_stmt;
DEALLOCATE PREPARE add_backup_model_stmt;
