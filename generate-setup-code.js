// ----------------------------------------------------------
// generate-setup-code.js      (run with: npm run generate-setup-code -- "School Name")
//
// For the AINT OWNER only. Do not ship this file to schools.
//
// Prints:
//   1. A setup code to give to the school (shown once, never stored by AINT)
//   2. A SETUP_CODE_HASH line for the school to paste into its .env
//
// Only the hash goes in .env. The server compares what the school types
// against the hash, so the code itself is never saved anywhere.
// ----------------------------------------------------------

import crypto from "crypto";

// Same alphabet as the admin login codes: no 0/O or 1/I to mix up.
const CHARSET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const GROUPS = 3;
const GROUP_LENGTH = 4;

const school = process.argv.slice(2).join(" ").trim();

if (!school) {
    console.error('Usage: npm run generate-setup-code -- "School Name"');
    process.exit(1);
}

function makeCode() {
    const groups = [];
    for (let g = 0; g < GROUPS; g++) {
        let part = "";
        for (let i = 0; i < GROUP_LENGTH; i++) {
            part += CHARSET[crypto.randomInt(0, CHARSET.length)];
        }
        groups.push(part);
    }
    return groups.join("-");
}

// The server must normalize typed codes the same way:
// uppercase, with dashes and spaces removed.
function normalize(code) {
    return String(code).toUpperCase().replace(/[^A-Z0-9]/g, "");
}

const code = makeCode();
const salt = crypto.randomBytes(16).toString("hex");
const hash = crypto.scryptSync(normalize(code), salt, 32).toString("hex");

console.log("");
console.log(`School:      ${school}`);
console.log(`Setup code:  ${code}`);
console.log("");
console.log("Give the school the setup code above. It is shown only once.");
console.log("");
console.log("Add this line to the school's .env file:");
console.log("");
console.log(`SETUP_CODE_HASH=${salt}:${hash}`);
console.log("");
console.log("Keep a private record of which school received which code.");
console.log("");