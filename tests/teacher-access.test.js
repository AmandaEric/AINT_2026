// Teacher pages need a login, and a teacher can only see their own tests.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startApp, createGradedTest, startAttempt, submit } from "./helpers/app.js";

let app, code, attemptId;

before(async () => {
    app = await startApp();
    code = await createGradedTest(app);
    const s = await startAttempt(app, code, "Sam Lee");
    attemptId = s.data.attemptId;
    await submit(app, code, s.data);
});
after(async () => { await app?.stop(); });

test("teacher routes need a login", async () => {
    for (const p of ["/api/admin/tests", `/api/tests/${code}/results`, `/api/tests/${code}/results.csv`, "/api/ai-settings"]) {
        const r = await app.api(p);
        assert.equal(r.status, 401, `${p} answered ${r.status} without a login`);
    }
});

test("a made-up login token is refused", async () => {
    const r = await app.api("/api/admin/tests", { as: "9".repeat(64) });
    assert.equal(r.status, 401);
});

test("a teacher's own tests are listed", async () => {
    const r = await app.api("/api/admin/tests", { as: app.teacher });
    assert.equal(r.status, 200);
    assert.ok(JSON.stringify(r.data).includes(code));
});

test("another teacher does not see the test in their list", async () => {
    const r = await app.api("/api/admin/tests", { as: app.otherTeacher });
    assert.equal(r.status, 200);
    assert.ok(!JSON.stringify(r.data).includes(code));
});

test("another teacher cannot read, change or delete the test", async () => {
    const as = app.otherTeacher;
    const tries = [
        ["GET", `/api/tests/${code}/results`],
        ["GET", `/api/tests/${code}/results.csv`],
        ["GET", `/api/tests/${code}/edit`],
        ["PATCH", `/api/tests/${code}`, { closed: true }],
        ["POST", `/api/tests/${code}/questions`, { category: "objective", text: "Sneaky?", points: 5 }],
        ["POST", `/api/tests/${code}/attempts/${attemptId}/release`, { released: true }],
        ["POST", `/api/tests/${code}/attempts/${attemptId}/regrade`, {}],
        ["DELETE", `/api/tests/${code}/attempts/${attemptId}`],
        ["DELETE", `/api/tests/${code}`],
    ];
    for (const [method, p, body] of tries) {
        const r = await app.api(p, { method, as, body });
        assert.equal(r.status, 404, `${method} ${p} answered ${r.status} for another teacher`);
    }
    // Still there for its owner.
    const own = await app.api(`/api/tests/${code}/results`, { as: app.teacher });
    assert.equal(own.status, 200);
    assert.equal(own.data.submissions.length, 1);
});
