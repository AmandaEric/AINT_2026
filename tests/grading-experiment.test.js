// The grading experiment script runs all three rounds and writes its spreadsheets.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startApp } from "./helpers/app.js";

let app, out;
const run = (round) => promisify(execFile)(process.execPath, ["scripts/grading-experiment.js", round], {
    env: {
        ...process.env, AINT_SITE: app.base, AINT_TOKEN: app.teacher,
        EXPERIMENT_OUT: out, EXPERIMENT_CONFIG: path.join(out, "config.json"), EXPERIMENT_FAST: "1",
    },
});

before(async () => {
    app = await startApp();
    out = fs.mkdtempSync(path.join(os.tmpdir(), "aint-experiment-"));
    // The real settings file, with 3 answers instead of 10, so the test stays
    // under the server's limit of 20 regrades a minute.
    const config = JSON.parse(fs.readFileSync("scripts/grading-experiment.json", "utf8"));
    config.answers = config.answers.filter((_, i) => [0, 3, 7].includes(i));
    fs.writeFileSync(path.join(out, "config.json"), JSON.stringify(config));
});
after(async () => {
    await app?.stop();
    if (out) fs.rmSync(out, { recursive: true, force: true });
});

test("before: makes a closed test, grades each answer 3 times, saves before.csv", { timeout: 60000 }, async () => {
    const { stdout } = await run("before");
    assert.match(stdout, /0 of 3 answers got scores more than 1 point apart/);
    const csv = fs.readFileSync(path.join(out, "before.csv"), "utf8").trim().split("\r\n");
    assert.equal(csv.length, 4);
    assert.match(csv[1], /^1,strong,7,7,7,7,7,0,no,7,/);

    const { code } = JSON.parse(fs.readFileSync(path.join(out, "state.json"), "utf8"));
    const start = await app.api(`/api/tests/${code}/start`, { method: "POST", body: { studentName: "Real Student" } });
    assert.equal(start.status, 403, "the experiment test is closed to students");
    assert.ok(!app.aiPrompts().includes("Experiment answer"), "the AI never sees the names");
});

test("after: adds the answer key, grades 3 more times, saves after.csv and comparison.csv", { timeout: 60000 }, async () => {
    const { stdout } = await run("after");
    assert.match(stdout, /BEFORE vs AFTER/);
    assert.ok(fs.existsSync(path.join(out, "after.csv")));
    assert.ok(fs.existsSync(path.join(out, "comparison.csv")));
    const prompts = app.aiPrompts();
    assert.match(prompts, /value of the next best alternative given up when making a choice/);
});

test("cleanup: deletes the experiment test but keeps the spreadsheets", async () => {
    const { code } = JSON.parse(fs.readFileSync(path.join(out, "state.json"), "utf8"));
    await run("cleanup");
    const r = await app.api(`/api/tests/${code}/results`, { as: app.teacher });
    assert.equal(r.status, 404);
    assert.ok(fs.existsSync(path.join(out, "before.csv")));
});
