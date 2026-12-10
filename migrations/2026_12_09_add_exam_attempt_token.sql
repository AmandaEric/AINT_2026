ALTER TABLE Exam_Attempts
    ADD COLUMN attempt_token_hash CHAR(64) NULL AFTER student_name,
    ADD UNIQUE KEY uq_exam_attempt_token_hash (attempt_token_hash);
