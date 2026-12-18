// Attempt limits, closing a test, and deleting things cleanly.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startApp, createGradedTest, startAttempt, submit } from "./helpers/app.js";

let app, code;

before(async () => {
    app = await startApp();
    code = await createGradedTest(app, { max_attempts: 2 });
});
after(async () => { await app?.stop(); });

test("a student gets only the allowed number of attempts", async () => {
    const first = await startAttempt(app, code, "Pat Kim");
    await submit(app, code, first.data);
    const second = await startAttempt(app, code, "Pat Kim");
    assert.equal(second.status, 200);
    assert.equal(second.data.attemptNumber, 2);
    await submit(app, code, second.data);
    const third = await startAttempt(app, code, "Pat Kim");
    assert.equal(third.status, 403);
    assert.match(third.data.error, /all 2 allowed attempts/);
});

test("a closed test cannot be started, and reopening it works", async () => {
    let r = await app.api(`/api/tests/${code}`, { method: "PATCH", as: app.teacher, body: { closed: true } });
    assert.equal(r.status, 200);
    r = await startAttempt(app, code, "New Student");
    assert.equal(r.status, 403);
    assert.match(r.data.error, /closed/);

    r = await app.api(`/api/tests/${code}`, { method: "PATCH", as: app.teacher, body: { closed: false } });
    assert.equal(r.status, 200);
    r = await startAttempt(app, code, "New Student");
    assert.equal(r.status, 200);
});

test("a student who started before the test closed can still submit", async () => {
    const s = await startAttempt(app, code, "Early Bird");
    await app.api(`/api/tests/${code}`, { method: "PATCH", as: app.teacher, body: { closed: true } });
    const r = await submit(app, code, s.data);
    assert.equal(r.status, 200);
    await app.api(`/api/tests/${code}`, { method: "PATCH", as: app.teacher, body: { closed: false } });
});

test("deleting an attempt removes it and lets the student try again", async () => {
    const results = await app.api(`/api/tests/${code}/results`, { as: app.teacher });
    const sub = results.data.submissions.find((s) => s.studentName === "Pat Kim");
    const r = await app.api(`/api/tests/${code}/attempts/${sub.attemptId}`, { method: "DELETE", as: app.teacher });
    assert.equal(r.status, 200);
    const [[left]] = await app.db.query(
        `SELECT (SELECT COUNT(*) FROM Exam_Attempts WHERE attempt_id = ?) AS attempts,
                (SELECT COUNT(*) FROM Test_Scores WHERE attempt_id = ?) AS scores`,
        [sub.attemptId, sub.attemptId]
    );
    assert.equal(Number(left.attempts), 0);
    assert.equal(Number(left.scores), 0);
    const again = await startAttempt(app, code, "Pat Kim");
    assert.equal(again.status, 200);
});

test("deleting a test stops its code working and leaves nothing behind", async () => {
    const r = await app.api(`/api/tests/${code}`, { method: "DELETE", as: app.teacher });
    assert.equal(r.status, 200);
    const s = await startAttempt(app, code, "Late Student");
    assert.equal(s.status, 404);
    const [[left]] = await app.db.query(
        `SELECT (SELECT COUNT(*) FROM Exam_Attempts WHERE test_code = ?) AS attempts,
                (SELECT COUNT(*) FROM Questions q LEFT JOIN tests t ON t.id = q.Test_id WHERE t.id IS NULL) AS orphanQuestions,
                (SELECT COUNT(*) FROM Test_Scores s LEFT JOIN Exam_Attempts ea ON ea.attempt_id = s.attempt_id WHERE ea.attempt_id IS NULL) AS orphanScores,
                (SELECT COUNT(*) FROM Students) AS students`,
        [code]
    );
    assert.deepEqual(
        { attempts: Number(left.attempts), orphanQuestions: Number(left.orphanQuestions), orphanScores: Number(left.orphanScores), students: Number(left.students) },
        { attempts: 0, orphanQuestions: 0, orphanScores: 0, students: 0 }
    );
});
