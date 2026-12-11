SET @column_exists = (
    SELECT COUNT(*)
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND table_name = 'School_Settings'
      AND column_name = 'smtp_require_tls'
);

SET @sql = IF(
    @column_exists = 0,
    'ALTER TABLE School_Settings ADD COLUMN smtp_require_tls TINYINT(1) NOT NULL DEFAULT 0',
    'SELECT 1'
);

PREPARE smtp_tls_stmt FROM @sql;
EXECUTE smtp_tls_stmt;
DEALLOCATE PREPARE smtp_tls_stmt;
