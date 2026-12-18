// ----------------------------------------------------------
// scripts/grading-experiment.js
//
// How consistent is the AI grader? This grades the same practice answers
// several times with your school's real AI and saves the scores in
// spreadsheet files (CSV) you can open in Excel, Numbers or Google Sheets.
//
//   npm run grading-experiment -- before    make the test, grade each answer 3 times
//   npm run grading-experiment -- after     add the answer key and clearer
//                                           instructions, grade 3 more times
//   npm run grading-experiment -- cleanup   delete the experiment test
//
// The question, the answers and what "after" adds are in
// scripts/grading-experiment.json. Results go to the grading-experiment/
// folder. It needs two things, set before the command:
//
//   AINT_SITE    the site address, e.g. https://studentaintcenter.org
//                (or http://localhost:3000 when running AINT on your computer)
//   AINT_TOKEN   your teacher login token. Log in on the Admin page, open the
//                browser console and run: sessionStorage.getItem("adminToken")
//
// Every grading uses one AI request, so a full run (before + after) costs
// about 60 requests. The test is closed to students the whole time, and the
// AI never sees any names.
// ----------------------------------------------------------

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONFIG_FILE = process.env.EXPERIMENT_CONFIG || path.join(ROOT, "scripts", "grading-experiment.json");
const OUT_DIR = process.env.EXPERIMENT_OUT || path.join(ROOT, "grading-experiment");
const STATE_FILE = path.join(OUT_DIR, "state.json");
const RUNS = Number(process.env.EXPERIMENT_RUNS) || 3;
// The server allows 20 regrades a minute.
const REGRADE_GAP_MS = process.env.EXPERIMENT_FAST ? 0 : 3200;

const SITE = (process.env.AINT_SITE || "").replace(/\/+$/, "");
const TOKEN = (process.env.AINT_TOKEN || "").trim();
const round = process.argv[2];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function fail(message) {
    console.error("\n" + message + "\n");
    process.exit(1);
}

async function api(urlPath, { method = "GET", body, teacher = true } = {}) {
    const headers = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (teacher) headers.Authorization = `Bearer ${TOKEN}`;
    let res;
    try {
        res = await fetch(SITE + urlPath, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    } catch (err) {
        fail(`Could not reach ${SITE} (${err.cause?.code || err.message}). Check AINT_SITE.`);
    }
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch { data = { error: text.slice(0, 200) }; }
    if (res.status === 401) fail("The site did not accept AINT_TOKEN. Log in on the Admin page again and copy a fresh token.");
    return { status: res.status, data };
}

function loadState() {
    return fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) : null;
}

function saveState(state) {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
}

// The current score and feedback of every experiment answer.
async function readScores(state) {
    const r = await api(`/api/tests/${state.code}/results`);
    if (r.status !== 200) fail(`Could not read results: ${r.data.error || r.status}`);
    const byAttempt = new Map(r.data.submissions.map((s) => [s.attemptId, s]));
    return state.attempts.map((attemptId) => {
        const sub = byAttempt.get(attemptId);
        const q = sub?.questions?.[0];
        if (!sub || sub.gradingFailed || !q || typeof q.score !== "number") return { score: null, feedback: "grading failed" };
        return { score: q.score, feedback: q.feedback || "" };
    });
}

async function regradeAll(state, runNumber) {
    for (let i = 0; i < state.attempts.length; i++) {
        process.stdout.write(`\r  run ${runNumber} of ${RUNS}: grading answer ${i + 1} of ${state.attempts.length}   `);
        for (let tries = 0; tries < 3; tries++) {
            const r = await api(`/api/tests/${state.code}/attempts/${state.attempts[i]}/regrade`, { method: "POST", body: {} });
            await sleep(REGRADE_GAP_MS);
            if (r.status === 200) break;
            if (r.status === 429) await sleep(20000);
            else if (tries === 2) console.log(`\n  answer ${i + 1}: ${r.data.error || r.status} (left as it was)`);
        }
    }
    process.stdout.write("\n");
}

