// Teacher login: limits on emailed codes, and switching from an old login code to a password.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { startApp, createGradedTest } from "./helpers/app.js";
import { loginHelpers } from "./helpers/login.js";

// Each login test file has its own server, so the server's limits on
// login tries per minute (which these tests use a lot) are not shared.
let app, post, mailsTo, lastCodeFor, signUp;

before(async () => {
    app = await startApp();
    ({ post, mailsTo, lastCodeFor, signUp } = loginHelpers(app));
    // Teacher 2 from the test setup already has a password.
    const salt = crypto.randomBytes(16).toString("hex");
    await app.db.execute(
        "UPDATE Admin SET code_hash = ?, code_salt = ?, password_set = 1 WHERE admin_email = 'teacher2@school.test'",
        [crypto.scryptSync("Teacher two pass", salt, 32).toString("hex"), salt]
    );
});
after(async () => { await app?.stop(); });


test("5 wrong codes cancel the emailed code", async () => {
    await post("/api/admin/forgot-password", { email: "teacher2@school.test" });
    const code = lastCodeFor("teacher2@school.test");
    for (let i = 0; i < 5; i++) {
        await post("/api/admin/set-password", { email: "teacher2@school.test", code: `BADCODE${i}`, password: "Guess pass 44" });
    }
    const r = await post("/api/admin/set-password", { email: "teacher2@school.test", code, password: "Guess pass 44" });
    assert.equal(r.status, 401);
});

test("an emailed code stops working after 15 minutes", async () => {
    await post("/api/admin/forgot-password", { email: "teacher2@school.test" });
    const code = lastCodeFor("teacher2@school.test");
    await app.db.execute("UPDATE Admin SET email_code_expires_at = ? WHERE admin_email = 'teacher2@school.test'", [Date.now() - 1000]);
    const r = await post("/api/admin/set-password", { email: "teacher2@school.test", code, password: "Late pass 555" });
    assert.equal(r.status, 401);
});

test("a teacher with an old login code logs in with it, sets a password, and keeps their tests", async () => {
    // Teacher 1 from the test setup gets an old-style login code.
    const salt = crypto.randomBytes(16).toString("hex");
    await app.db.execute(
        "UPDATE Admin SET code_hash = ?, code_salt = ?, password_set = 0 WHERE admin_email = 'teacher1@school.test'",
        [crypto.scryptSync("OLDCODE2", salt, 32).toString("hex"), salt]
    );
    const code = await createGradedTest(app);

    // Old codes were not case-sensitive.
    const login = await post("/api/admin/verify", { email: "teacher1@school.test", password: " oldcode2 " });
    assert.equal(login.status, 200);
    assert.equal(login.data.mustSetPassword, true);

    const wrong = await app.api("/api/admin/change-password", {
        method: "POST", as: login.data.token, body: { currentPassword: "NOTRIGHT", newPassword: "My own pass 6" },
    });
    assert.equal(wrong.status, 403);

    const r = await app.api("/api/admin/change-password", {
        method: "POST", as: login.data.token, body: { currentPassword: "OLDCODE2", newPassword: "My own pass 6" },
    });
    assert.equal(r.status, 200);
    assert.equal((await app.api("/api/admin/me", { as: login.data.token })).status, 200, "stays logged in");
    assert.equal((await post("/api/admin/verify", { email: "teacher1@school.test", password: "OLDCODE2" })).status, 401);

    const again = await post("/api/admin/verify", { email: "teacher1@school.test", password: "My own pass 6" });
    assert.equal(again.data.mustSetPassword, false);
    const list = await app.api("/api/admin/tests", { as: again.data.token });
    assert.ok(JSON.stringify(list.data).includes(code), "their test is still there");
});

test("changing a password needs a login", async () => {
    const r = await post("/api/admin/change-password", { currentPassword: "x", newPassword: "Something long 7" });
    assert.equal(r.status, 401);
});
