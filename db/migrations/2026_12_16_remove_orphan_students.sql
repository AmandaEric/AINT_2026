-- Deleting a test or a student's attempt used to leave the student's name
-- behind in Students. Remove names that no longer belong to any score.
-- Safe to run more than once.
DELETE st FROM Students st
  LEFT JOIN Test_Scores s ON s.Students_id = st.Students_id
 WHERE s.Test_Scores_id IS NULL;
