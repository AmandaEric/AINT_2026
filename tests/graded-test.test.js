// A student takes a graded test from start to finish, and the teacher sees the result.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startApp, createGradedTest, startAttempt, submit, answersFor } from "./helpers/app.js";

let app, code, start;
const STUDENT = "Jamie Rivera";

before(async () => {
    app = await startApp();
    code = await createGradedTest(app);
});
after(async () => { await app?.stop(); });

test("a student can start the test and gets its questions", async () => {
    const r = await startAttempt(app, code, STUDENT);
    assert.equal(r.status, 200);
    assert.equal(r.data.testType, "GRADED");
    assert.equal(r.data.questions.objective.length, 1);
    assert.equal(r.data.questions.semi.length, 1);
    assert.equal(r.data.questions.qualitative.length, 1);
    assert.ok(r.data.attemptToken);
    start = r.data;
});

test("the answer key is never sent to the student", async () => {
    assert.ok(!JSON.stringify(start).includes("next best alternative given up"));
});

test("a student must enter a name", async () => {
    const r = await startAttempt(app, code, "   ");
    assert.equal(r.status, 400);
});

test("a wrong test code is refused", async () => {
    const r = await startAttempt(app, "ZZZZ", STUDENT);
    assert.equal(r.status, 404);
});

const followUp = (answer, token = start.attemptToken) => app.api("/api/generate-followup", {
    method: "POST",
    body: {
        testCode: code,
        attemptId: start.attemptId,
        attemptToken: token,
        questionId: start.questions.objective[0].id,
        originalQuestion: start.questions.objective[0].text,
        studentResponse: answer,
        category: "objective",
    },
});

test("the AI asks a follow-up when the answer has no example", async () => {
    const r = await followUp("It is what you give up.");
    assert.equal(r.status, 200);
    assert.equal(r.data.needsFollowUp, true);
    assert.equal(r.data.followUpQuestion, "Can you give an example?");
});

test("the AI moves on when the answer already has an example", async () => {
    const r = await followUp("It is what you give up, for example a movie ticket.");
    assert.equal(r.status, 200);
    assert.equal(r.data.needsFollowUp, false);
});

test("a follow-up request with a wrong attempt token is refused", async () => {
    const r = await followUp("anything", "f".repeat(64));
    assert.equal(r.status, 403);
});

test("submitting with a wrong attempt token is refused", async () => {
    const r = await submit(app, code, { ...start, attemptToken: "f".repeat(64) });
    assert.ok([403, 404].includes(r.status), `got ${r.status}`);
});

test("the student can submit, and the result waits for the teacher", async () => {
    const r = await submit(app, code, start);
    assert.equal(r.status, 200);
    assert.equal(r.data.testType, "GRADED");
    assert.equal(r.data.feedbackReady, false);
});

test("submitting the same attempt twice is refused", async () => {
    const r = await submit(app, code, start);
    assert.equal(r.status, 409);
});

test("the teacher sees the score, each answer and the AI feedback", async () => {
    const r = await app.api(`/api/tests/${code}/results`, { as: app.teacher });
    assert.equal(r.status, 200);
    const sub = r.data.submissions.find((s) => s.studentName === STUDENT);
    assert.ok(sub, "the student is listed");
    assert.equal(sub.percent, 70);
    assert.equal(sub.questions.length, 3);
    assert.equal(sub.questions[0].score, 7);
    assert.match(sub.questions[0].feedback, /fake feedback/);
});

test("the saved result does not keep the private answer key", async () => {
    const r = await app.api(`/api/tests/${code}/results`, { as: app.teacher });
    assert.ok(!JSON.stringify(r.data).includes("answerKey"));
});

test("the AI was given the answer key and the teacher's guidelines when grading", () => {
    const prompts = app.aiPrompts();
    assert.match(prompts, /next best alternative given up/);
    assert.match(prompts, /correct definition and one example/);
});

test("the AI never sees the student's name", () => {
    assert.ok(app.aiPrompts().length > 0, "the fake AI was called");
    assert.ok(!app.aiPrompts().includes(STUDENT), "a prompt contained the student's name");
});

test("the CSV export lists the student and score", async () => {
    const res = await fetch(`${app.base}/api/tests/${code}/results.csv`, {
        headers: { Authorization: `Bearer ${app.teacher}` },
    });
    assert.equal(res.status, 200);
    const csv = await res.text();
    const row = csv.split(/\r?\n/).find((line) => line.includes(STUDENT));
    assert.ok(row, "the CSV has a row for the student");
    assert.match(row, /70/);
});

test("names that look like spreadsheet formulas are made safe in the CSV", async () => {
    const s = await startAttempt(app, code, "=1+1");
    await submit(app, code, s.data, answersFor(s.data));
    const res = await fetch(`${app.base}/api/tests/${code}/results.csv`, {
        headers: { Authorization: `Bearer ${app.teacher}` },
    });
    const csv = await res.text();
    assert.ok(!/(^|,)=1\+1/m.test(csv), "a cell starts with = and could run as a formula");
});
