// Used by use-fake-ai.js: when server.js loads the AI providers or the
// email library, give it the test stand-ins instead.
const FAKES = {
    "./aiProviders.js": new URL("./fake-ai.js", import.meta.url).href,
    nodemailer: new URL("./fake-nodemailer.js", import.meta.url).href,
};

export async function resolve(specifier, context, nextResolve) {
    if (FAKES[specifier] && context.parentURL?.endsWith("/server.js")) {
        return { url: FAKES[specifier], shortCircuit: true };
    }
    return nextResolve(specifier, context);
}
