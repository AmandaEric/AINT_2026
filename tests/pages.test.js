// Every page loads, has the same header tabs, and links only to files that exist.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startApp } from "./helpers/app.js";

const PUBLIC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public");
const pages = fs.readdirSync(PUBLIC).filter((f) => f.endsWith(".html"));
let app;

before(async () => { app = await startApp(); });
after(async () => { await app?.stop(); });

test("the server answers /health", async () => {
    const r = await app.api("/health");
    assert.equal(r.status, 200);
    assert.equal(r.data.success, true);
});

test("the home address shows the testing page", async () => {
    const r = await app.api("/");
    assert.equal(r.status, 200);
    assert.match(r.data, /Artificial Intelligence Testing Center/);
});

for (const page of pages) {
    test(`${page} loads`, async () => {
        const r = await app.api("/" + page);
        assert.equal(r.status, 200);
        assert.match(r.headers.get("content-type"), /text\/html/);
    });
}

test("every page with header tabs has the Testing, Assessments, About and Admin tabs", () => {
    for (const page of pages) {
        const html = fs.readFileSync(path.join(PUBLIC, page), "utf8");
        const header = html.match(/<header[\s\S]*?<\/header>/)?.[0];
        if (!header || !header.includes("page-button")) continue; // e.g. the extension install page
        for (const target of ["main.html", "assessments.html", "about.html", "admin.html"]) {
            assert.ok(header.includes(`href="${target}"`), `${page} header is missing a link to ${target}`);
        }
    }
});

test("links, scripts, styles and pictures in every page point to files that exist", () => {
    const missing = [];
    for (const page of pages) {
        const html = fs.readFileSync(path.join(PUBLIC, page), "utf8");
        for (const [, ref] of html.matchAll(/(?:href|src)="([^"#?]+)[^"]*"/g)) {
            if (/^(https?:|mailto:|data:|\/\/|\/api\/)/.test(ref)) continue;
            const file = path.join(PUBLIC, ref.replace(/^\//, ""));
            if (!fs.existsSync(file)) missing.push(`${page} -> ${ref}`);
        }
    }
    assert.deepEqual(missing, []);
});

test("the About page credits both creators", () => {
    const html = fs.readFileSync(path.join(PUBLIC, "about.html"), "utf8");
    assert.match(html, /Amanda Ericson/);
    assert.match(html, /Michael Schill/);
});
