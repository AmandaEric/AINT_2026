// ----------------------------------------------------------
// scripts/migrate.js        (run with: npm run migrate)
//
// - Empty database  -> runs db/schema.sql, then marks every file in
//                      db/migrations/ as applied (schema.sql already includes them).
// - Existing database -> runs only the db/migrations/*.sql files not yet
//                      recorded in the schema_migrations table, in order.
//
// The database itself must already exist, and the DB_* variables in .env
// (the same ones server.js uses) must point at it.
// ----------------------------------------------------------

import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mysql from "mysql2/promise";

// This file lives in scripts/; the project root is one folder up.
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(root, ".env") });
const dbDir = path.join(root, "db");
const env = (name) => (process.env[name] || "").trim();

const conn = await mysql.createConnection({
    host: env("DB_HOST") || undefined,
    socketPath: env("DB_HOST") ? undefined : env("DB_SOCKET") || undefined,
    port: Number(env("DB_PORT")) || 3306,
    user: env("DB_USER"),
    password: process.env.DB_PASSWORD,
    database: env("DB_NAME"),
    ssl: env("DB_SSL") === "true" ? {} : undefined,
    multipleStatements: true,
});

try {


    const migrationsDir = path.join(dbDir, "migrations");
    const files = fs.existsSync(migrationsDir)
        ? fs.readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort()
        : [];

    const record = (name) =>
        conn.query("INSERT IGNORE INTO schema_migrations (name) VALUES (?)", [name]);

    const [[{ n }]] = await conn.query(
        `SELECT COUNT(*) AS n FROM information_schema.tables
          WHERE table_schema = DATABASE() AND LOWER(table_name) = 'admin'`
    );

    if (Number(n) === 0) {
        console.log("Empty database: creating tables from schema.sql");
        const schemaSql = fs.readFileSync(path.join(dbDir, "schema.sql"), "utf8")
            .split(/\r?\n/)
            .filter((line) => !/^\s*SET\s+@@(GLOBAL|SESSION)\./i.test(line) && !/^\s*SET\s+@MYSQLDUMP/i.test(line))
            .join("\n");
        await conn.query(schemaSql);
        for (const file of files) await record(file);
        console.log(`Done. ${files.length} migration(s) marked as already applied.`);
    } else {
        // Existing database: make sure migration tracking exists.
        await conn.query(
            `CREATE TABLE IF NOT EXISTS schema_migrations (
                name VARCHAR(255) NOT NULL PRIMARY KEY,
                applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
            )`
        );

        const [rows] = await conn.query("SELECT name FROM schema_migrations");
        const applied = new Set(rows.map((r) => r.name));
        const pending = files.filter((f) => !applied.has(f));

        if (pending.length === 0) {
            console.log("Database is up to date.");
        }

        for (const file of pending) {
            console.log(`Applying ${file} ...`);
            try {
                await conn.query(fs.readFileSync(path.join(migrationsDir, file), "utf8"));
            } catch (err) {
                // MySQL commits DDL statements immediately, so a failure here can
                // leave this one file partly applied. Fix it by hand, then re-run.
                console.error(`FAILED in ${file}: ${err.message}`);
                process.exitCode = 1;
                break;
            }
            await record(file);
        }

        if (!process.exitCode && pending.length) console.log("All migrations applied.");
    }

    if (!process.exitCode) {
        await conn.query("INSERT IGNORE INTO School_Settings (id) VALUES (1)");
    }
} finally {
    await conn.end();
}
