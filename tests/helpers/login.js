// Small helpers for the teacher login tests.
export function loginHelpers(app) {
    const post = (p, body) => app.api(p, { method: "POST", body });
    const mailsTo = (email) => app.emails().filter((m) => m.to === email);
    const lastCodeFor = (email) => mailsTo(email).at(-1).text.match(/Your code is: ([A-Z0-9]{8})/)[1];
    async function signUp(email, password) {
        await post("/api/admin/request-code", { email });
        return post("/api/admin/set-password", { email, code: lastCodeFor(email), password });
    }
    return { post, mailsTo, lastCodeFor, signUp };
}
