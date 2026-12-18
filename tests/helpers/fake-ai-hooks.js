const FAKE = new URL("./fake-ai.js", import.meta.url).href;

export async function resolve(specifier, context, nextResolve) {
    if (specifier === "./aiProviders.js" && context.parentURL?.endsWith("/server.js")) {
        return { url: FAKE, shortCircuit: true };
    }
    return nextResolve(specifier, context);
}
