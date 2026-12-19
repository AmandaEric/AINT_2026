// Loaded with "node --import" when the tests start the server.
// It makes server.js load the fake AI (fake-ai.js) and the fake email
// sender (fake-nodemailer.js) instead of the real ones.
import { register } from "node:module";
register("./fake-ai-hooks.js", import.meta.url);
