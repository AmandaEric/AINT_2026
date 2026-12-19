// Teacher login: "Forgot password?" emails a code to choose a new password.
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
    await signUp("teacher@school.test", "Correct Horse 9");
    await signUp("locked@school.test", "Right password 1");
});
after(async () => { await app?.stop(); });


test("forgot password: the reply is the same for unknown emails, and nothing is sent", async () => {
    const unknown = await post("/api/admin/forgot-password", { email: "ghost@school.test" });
    const known = await post("/api/admin/forgot-password", { email: "teacher@school.test" });
    assert.equal(unknown.status, 200);
    assert.equal(
        unknown.data.message.replace("ghost@school.test", "X"),
        known.data.message.replace("teacher@school.test", "X")
    );
    assert.equal(mailsTo("ghost@school.test").length, 0);
    assert.match(mailsTo("teacher@school.test").at(-1).subject, /password reset code/);
});

test("forgot password: the old password still works until a new one is saved", async () => {
    const r = await post("/api/admin/verify", { email: "teacher@school.test", password: "Correct Horse 9" });
    assert.equal(r.status, 200);
});

test("forgot password: a wrong code is refused", async () => {
    const r = await post("/api/admin/set-password", { email: "teacher@school.test", code: "WRONGXX2", password: "Brand new pass 2" });
    assert.equal(r.status, 401);
});

test("forgot password: the right code sets a new password and logs out old sessions", async () => {
    const old = await post("/api/admin/verify", { email: "teacher@school.test", password: "Correct Horse 9" });
    const r = await post("/api/admin/set-password", {
        email: "teacher@school.test", code: lastCodeFor("teacher@school.test"), password: "Brand new pass 2",
    });
    assert.equal(r.status, 200);
    assert.equal((await app.api("/api/admin/me", { as: old.data.token })).status, 401, "old session ended");
    assert.equal((await app.api("/api/admin/me", { as: r.data.token })).status, 200, "new session works");
    assert.equal((await post("/api/admin/verify", { email: "teacher@school.test", password: "Correct Horse 9" })).status, 401);
    assert.equal((await post("/api/admin/verify", { email: "teacher@school.test", password: "Brand new pass 2" })).status, 200);
});

test("forgot password also unlocks a locked account", async () => {
    for (let i = 0; i < 5; i++) {
        await post("/api/admin/verify", { email: "locked@school.test", password: `wrong-${i}-password` });
    }
    assert.equal((await post("/api/admin/verify", { email: "locked@school.test", password: "Right password 1" })).status, 429);
    await post("/api/admin/forgot-password", { email: "locked@school.test" });
    const r = await post("/api/admin/set-password", {
        email: "locked@school.test", code: lastCodeFor("locked@school.test"), password: "Unlocked pass 3",
    });
    assert.equal(r.status, 200);
    assert.equal((await post("/api/admin/verify", { email: "locked@school.test", password: "Unlocked pass 3" })).status, 200);
});
