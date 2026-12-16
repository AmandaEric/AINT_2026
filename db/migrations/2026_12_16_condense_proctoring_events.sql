-- Store proctoring events more compactly.
--   * A "left" event and its "came back" event (tab hidden/visible, window
--     blur/focus, not maximized/maximized) are now saved as ONE row with the
--     time the student came back (ended_at) and the total time away (away_ms).
--   * The same event repeated within a minute adds to repeat_count on the
--     existing row instead of adding a new row. last_seen_at is the latest one.
--   * The website address has its own column (url) instead of being glued
--     onto the details text.
--   * event_timestamp is a real date-time column instead of text.
-- Written so it is safe to run on a database that already has these.

-- url
SET @exists = (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'Proctoring_Events' AND column_name = 'url');
SET @sql = IF(@exists = 0, 'ALTER TABLE Proctoring_Events ADD COLUMN url VARCHAR(1000) DEFAULT NULL AFTER details', 'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Move "... | URL: https://..." out of details into url.
UPDATE Proctoring_Events
   SET url = SUBSTRING_INDEX(details, ' | URL: ', -1),
       details = SUBSTRING_INDEX(details, ' | URL: ', 1)
 WHERE url IS NULL AND details LIKE '% | URL: %';

UPDATE Proctoring_Events
   SET url = SUBSTRING(details, 6),
       details = NULL
 WHERE url IS NULL AND details LIKE 'URL: %';

-- event_timestamp: text -> DATETIME(3). Old values look like
-- "2026-12-16 10:01:05.123". Anything that does not is cleared first,
-- so the conversion cannot fail.
SET @is_text = (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'Proctoring_Events'
      AND column_name = 'event_timestamp' AND data_type IN ('varchar', 'char', 'text'));

SET @sql = IF(@is_text > 0,
    'UPDATE Proctoring_Events SET event_timestamp = NULL
      WHERE event_timestamp IS NOT NULL
        AND event_timestamp NOT REGEXP ''^[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{1,6})?$''',
    'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = IF(@is_text > 0,
    'ALTER TABLE Proctoring_Events MODIFY COLUMN event_timestamp DATETIME(3) DEFAULT NULL',
    'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- last_seen_at
SET @exists = (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'Proctoring_Events' AND column_name = 'last_seen_at');
SET @sql = IF(@exists = 0, 'ALTER TABLE Proctoring_Events ADD COLUMN last_seen_at DATETIME(3) DEFAULT NULL AFTER event_timestamp', 'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- ended_at
SET @exists = (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'Proctoring_Events' AND column_name = 'ended_at');
SET @sql = IF(@exists = 0, 'ALTER TABLE Proctoring_Events ADD COLUMN ended_at DATETIME(3) DEFAULT NULL AFTER last_seen_at', 'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- away_ms
SET @exists = (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'Proctoring_Events' AND column_name = 'away_ms');
SET @sql = IF(@exists = 0, 'ALTER TABLE Proctoring_Events ADD COLUMN away_ms INT UNSIGNED NOT NULL DEFAULT 0 AFTER ended_at', 'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- repeat_count
SET @exists = (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'Proctoring_Events' AND column_name = 'repeat_count');
SET @sql = IF(@exists = 0, 'ALTER TABLE Proctoring_Events ADD COLUMN repeat_count INT UNSIGNED NOT NULL DEFAULT 1 AFTER away_ms', 'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

UPDATE Proctoring_Events SET last_seen_at = event_timestamp WHERE last_seen_at IS NULL;

-- Finding the latest event of one type for one attempt.
SET @exists = (SELECT COUNT(*) FROM information_schema.statistics
    WHERE table_schema = DATABASE() AND table_name = 'Proctoring_Events' AND index_name = 'idx_proctoring_attempt_type');
SET @sql = IF(@exists = 0, 'ALTER TABLE Proctoring_Events ADD KEY idx_proctoring_attempt_type (attempt_id, event_type, id)', 'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Pair up events saved before this change: give each "left" row the time of
-- the first matching "came back" row after it (before the student left again),
-- then remove the "came back" rows that were folded in.
UPDATE Proctoring_Events l
  JOIN (
        SELECT lv.id, MIN(rt.event_timestamp) AS returned_at
          FROM Proctoring_Events lv
          JOIN Proctoring_Events rt
            ON rt.attempt_id = lv.attempt_id
           AND rt.event_type = CASE lv.event_type
                                 WHEN 'TAB_HIDDEN' THEN 'TAB_VISIBLE'
                                 WHEN 'WINDOW_BLUR' THEN 'WINDOW_FOCUS'
                                 WHEN 'WINDOW_NOT_MAXIMIZED' THEN 'WINDOW_MAXIMIZED'
                               END
           AND rt.event_timestamp >= lv.event_timestamp
         WHERE lv.event_type IN ('TAB_HIDDEN', 'WINDOW_BLUR', 'WINDOW_NOT_MAXIMIZED')
           AND lv.ended_at IS NULL
           AND NOT EXISTS (
                SELECT 1 FROM Proctoring_Events nx
                 WHERE nx.attempt_id = lv.attempt_id
                   AND nx.event_type = lv.event_type
                   AND nx.id <> lv.id
                   AND nx.event_timestamp > lv.event_timestamp
                   AND nx.event_timestamp <= rt.event_timestamp)
         GROUP BY lv.id
       ) m ON m.id = l.id
   SET l.ended_at = m.returned_at,
       l.away_ms = GREATEST(0, TIMESTAMPDIFF(MICROSECOND, l.event_timestamp, m.returned_at) DIV 1000);

DELETE rt FROM Proctoring_Events rt
  JOIN Proctoring_Events lv
    ON lv.attempt_id = rt.attempt_id
   AND lv.event_type = CASE rt.event_type
                         WHEN 'TAB_VISIBLE' THEN 'TAB_HIDDEN'
                         WHEN 'WINDOW_FOCUS' THEN 'WINDOW_BLUR'
                         WHEN 'WINDOW_MAXIMIZED' THEN 'WINDOW_NOT_MAXIMIZED'
                       END
   AND lv.ended_at = rt.event_timestamp
 WHERE rt.event_type IN ('TAB_VISIBLE', 'WINDOW_FOCUS', 'WINDOW_MAXIMIZED');
