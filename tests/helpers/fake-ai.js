// A stand-in for aiProviders.js, used only by the automated tests.
// It never calls a real AI service, so tests are free, fast and give the
// same answers every time. Every prompt the server sends is appended to
// the file named in FAKE_AI_LOG, so tests can check what the AI was shown.
import fs from "fs";
export { AI_PROVIDER_IDS } from "../../aiProviders.js";

function logPrompt(prompt) {
    if (process.env.FAKE_AI_LOG) {
        fs.appendFileSync(process.env.FAKE_AI_LOG, "=====PROMPT=====\n" + prompt + "\n");
    }
}

function reply(prompt) {
    // Follow-up check: ask "Can you give an example?" unless the student's
    // latest answer already contains the word "example".
    if (/needsFollowUp/.test(prompt)) {
        const latest = prompt.slice(prompt.lastIndexOf("<student_answer>"));
        const ask = !/example/i.test(latest);
        return { needsFollowUp: ask, followUpQuestion: ask ? "Can you give an example?" : "" };
    }
    // Feedback on one question (practice assessments).
    if (/"wentWell": "what was good about the answer"/.test(prompt)) {
        return { wentWell: "You named the main idea.", strengthen: "Add an example." };
    }
    // Class overview for the teacher.
    if (/"gaps"/.test(prompt)) {
        return { strengths: ["Most defined the term"], gaps: ["Few gave an example"] };
    }
    // Grading or whole-assessment feedback: every question gets 7 points.
    const match = prompt.match(/exactly (\d+) items/);
    const count = match ? Number(match[1]) : 1;
    return {
        questions: Array.from({ length: count }, (_, i) => ({
            score: 7,
            feedback: `Lost points: fake feedback ${i + 1}`,
            wentWell: "Clear start.",
            strengthen: "Add an example.",
        })),
        summary: "Fake summary.",
        strengths: ["Clear start."],
        workOn: ["Add an example."],
        nextStep: "Practise with one more example.",
    };
}

export async function generateWithFailover(prompt) {
    logPrompt(prompt);
    return { text: JSON.stringify(reply(prompt)), provider: "fake" };
}

export async function generateWithProvider(_settings, prompt) {
    logPrompt(prompt);
    return JSON.stringify(reply(prompt));
}
