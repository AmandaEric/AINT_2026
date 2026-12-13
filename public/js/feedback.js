/*
 * feedback.js - draws a student's feedback report for a feedback assessment.
 *
 * Used in two places:
 *  - feedback.html: reads the link's #fragment (test code, attempt and the
 *    attempt's secret token, so the token is never sent in a web address)
 *    and loads the report into #report.
 *  - assessments.html: student-exam.js calls window.AintReport to show the
 *    report right after the student finishes.
 */
(function () {
    const BACKEND_URL =
        location.hostname === "127.0.0.1" || location.hostname === "localhost"
            ? "http://localhost:3000"
            : "";

    let report = document.getElementById("report");

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function showStatus(title, message) {
        report.replaceChildren();
        const box = el("div", "report-status");
        if (title) box.appendChild(el("h2", "", title));
        box.appendChild(el("p", "", message));
        report.appendChild(box);
    }

    function list(items) {
        const ul = document.createElement("ul");
        items.forEach((item) => ul.appendChild(el("li", "", item)));
        return ul;
    }

    function render(data, options = {}) {
        report.replaceChildren();

        const firstName = String(data.studentName || "").split(" ")[0];
        const hero = el("div", "hero");
        hero.appendChild(el("h2", "", firstName ? `Nice work, ${firstName}!` : "Your feedback"));
        const intro = el("p");
        intro.append(
            "Here's your feedback" + (data.testName ? " for " : "."),
        );
        if (data.testName) {
            intro.append(el("strong", "", data.testName), ".");
        }
        intro.append(" There's no score: use this to see what you know and what to practice next.");
        hero.appendChild(intro);
        report.appendChild(hero);

        if (data.strengths.length || data.workOn.length) {
            const cols = el("div", "report-cols");
            const good = el("div", "report-box good");
            good.append(el("h3", "", "✓ What you did well"), list(data.strengths.length ? data.strengths : ["Keep going!"]));
            const grow = el("div", "report-box grow");
            grow.append(el("h3", "", "↗ Keep working on"), list(data.workOn.length ? data.workOn : ["Nothing major. Well done."]));
            cols.append(good, grow);
            report.appendChild(cols);
        }

        if (data.nextStep) {
            const next = el("div", "next-step");
            next.append(el("h3", "", "Your next step"), el("p", "", data.nextStep));
            report.appendChild(next);
        }

        data.questions.forEach((q, index) => {
            const card = el("section", "report-question");
            card.appendChild(el("h4", "", `${index + 1}. ${q.question || ""}`));

            if (!q.answers.length) {
                card.appendChild(el("p", "said", "You did not answer this question."));
            }

            q.answers.forEach((a) => {
                // A photo-only answer: the photo itself is shown below.
                if (q.photo && a.answer === "(I answered with a photo.)") return;
                const said = el("p", "said");
                if (a.question && a.question.trim() !== String(q.question || "").trim()) {
                    said.appendChild(el("span", "asked", `Follow-up: ${a.question}`));
                }
                said.append(`You said: “${a.answer}”`);
                card.appendChild(said);
            });
            if (q.photo) {
                const figure = el("figure", "report-photo");
                const img = el("img");
                img.src = q.photo;
                img.alt = "The photo you sent with this answer";
                figure.append(img, el("figcaption", "", "Your photo"));
                card.appendChild(figure);
            }

            if (q.wentWell || q.strengthen) {
                const pair = el("div", "pair");
                if (q.wentWell) {
                    const good = el("div", "went-well");
                    good.append(el("strong", "", "What went well"), q.wentWell);
                    pair.appendChild(good);
                }
                if (q.strengthen) {
                    const grow = el("div", "strengthen");
                    grow.append(el("strong", "", "To make it stronger"), q.strengthen);
                    pair.appendChild(grow);
                }
                card.appendChild(pair);
            }

            if (q.exampleAnswer) {
                const example = el("div", "example");
                example.append(el("strong", "", "Example of a strong answer: "), q.exampleAnswer);
                card.appendChild(example);
            }

            report.appendChild(card);
        });

        const actions = el("div", "report-actions");
        const print = el("button", "", "Print / Save as PDF");
        print.type = "button";
        print.addEventListener("click", () => window.print());
        const done = el("a", "", options.doneText || "Done");
        done.href = options.doneHref || "assessments.html";
        actions.append(print, done);
        report.appendChild(actions);
    }

    // Shown when the feedback isn't ready yet (the teacher reviews it first,
    // or the AI could not write it): the student still sees what they said.
    function renderAnswers(info, options = {}) {
        report.replaceChildren();

        const status = el("div", "report-status");
        status.appendChild(el("h2", "", info.title || "Answers sent"));
        status.appendChild(el("p", "", info.message || ""));
        if (info.link) {
            const a = el("a", "feedback-link", "My feedback page");
            a.href = info.link;
            status.appendChild(a);
        }
        report.appendChild(status);

        (info.questions || []).forEach((q, index) => {
            const card = el("section", "report-question");
            card.appendChild(el("h4", "", `${index + 1}. ${q.question || ""}`));
            if (!q.answers || !q.answers.length) {
                card.appendChild(el("p", "said", "You did not answer this question."));
            }
            (q.answers || []).forEach((a) => {
                const said = el("p", "said");
                if (a.question && a.question.trim() !== String(q.question || "").trim()) {
                    said.appendChild(el("span", "asked", `Follow-up: ${a.question}`));
                }
                said.append(`You said: “${a.answer}”`);
                card.appendChild(said);
            });
            if (q.hasPhoto) {
                card.appendChild(el("p", "said", "You also sent a photo with this answer."));
            }
            report.appendChild(card);
        });

        const actions = el("div", "report-actions");
        const done = el("a", "", options.doneText || "Done");
        done.href = options.doneHref || "assessments.html";
        actions.appendChild(done);
        report.appendChild(actions);
    }

    // Asks the server for a finished report. Returns the data, or null.
    async function fetchReport(code, attempt, token) {
        const response = await fetch(
            `${BACKEND_URL}/api/tests/${encodeURIComponent(code)}/attempts/${attempt}/report`,
            {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ attemptToken: token }),
            }
        );
        const data = await response.json().catch(() => ({}));
        return { ok: response.ok && data.success, data };
    }

    window.AintReport = {
        fetchReport,
        render(container, data, options) {
            report = container;
            render(data, options);
        },
        renderAnswers(container, info, options) {
            report = container;
            renderAnswers(info, options);
        },
    };

    async function load() {
        const params = new URLSearchParams(location.hash.slice(1));
        const code = (params.get("code") || "").toUpperCase();
        const attempt = params.get("attempt");
        const token = params.get("token");

        if (!/^[A-Z0-9]{4}$/.test(code) || !/^\d+$/.test(attempt || "") || !/^[a-f0-9]{64}$/i.test(token || "")) {
            showStatus("Link not valid", "This feedback link is incomplete. Open it again from the Assessments page, under \"Your feedback\".");
            return;
        }

        try {
            const { ok, data } = await fetchReport(code, attempt, token);

            if (!ok) {
                showStatus("Feedback not available", data.error || "This feedback could not be loaded.");
                return;
            }

            if (!data.ready) {
                showStatus("Not ready yet", data.message || "Your feedback is not ready yet. Check back later.");
                return;
            }

            render(data);
        } catch {
            showStatus("Connection problem", "Could not reach the server. Check your internet connection and refresh this page.");
        }
    }

    // Only feedback.html loads a report from its link.
    if (report) load();
})();
