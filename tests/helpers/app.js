// Starts a real AINT server for one test file, on its own empty database,
// with the fake AI from fake-ai.js. Nothing here touches your real database:
// every database it makes is named aint_test_..., and it is deleted at the end.
//
// Database login: TEST_DB_HOST, TEST_DB_PORT, TEST_DB_USER, TEST_DB_PASSWORD,
// TEST_DB_SOCKET if they are set, otherwise the DB_* values in your .env.
// That MySQL user must be allowed to create and drop databases.
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const fromDotEnv = fs.existsSync(path.join(ROOT, ".env"))
    ? dotenv.parse(fs.readFileSync(path.join(ROOT, ".env")))
    : {};
const setting = (name) => process.env[`TEST_${name}`] ?? process.env[name] ?? fromDotEnv[name] ?? "";

const DB = {
    host: setting("DB_HOST") || undefined,
    socketPath: setting("DB_HOST") ? undefined : setting("DB_SOCKET") || undefined,
    port: Number(setting("DB_PORT")) || 3306,
    user: setting("DB_USER"),
    password: setting("DB_PASSWORD"),
};

// Only used inside the throwaway test database.
const ENCRYPTION_KEY = crypto.randomBytes(32).toString("hex");

export const sha256 = (text) => crypto.createHash("sha256").update(text).digest("hex");

function encryptAIKey(apiKey) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", Buffer.from(ENCRYPTION_KEY, "hex"), iv);
    const encrypted = cipher.update(apiKey, "utf8", "hex") + cipher.final("hex");
    return [iv.toString("hex"), cipher.getAuthTag().toString("hex"), encrypted].join(":");
}

function freePort() {
    return new Promise((resolve, reject) => {
        const srv = net.createServer();
        srv.listen(0, "127.0.0.1", () => {
            const { port } = srv.address();
            srv.close(() => resolve(port));
        });
        srv.on("error", reject);
    });
}