const csvCell = (v) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const writeCsv = (file, rows) => fs.writeFileSync(file, rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n");
const round1 = (n) => Math.round(n * 10) / 10;

function summarize(config, runs) {
    return config.answers.map((a, i) => {
        const scores = runs.map((run) => run[i].score).filter((s) => s !== null);
        const low = scores.length ? Math.min(...scores) : null;
        const high = scores.length ? Math.max(...scores) : null;
        return {
            number: i + 1,
            level: a.level,
            text: a.text,
            scores: runs.map((run) => run[i].score),
            feedback: runs.map((run) => run[i].feedback),
            low,
            high,
            spread: scores.length ? high - low : null,
            average: scores.length ? round1(scores.reduce((x, y) => x + y, 0) / scores.length) : null,
        };
    });
}

function saveRound(name, config, runs) {
    const rows = summarize(config, runs);
    const header = ["Answer", "Level", ...runs.map((_, i) => `Run ${i + 1}`), "Lowest", "Highest", "Spread",
        "Differs by more than 1 point?", "Average", "Answer text", ...runs.map((_, i) => `AI feedback, run ${i + 1}`)];
    writeCsv(path.join(OUT_DIR, `${name}.csv`), [
        header,
        ...rows.map((r) => [r.number, r.level, ...r.scores, r.low, r.high, r.spread,
            r.spread > 1 ? "YES" : "no", r.average, r.text, ...r.feedback]),
    ]);

    console.log(`\n  ${name.toUpperCase()}: scores out of ${config.points}`);
    console.log("  #   level    " + runs.map((_, i) => `run${i + 1}`.padStart(5)).join("") + "  spread");
    for (const r of rows) {
        console.log(`  ${String(r.number).padEnd(3)} ${r.level.padEnd(8)} ` +
            r.scores.map((s) => String(s ?? "-").padStart(5)).join("") +
            `  ${String(r.spread ?? "-").padStart(4)}${r.spread > 1 ? "  <- more than 1 point apart" : ""}`);
    }
    const flagged = rows.filter((r) => r.spread > 1).length;
    console.log(`\n  ${flagged} of ${rows.length} answers got scores more than 1 point apart.`);
    for (const level of ["strong", "medium", "weak"]) {
        const avgs = rows.filter((r) => r.level === level && r.average !== null).map((r) => r.average);
        if (avgs.length) console.log(`  Average for ${level} answers: ${round1(avgs.reduce((x, y) => x + y, 0) / avgs.length)}`);
    }
    console.log(`  Saved: ${path.join(OUT_DIR, name + ".csv")}`);
    return rows;
}

async function gradeRounds(state, config, name, firstRun) {
    const runs = [];
    if (firstRun) runs.push(firstRun);
    while (runs.length < RUNS) {
        await regradeAll(state, runs.length + 1);
        runs.push(await readScores(state));
    }
    state.rounds[name] = runs;
    saveState(state);
    return saveRound(name, config, runs);
}

function saveComparison(config, state) {
    const before = summarize(config, state.rounds.before);
    const after = summarize(config, state.rounds.after);
    writeCsv(path.join(OUT_DIR, "comparison.csv"), [
        ["Answer", "Level", "Average before", "Average after", "Spread before", "Spread after", "Answer text"],
        ...before.map((b, i) => [b.number, b.level, b.average, after[i].average, b.spread, after[i].spread, b.text]),
    ]);
    const flagged = (rows) => rows.filter((r) => r.spread > 1).length;
    const meanSpread = (rows) => round1(rows.reduce((x, r) => x + (r.spread ?? 0), 0) / rows.length);
    console.log("\n  BEFORE vs AFTER");
    console.log(`  Answers more than 1 point apart: ${flagged(before)} -> ${flagged(after)}`);
    console.log(`  Average spread:                  ${meanSpread(before)} -> ${meanSpread(after)}`);
    console.log(`  Saved: ${path.join(OUT_DIR, "comparison.csv")}`);
}

// ---------------- the three commands ----------------

if (!["before", "after", "cleanup"].includes(round)) {
    fail("Say which round to run: before, after or cleanup.\n  Example: npm run grading-experiment -- before");
}
if (!SITE) fail("Set AINT_SITE first, e.g.  export AINT_SITE=https://studentaintcenter.org");
if (!TOKEN) fail("Set AINT_TOKEN first. Log in on the Admin page, open the browser console and run:\n  sessionStorage.getItem(\"adminToken\")");

const config = JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"));
let state = loadState();

if (round === "before") {
    if (state) fail(`An experiment already exists (test ${state.code}). Run "after", or "cleanup" to start over.`);

    console.log(`Creating the experiment test on ${SITE} ...`);
    const created = await api("/api/tests", {
        method: "POST",
        body: {
            name: config.testName,
            test_type: "GRADED",
            max_attempts: 1,
            grading_guidelines: config.before.gradingGuidelines,
            questions: { objective: [{ text: config.question, points: config.points, exampleAnswer: config.before.answerKey }] },
        },
    });
    if (created.status !== 200) fail(`Could not create the test: ${created.data.error || created.status}`);
    state = { site: SITE, code: created.data.code, attempts: [], questionId: null, rounds: {} };
    saveState(state);

    for (let i = 0; i < config.answers.length; i++) {
        process.stdout.write(`\r  run 1 of ${RUNS}: submitting answer ${i + 1} of ${config.answers.length}   `);
        const name = `Experiment answer ${String(i + 1).padStart(2, "0")}`;
        const start = await api(`/api/tests/${state.code}/start`, { method: "POST", teacher: false, body: { studentName: name } });
        if (start.status !== 200) fail(`Could not start ${name}: ${start.data.error || start.status}`);
        const q = start.data.questions.objective[0];
        state.questionId = q.id;
        const sub = await api(`/api/tests/${state.code}/submit`, {
            method: "POST",
            teacher: false,
            body: {
                attemptId: start.data.attemptId,
                attemptToken: start.data.attemptToken,
                log: [{ id: q.id, exchanges: [{ question: q.text, answer: config.answers[i].text }] }],
            },
        });
        if (sub.status !== 200) fail(`Could not submit ${name}: ${sub.data.error || sub.status}`);
        state.attempts.push(start.data.attemptId);
        saveState(state);
    }
    process.stdout.write("\n");
    // No real student should start it.
    await api(`/api/tests/${state.code}`, { method: "PATCH", body: { closed: true } });

    await gradeRounds(state, config, "before", await readScores(state));
    console.log(`\nNext: look at before.csv, then run:  npm run grading-experiment -- after`);
}

if (round === "after") {
    if (!state?.rounds?.before) fail('Run "before" first.');
    console.log("Adding the answer key and clearer grading instructions ...");
    let r = await api(`/api/tests/${state.code}`, { method: "PATCH", body: { grading_guidelines: config.after.gradingGuidelines } });
    if (r.status !== 200) fail(`Could not update the instructions: ${r.data.error || r.status}`);
    r = await api(`/api/tests/${state.code}/questions/${state.questionId}`, {
        method: "PATCH",
        body: { text: config.question, points: config.points, exampleAnswer: config.after.answerKey },
    });
    if (r.status !== 200) fail(`Could not update the answer key: ${r.data.error || r.status}`);

    await gradeRounds(state, config, "after");
    saveComparison(config, state);
    console.log(`\nWhen you are done, run:  npm run grading-experiment -- cleanup`);
}

if (round === "cleanup") {
    if (!state) fail("There is no experiment to clean up.");
    const r = await api(`/api/tests/${state.code}`, { method: "DELETE" });
    if (r.status !== 200 && r.status !== 404) fail(`Could not delete test ${state.code}: ${r.data.error || r.status}`);
    fs.rmSync(STATE_FILE);
    console.log(`Deleted the experiment test ${state.code}. Your spreadsheets are still in ${OUT_DIR}.`);
}
