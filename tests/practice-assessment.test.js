// Practice assessments: students get feedback, right away or after teacher review.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startApp, startAttempt, submit } from "./helpers/app.js";

let app;

before(async () => { app = await startApp(); });
after(async () => { await app?.stop(); });

async function createAssessment(release) {
    const r = await app.api("/api/tests", {
        method: "POST",
        as: app.teacher,
        body: {
            name: `Practice (${release})`,
            test_type: "FEEDBACK",
            max_attempts: 5,
            feedback_release: release,
            feedback_level: "college",
            feedback_tone: "encouraging",
            show_examples: true,
            questions: {
                objective: [{ text: "What is GDP?", points: 5, exampleAnswer: "The total value of goods and services a country produces in a year." }],
                qualitative: [{ text: "Is inflation always bad?", points: 5 }],
            },
        },
    });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    return r.data.code;
}

const report = (code, s) => app.api(`/api/tests/${code}/attempts/${s.attemptId}/report`, {
    method: "POST",
    body: { attemptToken: s.attemptToken },
});

test("with instant feedback, the student gets feedback right after submitting", async () => {
    const code = await createAssessment("IMMEDIATE");
    const s = await startAttempt(app, code, "Alex Moore");
    assert.equal(s.data.testType, "FEEDBACK");
    const r = await submit(app, code, s.data);
    assert.equal(r.status, 200);
    assert.equal(r.data.feedbackReady, true);
    const fb = await report(code, s.data);
    assert.equal(fb.status, 200);
    assert.match(JSON.stringify(fb.data), /Add an example/);
});

test("with teacher review, feedback waits until the teacher releases it", async () => {
    const code = await createAssessment("REVIEW");
    const s = await startAttempt(app, code, "Riley Chen");
    const r = await submit(app, code, s.data);
    assert.equal(r.data.feedbackReady, false);

    let fb = await report(code, s.data);
    assert.match(JSON.stringify(fb.data), /reviewing your feedback/);

    const rel = await app.api(`/api/tests/${code}/attempts/${s.data.attemptId}/release`, {
        method: "POST", as: app.teacher, body: { released: true },
    });
    assert.equal(rel.status, 200);
    fb = await report(code, s.data);
    assert.match(JSON.stringify(fb.data), /Add an example/);
});

test("a feedback link with the wrong token shows nothing", async () => {
    const code = await createAssessment("IMMEDIATE");
    const s = await startAttempt(app, code, "Jo Park");
    await submit(app, code, s.data);
    const fb = await report(code, { ...s.data, attemptToken: "f".repeat(64) });
    assert.equal(fb.status, 403);
});

test("the class overview summarizes what the class did well and found hard", async () => {
    const code = await createAssessment("IMMEDIATE");
    for (const name of ["Student A", "Student B"]) {
        const s = await startAttempt(app, code, name);
        await submit(app, code, s.data);
    }
    const r = await app.api(`/api/tests/${code}/class-overview`, { method: "POST", as: app.teacher, body: {} });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.match(JSON.stringify(r.data), /Most defined the term/);
});