export async function startApp() {
    const dbName = `aint_test_${process.pid}_${crypto.randomBytes(3).toString("hex")}`;
    let admin;
    try {
        admin = await mysql.createConnection(DB);
        await admin.query(`CREATE DATABASE \`${dbName}\``);
    } catch (err) {
        await admin?.end().catch(() => {});
        throw new Error(
            `The tests could not make a test database (${err.code || err.message}).\n` +
            "Is MySQL running? Do the DB_* values in .env (or TEST_DB_*) belong to a MySQL user " +
            "that may create databases? See \"Automated tests\" in README.md."
        );
    }
    await admin.end();

    const env = {
        ...process.env,
        DB_HOST: DB.host || "",
        DB_SOCKET: DB.socketPath || "",
        DB_PORT: String(DB.port),
        DB_USER: DB.user,
        DB_PASSWORD: DB.password,
        DB_NAME: dbName,
        DB_SSL: setting("DB_SSL"),
        AI_SETTINGS_ENCRYPTION_KEY: ENCRYPTION_KEY,
        SETUP_CODE_HASH: "",
        APPS_SCRIPT_URL: "",
        FRONTEND_ORIGIN: "",
        NODE_ENV: "test",
    };

    // Build the tables exactly the way "npm run migrate" does.
    await promisify(execFile)(process.execPath, ["scripts/migrate.js"], { cwd: ROOT, env });

    const db = await mysql.createConnection({ ...DB, database: dbName });

    // Two teachers, each already logged in.
    const teachers = [];
    for (const [email, token] of [["teacher1@school.test", "a".repeat(64)], ["teacher2@school.test", "b".repeat(64)]]) {
        const [r] = await db.execute("INSERT INTO Admin (admin_email) VALUES (?)", [email]);
        await db.execute("INSERT INTO Sessions (token_hash, Admin_id, expires_at) VALUES (?, ?, ?)",
            [sha256(token), r.insertId, Date.now() + 3600_000]);
        teachers.push(token);
    }
    // School settings: AI (the fake AI answers), email (the fake mail
    // sender writes to a file), and which email domains may sign up.
    await db.execute(
        `INSERT INTO School_Settings (id, school_name, ai_provider, ai_model, ai_api_key_encrypted,
                                      allowed_admin_domains, email_from_name, email_from_address,
                                      smtp_host, smtp_port, smtp_username, smtp_password_encrypted)
         VALUES (1, 'Test School', 'gemini', 'fake-model', ?, 'school.test', 'AINT', 'aint@school.test',
                 'smtp.school.test', 587, 'aint', ?)
         ON DUPLICATE KEY UPDATE ai_provider = VALUES(ai_provider), ai_model = VALUES(ai_model),
                                 ai_api_key_encrypted = VALUES(ai_api_key_encrypted),
                                 allowed_admin_domains = VALUES(allowed_admin_domains),
                                 email_from_name = VALUES(email_from_name), email_from_address = VALUES(email_from_address),
                                 smtp_host = VALUES(smtp_host), smtp_port = VALUES(smtp_port),
                                 smtp_username = VALUES(smtp_username),
                                 smtp_password_encrypted = VALUES(smtp_password_encrypted)`,
        [encryptAIKey("fake-key"), encryptAIKey("fake-smtp-password")]
    );

    const port = await freePort();
    const aiLog = path.join(os.tmpdir(), `${dbName}-ai.log`);
    fs.writeFileSync(aiLog, "");
    const mailLog = path.join(os.tmpdir(), `${dbName}-mail.log`);
    fs.writeFileSync(mailLog, "");
    const output = [];
    const server = spawn(
        process.execPath,
        ["--import", "./tests/helpers/use-fake-ai.js", "server.js"],
        { cwd: ROOT, env: { ...env, PORT: String(port), FAKE_AI_LOG: aiLog, FAKE_MAIL_LOG: mailLog }, stdio: ["ignore", "pipe", "pipe"] }
    );
    server.stdout.on("data", (d) => output.push(String(d)));
    server.stderr.on("data", (d) => output.push(String(d)));

    const base = `http://127.0.0.1:${port}`;
    for (let i = 0; ; i++) {
        try {
            if ((await fetch(base + "/health")).ok) break;
        } catch { /* not up yet */ }
        if (server.exitCode !== null || i > 100) {
            throw new Error("The server did not start:\n" + output.join(""));
        }
        await new Promise((r) => setTimeout(r, 100));
    }

    // Calls the API. Pass { as: token } to call as a teacher.
    async function api(urlPath, { method = "GET", body, as } = {}) {
        const headers = {};
        if (body !== undefined) headers["Content-Type"] = "application/json";
        if (as) headers.Authorization = `Bearer ${as}`;
        const res = await fetch(base + urlPath, {
            method,
            headers,
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        const text = await res.text();
        let data;
        try { data = JSON.parse(text); } catch { data = text; }
        return { status: res.status, data, headers: res.headers };
    }

    return {
        base,
        api,
        db,
        teacher: teachers[0],
        otherTeacher: teachers[1],
        aiPrompts: () => fs.readFileSync(aiLog, "utf8"),
        // Every email the server "sent": [{ to, subject, text }, ...]
        emails: () => fs.readFileSync(mailLog, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line)),
        serverOutput: () => output.join(""),
        async stop() {
            server.kill();
            await new Promise((r) => (server.exitCode !== null ? r() : server.once("exit", r)));
            await db.end();
            const conn = await mysql.createConnection(DB);
            await conn.query(`DROP DATABASE IF EXISTS \`${dbName}\``);
            await conn.end();
            fs.rmSync(aiLog, { force: true });
            fs.rmSync(mailLog, { force: true });
        },
    };
}

// A small graded test with one question per kind. Returns its code.
export async function createGradedTest(app, extra = {}) {
    const r = await app.api("/api/tests", {
        method: "POST",
        as: app.teacher,
        body: {
            name: "Economics check",
            test_type: "GRADED",
            max_attempts: 2,
            grading_guidelines: "Full marks need a correct definition and one example.",
            questions: {
                objective: [{ text: "What is opportunity cost?", points: 10, exampleAnswer: "The value of the next best alternative given up." }],
                semi: [{ text: "Why do prices rise during a shortage?", points: 10 }],
                qualitative: [{ text: "Should cities cap rents?", points: 10 }],
            },
            ...extra,
        },
    });
    if (r.status !== 200 || !r.data.code) throw new Error("Could not create test: " + JSON.stringify(r.data));
    return r.data.code;
}

// Starts an attempt as a student. Returns the server's reply.
export async function startAttempt(app, code, studentName) {
    return app.api(`/api/tests/${code}/start`, { method: "POST", body: { studentName } });
}

// Answers every question the start reply listed.
export function answersFor(start, answer = "It is the next best thing you give up, for example a movie.") {
    const all = [...start.questions.objective, ...start.questions.semi, ...start.questions.qualitative];
    return all.map((q) => ({ id: q.id, exchanges: [{ question: q.text, answer }] }));
}

export async function submit(app, code, start, log = answersFor(start)) {
    return app.api(`/api/tests/${code}/submit`, {
        method: "POST",
        body: { attemptId: start.attemptId, attemptToken: start.attemptToken, log },
    });
}
