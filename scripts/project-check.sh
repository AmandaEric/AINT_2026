#!/usr/bin/env bash
# project-check.sh  (run from your AINT folder:  bash scripts/project-check.sh)
#
# Prints a report you can paste to Claude. It NEVER prints values from .env.
# It only prints variable names, lengths, file names and line numbers.

cd "$(dirname "$0")/.." || exit 1   # project root (this file lives in scripts/)

section() { printf "\n===== %s =====\n" "$1"; }

section "Versions"
node -v 2>&1
npm -v 2>&1

section ".env variable NAMES (values hidden)"
if [ -f .env ]; then
  awk -F= '/^[A-Za-z_][A-Za-z0-9_]*=/{print $1"=<hidden>"}' .env
  echo "--- lengths (should be: AI_SETTINGS_ENCRYPTION_KEY=64, SETUP_CODE_HASH=97)"
  for name in AI_SETTINGS_ENCRYPTION_KEY SETUP_CODE_HASH; do
    awk -v n="$name" 'index($0, n"=")==1 { print n " length: " length(substr($0, index($0,"=")+1)) }' .env
  done
  echo "--- duplicate names:"
  awk -F= '/^[A-Za-z_][A-Za-z0-9_]*=/{print $1}' .env | sort | uniq -d
else
  echo ".env is missing"
fi

section "Files that should exist"
for f in server.js aiProviders.js package.json .gitignore README.md \
         db/schema.sql scripts/migrate.js scripts/create-admin.js scripts/generate-setup-code.js \
         public/main.html public/admin.html public/setup.html public/ai-settings.html public/ai-settings.js; do
  if [ -e "$f" ]; then echo "ok       $f"; else echo "MISSING  $f"; fi
done

section "Root folder"
ls -1

section "db/migrations/"
ls -1 db/migrations 2>&1

section "db/schema.sql checks"
if [ -f db/schema.sql ]; then
  echo "CREATE TABLE count (expect 16 or 17): $(grep -c 'CREATE TABLE' db/schema.sql)"
  echo "DROP / USE / CREATE DATABASE lines (expect 0): $(grep -ci -E '^(DROP |USE |CREATE DATABASE)' db/schema.sql)"
  echo "GTID lines (expect 0): $(grep -ci gtid db/schema.sql)"
  echo "AUTO_INCREMENT= counters (expect 0): $(grep -c 'AUTO_INCREMENT=' db/schema.sql)"
  echo "allowed_admin_domains column present (expect 1): $(grep -c 'allowed_admin_domains' db/schema.sql)"
fi

section "JavaScript syntax"
for f in server.js aiProviders.js scripts/*.js public/*.js public/js/*.js; do
  [ -f "$f" ] || continue
  if node --check "$f" 2>/dev/null; then echo "ok       $f"; else echo "ERROR    $f"; fi
done

section "server.js route protection (which guards each API route has)"
if [ -f server.js ]; then
node --input-type=module - <<'NODE'
import fs from "fs";
const src = fs.readFileSync("server.js", "utf8");
const re = /app\.(get|post|put|patch|delete)\(\s*("[^"]+"|`[^`]+`)\s*,([\s\S]*?)(?:async\s*)?\(\s*(?:req|_)\b/g;
const rows = [];
let m;
while ((m = re.exec(src))) {
  const guards = m[3];
  rows.push({
    method: m[1].toUpperCase(),
    path: m[2].slice(1, -1),
    admin: /requireAdmin/.test(guards),
    setup: /requireSetup/.test(guards),
    rate: /rateLimit/.test(guards),
  });
}
const pad = (s, n) => String(s).padEnd(n);
console.log(pad("METHOD", 7), pad("PATH", 52), "admin setup rate");
for (const r of rows) {
  console.log(pad(r.method, 7), pad(r.path, 52),
    r.admin ? "yes  " : "-    ", r.setup ? "yes  " : "-    ", r.rate ? "yes" : "-");
}
console.log("\nRoutes with NO admin and NO setup guard (public):");
for (const r of rows.filter((r) => r.path.startsWith("/api") && !r.admin && !r.setup)) {
  console.log("  " + r.method + " " + r.path + (r.rate ? "   (rate limited)" : "   (NOT rate limited)"));
}
NODE
fi

section "Places that build HTML from data (XSS review points)"
grep -n -E "innerHTML|insertAdjacentHTML|document\.write" public/js/*.js public/*.js public/*.html 2>/dev/null | cut -d: -f1,2 | head -60

section "Git: protection of sensitive files"
if [ -d .git ]; then
  echo "--- ignore rules for sensitive paths:"
  git check-ignore -v .env school-config.json node_modules 2>&1
  echo "--- sensitive-looking files currently TRACKED by git (db/schema.sql and migrations are fine):"
  git ls-files | grep -i -E '(^|/)\.env$|school-config|backup|output\.txt|\.zip$|\.pem$|\.key$|\.sql$' || echo "none"
  echo "--- sensitive files EVER committed in history:"
  git log --all --oneline -- .env school-config.json '*backup*' output.txt 2>/dev/null | head -10
  echo "(blank above = never committed)"
  echo "--- possible hard-coded secrets (file:line only):"
  git grep -n -I -i -E "(api[_-]?key|secret|password|token)[\"']?[[:space:]]*[:=][[:space:]]*[\"'][A-Za-z0-9_./+-]{12,}[\"']" -- . ':!package-lock.json' 2>/dev/null | cut -d: -f1,2 | head -20
  echo "(blank above = none found)"
else
  echo "Not a git repository."
fi

section "npm audit (production dependencies)"
npm audit --omit=dev 2>&1 | tail -25

printf "\n===== End of report =====\n"