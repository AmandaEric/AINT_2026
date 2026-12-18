// Loaded with "node --import" when the tests start the server.
// It makes server.js load fake-ai.js instead of the real aiProviders.js.
import { register } from "node:module";
register("./fake-ai-hooks.js", import.meta.url);
