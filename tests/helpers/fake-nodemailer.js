// A stand-in for nodemailer, used only by the automated tests. Instead of
// sending email, it appends each message to the file named in FAKE_MAIL_LOG
// (one JSON object per line), so tests can read codes "from the inbox".
import fs from "node:fs";

function createTransport() {
    return {
        async sendMail(message) {
            if (process.env.FAKE_MAIL_LOG) {
                const { to, subject, text } = message;
                fs.appendFileSync(process.env.FAKE_MAIL_LOG, JSON.stringify({ to, subject, text }) + "\n");
            }
            return { messageId: "fake" };
        },
    };
}

export default { createTransport };
export { createTransport };
