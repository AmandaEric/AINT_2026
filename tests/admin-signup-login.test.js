// Teacher login: signing up with an emailed code, and logging in with a password.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { startApp } from "./helpers/app.js";
import { loginHelpers } from "./helpers/login.js";

// Each login test file has its own server, so the server's limits on
// login tries per minute (which these tests use a lot) are not shared.
let app, post, mailsTo, lastCodeFor, signUp;

before(async () => {
    app = await startApp();
    ({ post, mailsTo, lastCodeFor, signUp } = loginHelpers(app));
});
after(async () => { await app?.stop(); });

test("a new teacher from an approved domain is emailed a sign-up code", async () => {
    const r = await post("/api/admin/request-code", { email: "new.teacher@school.test" });
    assert.equal(r.status, 200);
    assert.equal(r.data.status, "sent");
    const mail = mailsTo("new.teacher@school.test");
    assert.equal(mail.length, 1);
    assert.match(mail[0].subject, /sign-up code/);
});

test("the emailed code is not stored, only its hash", async () => {
    const code = lastCodeFor("new.teacher@school.test");
    const [[row]] = await app.db.query("SELECT email_code_hash FROM Admin WHERE admin_email = 'new.teacher@school.test'");
    assert.equal(row.email_code_hash, crypto.createHash("sha256").update(code).digest("hex"));
});

test("a password shorter than 8 characters is refused, and does not use up the code", async () => {
    const r = await post("/api/admin/set-password", {
        email: "new.teacher@school.test", code: lastCodeFor("new.teacher@school.test"), password: "short",
    });
    assert.equal(r.status, 400);
    assert.match(r.data.error, /at least 8 characters/);
});

test("the code plus a good password creates the account and logs in", async () => {
    const r = await post("/api/admin/set-password", {
        email: "new.teacher@school.test", code: lastCodeFor("new.teacher@school.test"), password: "Correct Horse 9",
    });
    assert.equal(r.status, 200);
    const me = await app.api("/api/admin/me", { as: r.data.token });
    assert.equal(me.status, 200);
    assert.equal(me.data.admin.admin_email, "new.teacher@school.test");
});

test("the password is stored only as a salted hash", async () => {
    const [[row]] = await app.db.query("SELECT code_hash, code_salt, password_set FROM Admin WHERE admin_email = 'new.teacher@school.test'");
    assert.equal(Number(row.password_set), 1);
    assert.ok(!row.code_hash.includes("Correct Horse"));
    assert.equal(row.code_hash, crypto.scryptSync("Correct Horse 9", row.code_salt, 32).toString("hex"));
});

test("a sign-up code works only once", async () => {
    const code = mailsTo("new.teacher@school.test").at(-1).text.match(/: ([A-Z0-9]{8})/)[1];
    const r = await post("/api/admin/set-password", { email: "new.teacher@school.test", code, password: "Another pass 1" });
    assert.equal(r.status, 401);
});

test("next time, the same email is asked for its password, and no email is sent", async () => {
    const before = app.emails().length;
    const r = await post("/api/admin/request-code", { email: "new.teacher@school.test" });
    assert.equal(r.data.status, "existing");
    assert.equal(app.emails().length, before);
});

test("an email from an unapproved domain cannot sign up", async () => {
    const r = await post("/api/admin/request-code", { email: "someone@gmail.com" });
    assert.equal(r.status, 403);
    assert.equal(mailsTo("someone@gmail.com").length, 0);
});

test("the right password logs in", async () => {
    const r = await post("/api/admin/verify", { email: "New.Teacher@school.test ", password: "Correct Horse 9" });
    assert.equal(r.status, 200);
    assert.ok(r.data.token);
    assert.equal(r.data.mustSetPassword, false);
});

test("a wrong password, or the right one in different capitals, is refused", async () => {
    let r = await post("/api/admin/verify", { email: "new.teacher@school.test", password: "Wrong horse 9" });
    assert.equal(r.status, 401);
    r = await post("/api/admin/verify", { email: "new.teacher@school.test", password: "CORRECT HORSE 9" });
    assert.equal(r.status, 401);
    r = await post("/api/admin/verify", { email: "nobody@school.test", password: "Correct Horse 9" });
    assert.equal(r.status, 401);
});

test("5 wrong passwords lock the account for a while, even for the right password", async () => {
    await signUp("locked@school.test", "Right password 1");
    for (let i = 0; i < 5; i++) {
        await post("/api/admin/verify", { email: "locked@school.test", password: `wrong-${i}-password` });
    }
    const r = await post("/api/admin/verify", { email: "locked@school.test", password: "Right password 1" });
    assert.equal(r.status, 429);
    assert.match(r.data.error, /Forgot password/);
});
