import mysql from "mysql2/promise";
import dotenv from "dotenv";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

// This file lives in scripts/; the project root is one folder up.
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

dotenv.config({ path: path.join(ROOT, ".env") });

const CHARSET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CONFIG_PATH = path.join(ROOT, "school-config.json");

function decryptSchoolConfig(encryptedValue) {
    const key = process.env.AI_SETTINGS_ENCRYPTION_KEY;

    if (!key || !/^[0-9a-fA-F]{64}$/.test(key)) {
        throw new Error("AI_SETTINGS_ENCRYPTION_KEY is missing or invalid.");
    }

    const [ivHex, authTagHex, encrypted] = encryptedValue.split(":");

    if (!ivHex || !authTagHex || !encrypted) {
        throw new Error("Invalid encrypted school configuration.");
    }

    const decipher = crypto.createDecipheriv(
        "aes-256-gcm",
        Buffer.from(key, "hex"),
        Buffer.from(ivHex, "hex")
    );

    decipher.setAuthTag(Buffer.from(authTagHex, "hex"));

    let decrypted = decipher.update(encrypted, "hex", "utf8");
    decrypted += decipher.final("utf8");

    return JSON.parse(decrypted);
}

function getDatabaseSettings() {
    if (fs.existsSync(CONFIG_PATH)) {
        let config;

        try {
            const encrypted = fs.readFileSync(CONFIG_PATH, "utf8").trim();
            config = decryptSchoolConfig(encrypted);
        } catch (error) {
            throw new Error(
                `Could not decrypt school-config.json: ${error.message}`
            );
        }

        if (config.database) {
            return {
                ...config.database,
                source: "school-config.json"
            };
        }
    }

    return {
        host: process.env.DB_HOST,
        port: Number(process.env.DB_PORT) || 3306,
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        database: process.env.DB_NAME,
        socketPath: process.env.DB_HOST
            ? undefined
            : process.env.DB_SOCKET || undefined,
        ssl: false,
        source: ".env"
    };
}

function generateCode() {
    let code = "";

    for (let i = 0; i < 8; i++) {
        code += CHARSET[crypto.randomInt(0, CHARSET.length)];
    }

    return code;
}

function hashCode(code, salt) {
    return crypto.scryptSync(code, salt, 32).toString("hex");
}

async function main() {
    const args = process.argv.slice(2);
    const reset = args.includes("--reset");
    const emailArgs = args.filter(arg => !arg.startsWith("--"));

    if (args.some(arg => arg.startsWith("--") && arg !== "--reset")) {
        throw new Error("Unknown option. The only supported option is --reset.");
    }

    if (emailArgs.length !== 1) {
        throw new Error(
            "Usage: npm run create-admin -- you@school.edu [--reset]"
        );
    }

    const email = emailArgs[0].trim().toLowerCase();

    if (
        email.length > 255 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
        throw new Error("Please provide a valid email address.");
    }

    const settings = getDatabaseSettings();

    if (
        !settings.database ||
        !settings.user ||
        (!settings.host && !settings.socketPath)
    ) {
        throw new Error("Database settings are incomplete.");
    }

    const connection = await mysql.createConnection({
        host: settings.host,
        port: Number(settings.port) || 3306,
        user: settings.user,
        password: settings.password,
        database: settings.database,
        socketPath: settings.socketPath,
        ssl: settings.ssl ? {} : undefined
    });

    try {
        console.log(`Database: ${settings.database} (settings from ${settings.source})`);

        const [rows] = await connection.execute(
            "SELECT Admin_id FROM Admin WHERE admin_email = ?",
            [email]
        );

        const existingAdmin = rows[0];

        if (existingAdmin && !reset) {
            throw new Error(
                "This email is already an administrator. Use --reset to issue a new code."
            );
        }

        if (!existingAdmin && reset) {
            throw new Error(
                "This administrator does not exist. Run the command without --reset to create one."
            );
        }

        const code = generateCode();
        const salt = crypto.randomBytes(16).toString("hex");
        const codeHash = hashCode(code, salt);

        if (existingAdmin) {
            await connection.execute(
                `UPDATE Admin
                    SET code_hash = ?,
                        code_salt = ?,
                        password_set = 0,
                        failed_attempts = 0,
                        locked_until = 0,
                        email_code_hash = NULL,
                        email_code_expires_at = 0
                  WHERE Admin_id = ?`,
                [codeHash, salt, existingAdmin.Admin_id]
            );
        } else {
            await connection.execute(
                `INSERT INTO Admin
                    (admin_email, code_hash, code_salt)
                 VALUES (?, ?, ?)`,
                [email, codeHash, salt]
            );
        }

        console.log("");
        console.log(`Administrator: ${email}`);
        console.log(`Temporary login code: ${code}`);
        console.log("");
        console.log("Give this code to the administrator privately. It is shown only once.");
        console.log("They log in with it as their password, and are then asked to");
        console.log("choose their own password. Their tests are not affected.");
    } finally {
        await connection.end();
    }
}

main().catch(error => {
    if (error.code === "ER_BAD_FIELD_ERROR") {
        console.error("Could not create administrator: the database needs updating first. Run: npm run migrate");
        process.exitCode = 1;
        return;
    }
    console.error("Could not create administrator:", error.message);
    process.exitCode = 1;
});
