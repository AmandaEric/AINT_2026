/*
 * ============================================================
 * student-exam.js - THE STUDENT'S EXAM FLOW
 * Optional countdown timer, Start/Stop button, submitting the exam
 * for grading, picking and asking questions, and the Evaluate
 * button that gets AI follow-up questions.
 *
 * Requires avatar-speech.js to be loaded BEFORE this file
 * (provides speakAsAvatar and stopAvatarSpeech).
 * ============================================================
 */
// Resolves true (ready), false (not installed), "approval" (installed, and
// asking the student whether to trust this site) or "blocked" (the student
// said no to this site).
function checkAintExtension() {
    return new Promise((resolve) => {

        let finished = false;

        function finish(installed) {
            if (finished) return;

            finished = true;
            window.removeEventListener("message", handleMessage);
            clearTimeout(timeout);

            resolve(installed);
        }

        function handleMessage(event) {

            if (event.source !== window) return;
            if (event.origin !== window.location.origin) return;

            if (event.data?.source !== "AINT_EXTENSION") return;

            if (event.data.type === "AINT_EXTENSION_READY") finish(true);
            if (event.data.type === "AINT_EXTENSION_NEEDS_APPROVAL") finish("approval");
            if (event.data.type === "AINT_EXTENSION_BLOCKED") finish("blocked");
        }

        window.addEventListener("message", handleMessage);

        const timeout = setTimeout(() => {
            finish(false);
        }, 1500);

        window.postMessage(
            {
                source: "AINT_PAGE",
                type: "AINT_EXTENSION_CHECK"
            },
            window.location.origin
        );
    });
}


// ==========================================
// CHECK AINT EXTENSION WHEN PAGE LOADS
// ==========================================
async function updateExtensionStatus() {
    const extensionStatus = document.getElementById("extensionStatus");

    if (!extensionStatus) return;

    extensionStatus.textContent = "Checking for AINT Exam Monitor...";
    extensionStatus.style.color = "black";

    // Try detecting the extension up to 4 times.
    for (let attempt = 1; attempt <= 4; attempt++) {

        const extensionInstalled = await checkAintExtension();

        if (extensionInstalled === true) {
            extensionStatus.textContent = "AINT Exam Monitor detected.";
            extensionStatus.style.color = "green";
            return;
        }

        if (extensionInstalled === "approval") {
            extensionStatus.textContent =
                "AINT Exam Monitor needs your OK for this site. Click Allow in the pop-up window.";
            extensionStatus.style.color = "#9a4a35";
            waitForSiteApproval(extensionStatus);
            return;
        }

        if (extensionInstalled === "blocked") {
            extensionStatus.textContent =
                "AINT Exam Monitor isn't allowed on this site. Open the extension's options, " +
                "remove this site from \"Sites you said no to\", then reload this page.";
            extensionStatus.style.color = "red";
            return;
        }

        // Wait before trying again.
        if (attempt < 4) {
            await new Promise(resolve => setTimeout(resolve, 700));
        }
    }

    extensionStatus.textContent =
        "AINT Exam Monitor not detected. Please install it before starting.";

    extensionStatus.style.color = "red";
}

// Turn the status green once the student clicks Allow in the pop-up.
function waitForSiteApproval(extensionStatus) {
    function onMessage(event) {
        if (event.source !== window || event.origin !== window.location.origin) return;
        if (event.data?.source === "AINT_EXTENSION" && event.data?.type === "AINT_EXTENSION_READY") {
            window.removeEventListener("message", onMessage);
            extensionStatus.textContent = "AINT Exam Monitor detected.";
            extensionStatus.style.color = "green";
        }
    }
    window.addEventListener("message", onMessage);
}

// Wait until the page has completely loaded.
if (document.readyState === "complete") {
    setTimeout(updateExtensionStatus, 1000);
} else {
    window.addEventListener("load", () => {
        setTimeout(updateExtensionStatus, 1000);
    }, { once: true });
}


// ==========================================
// FEEDBACK ASSESSMENTS: no camera, extension or proctoring
// ==========================================

// The Testing page (main.html) runs graded tests; the Assessments page
// (assessments.html) runs feedback assessments and shows the report at the end.
const ON_ASSESSMENT_PAGE = document.body.dataset.page === "assessments";
const START_LABEL = ON_ASSESSMENT_PAGE ? "Start Assessment" : "Start Test";
const STOP_LABEL = ON_ASSESSMENT_PAGE ? "Finish Assessment" : "Stop Test";

const FEEDBACK_LINKS_KEY = "aintFeedbackLinks";
const FEEDBACK_LINK_DAYS = 30;
let checkedTestCode = "";

// "FEEDBACK", "GRADED", or null when the code is unknown or the
// server could not be reached.
async function fetchTestType(code) {
    try {
        const response = await fetch(`${BACKEND_URL}/api/tests/${encodeURIComponent(code)}/info`);
        if (!response.ok) return null;
        const data = await response.json();
        return data.testType === "FEEDBACK" ? "FEEDBACK" : "GRADED";
    } catch {
        return null;
    }
}

// True when the code belongs on the other page.
function isWrongPage(type) {
    return ON_ASSESSMENT_PAGE ? type === "GRADED" : type === "FEEDBACK";
}

// Link to the other page with the name and code filled in.
function otherPageLink() {
    const params = new URLSearchParams();
    const code = (el.testCodeInput?.value || "").trim().toUpperCase();
    const name = (el.studentName?.value || "").trim();
    if (code) params.set("code", code);
    if (name) params.set("name", name);
    const page = ON_ASSESSMENT_PAGE ? "main.html" : "assessments.html";
    const query = params.toString();
    return query ? `${page}#${query}` : page;
}

// Shows "That code is for a test/assessment" when it belongs on the other page.
function applyTestTypeToPage(type) {
    const wrongPage = isWrongPage(type);
    const note = document.getElementById("wrongPageNote");
    if (note) note.hidden = !wrongPage;
    const link = document.getElementById("wrongPageLink");
    if (link && wrongPage) link.href = otherPageLink();
}

// A link from the other page can carry the name and code (#code=ABCD&name=...).
function prefillFromLink() {
    const params = new URLSearchParams(location.hash.slice(1));
    const code = (params.get("code") || "").trim().toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(code)) return;

    if (el.testCodeInput) el.testCodeInput.value = code;
    if (el.studentName && params.get("name")) {
        el.studentName.value = params.get("name").slice(0, 100);
    }
    history.replaceState(null, "", location.pathname);
    el.testCodeInput?.dispatchEvent(new Event("input"));
}

function feedbackLink(code, attemptId, token) {
    const params = new URLSearchParams({ code, attempt: String(attemptId), token });
    // The token is in the #fragment, so it is never sent in a web request.
    return `feedback.html#${params.toString()}`;
}

function readFeedbackLinks() {
    try {
        const saved = JSON.parse(localStorage.getItem(FEEDBACK_LINKS_KEY));
        const cutoff = Date.now() - FEEDBACK_LINK_DAYS * 24 * 60 * 60 * 1000;
        return Array.isArray(saved) ? saved.filter((l) => l && l.savedAt > cutoff) : [];
    } catch {
        return [];
    }
}

function saveFeedbackLink(entry) {
    const links = readFeedbackLinks().filter((l) => l.attemptId !== entry.attemptId);
    links.unshift(entry);
    try {
        localStorage.setItem(FEEDBACK_LINKS_KEY, JSON.stringify(links.slice(0, 10)));
    } catch {
        // Storage may be full or turned off; the link is still shown on screen.
    }
}

function renderMyFeedbackLinks() {
    const box = document.getElementById("myFeedbackLinks");
    if (!box) return;

    const links = readFeedbackLinks();
    box.replaceChildren();
    box.hidden = links.length === 0;
    if (!links.length) return;

    const heading = document.createElement("h4");
    heading.textContent = "Your feedback";
    box.appendChild(heading);

    links.forEach((l) => {
        const a = document.createElement("a");
        a.href = feedbackLink(l.code, l.attemptId, l.token);
        a.textContent = `${l.name || "Feedback"} · test ${l.code} · ${new Date(l.savedAt).toLocaleDateString()}`;
        box.appendChild(a);
    });
}

on(el.testCodeInput, "input", async () => {
    const code = (el.testCodeInput.value || "").trim().toUpperCase();

    if (code.length !== 4) {
        checkedTestCode = "";
        applyTestTypeToPage(null);
        return;
    }

    if (code === checkedTestCode) return;
    checkedTestCode = code;

    const type = await fetchTestType(code);
    // Ignore the answer if the student typed a different code meanwhile.
    if ((el.testCodeInput.value || "").trim().toUpperCase() === code) {
        applyTestTypeToPage(type);
    }
});

renderMyFeedbackLinks();
prefillFromLink();

// ==========================================
// STUDENT: REPLAY QUESTION AUDIO
// ==========================================

const replayButton = document.getElementById("replayButton");

let lastSpokenText = "";
let followUpNeedsAnswer = false;
let awaitingNext = false;
const evaluateLabel = el.evaluateButton ? el.evaluateButton.textContent : "Evaluate";

function setEvaluateLabel() {
    if (el.evaluateButton) {
        el.evaluateButton.textContent = awaitingNext ? "Next Question" : evaluateLabel;
    }
}
// Send exam information to the AINT Chrome extension.
function notifyAintExtension(action) {
    const messageType = action === "START"
        ? "AINT_PROCTORING_START"
        : "AINT_PROCTORING_STOP";

    window.postMessage(
        {
            source: "AINT_PAGE",
            type: messageType,
            payload: {
                backendUrl: BACKEND_URL,
                testCode: exam.testCode || "",
                attemptId: exam.attemptId ?? null,
                attemptToken: exam.attemptToken || "",
                allowedTabs: exam.allowedTabs || []
            }
        },
        window.location.origin
    );
}
function leaveFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}
// ==========================================
// STUDENT: READING MATERIAL PDF
// ==========================================

let readingMaterialUrl = null;

async function loadReadingMaterial(testCode) {
    const container = document.getElementById("reading-material-container");
    const viewer = document.getElementById("reading-material-viewer");

    if (!container || !viewer) {
        console.warn("Reading material viewer elements were not found.");
        return;
    }

    // Hide the viewer while checking for a document.
    container.hidden = true;
    viewer.removeAttribute("src");

    // Clean up any previously loaded PDF.
    if (readingMaterialUrl) {
        URL.revokeObjectURL(readingMaterialUrl);
        readingMaterialUrl = null;
    }

    try {
        const response = await fetch(
            `${BACKEND_URL}/api/tests/${encodeURIComponent(testCode)}/reading-material/view?attemptId=${encodeURIComponent(exam.attemptId)}`,
            {
                headers: {
                    "X-AINT-Attempt-Token": exam.attemptToken || ""
                }
            }
        );

        // A 404 means this test does not have a PDF.
        if (response.status === 404) {
            console.log("This test does not have reading material.");
            return;
        }

        if (!response.ok) {
            throw new Error(`PDF request failed: ${response.status}`);
        }

        const pdfBlob = await response.blob();

        readingMaterialUrl = URL.createObjectURL(pdfBlob);

        viewer.src = readingMaterialUrl;
        container.hidden = false;

        console.log("Reading material loaded successfully.");

    } catch (error) {
        console.error("READING MATERIAL ERROR:", error);
        container.hidden = true;
    }
}

function setReplayEnabled(enabled) {
    if (replayButton) {
        replayButton.disabled = !enabled;
    }
}

function replayQuestion() {
    if (!lastSpokenText || !state.testRunning) {
        return;
    }

    if (typeof stopAvatarSpeech === "function") {
        stopAvatarSpeech();
    }

    setTimeout(function () {
        safeSpeak(lastSpokenText);
    }, 100);
}

setReplayEnabled(false);

// Helper event binding logic
const bindEvent = (element, event, handler) => {
    if (typeof on === "function") {
        on(element, event, handler);
    } else if (element) {
        element.addEventListener(event, handler);
    }
};

bindEvent(replayButton, "click", replayQuestion);

// Clears the response box and keeps the word count in step with it.
// (updateWordCount lives in student-voice.js, which loads after this file.)
function clearResponseBox() {
    if (!el.responseBox) return;

    el.responseBox.value = "";

    if (typeof updateWordCount === "function") {
        updateWordCount();
    }
}

// ==========================================
// STUDENT: TIMER
// ==========================================

function updateTimerDisplay() {
    if (!el.timer) return;

    if (!exam.timerEnabled) {
        el.timer.style.display = "none";
        return;
    }

    el.timer.style.display = "";

    const remaining = Math.max(0, exam.timeLimitSeconds - state.seconds);
    const minutes = Math.floor(remaining / 60);
    const seconds = remaining % 60;

    el.timer.textContent = `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function setQuestionButtonsEnabled() {
    // Next button was removed; the Evaluate button now handles advancing.
}

// Testing page: before the test, the Start Test button sits right under
// the name, code and consent box at the top, so nobody has to scroll down
// to find it. Once the test is running it moves back next to the timer,
// where it becomes Stop Test.
const startButtonHome = el.startButton
    ? { parent: el.startButton.parentNode, next: el.startButton.nextSibling }
    : null;

function placeStartButton(running) {
    if (ON_ASSESSMENT_PAGE || !el.startButton || !startButtonHome) return;

    const consent = document.querySelector("#examInfo .consent");

    if (!running && consent) {
        el.startButton.classList.add("start-at-top");
        consent.insertAdjacentElement("afterend", el.startButton);
    } else {
        el.startButton.classList.remove("start-at-top");
        startButtonHome.parent.insertBefore(el.startButton, startButtonHome.next);
    }
}

placeStartButton(false);

function startTimer() {
    state.testRunning = true;

    if (el.startButton) {
        el.startButton.textContent = STOP_LABEL;
    }
    placeStartButton(true);
    showFinishHint(true);

    setQuestionButtonsEnabled(true);

    if (el.responseBox) {
        el.responseBox.disabled = false;
    }

    if (el.listenButton) {
        el.listenButton.disabled = false;
    }

    state.timerInterval = setInterval(() => {
        state.seconds++;
        updateTimerDisplay();

        if (exam.timerEnabled && state.seconds >= exam.timeLimitSeconds) {
            finishExam(true);
        }
    }, 1000);
}

function stopTimer() {
    state.testRunning = false;

    if (el.startButton) {
        el.startButton.textContent = START_LABEL;
    }
    showFinishHint(false);
    placeStartButton(false);

    clearInterval(state.timerInterval);

    setQuestionButtonsEnabled(false);

    setReplayEnabled(false);
    lastSpokenText = "";

    showQuestionImage("");
    if (photoUi) resetPhotoAnswer(false);

    if (state.isListening && state.recognition) {
        state.recognition.stop();
    }

    if (el.listenButton) {
        el.listenButton.disabled = true;
    }

    if (el.evaluateButton) {
        el.evaluateButton.disabled = true;
    }
}

// ==========================================
// STUDENT: SAVING ANSWERS
// ==========================================

// Save the student's answer to the question itself (not a follow-up).
// It is saved once: if they change it and try again (for example after
// the AI couldn't respond), the saved answer is replaced, not repeated.
function saveOriginalAnswer(answer) {
    if (!exam.current || !answer) return;

    const saved = exam.current.exchanges.find(
        (exchange) => exchange.question === exam.current.question
    );

    if (saved) {
        saved.answer = answer;
    } else {
        recordAnswer(exam.current.question, answer);
    }
}

function saveUnsentAnswer() {
    if (!exam.current || !el.responseBox) {
        return;
    }

    // A follow-up answer must be saved by handleFollowUpAnswer().
    // Never save it as though it were the original question's answer.
    if (followUpNeedsAnswer) {
        return;
    }

    const answer = el.responseBox.value.trim();

    if (!answer || answer === exam.lastRecordedAnswer) {
        return;
    }

    // Always associate this answer with the original exam question.
    saveOriginalAnswer(answer);
    exam.lastRecordedAnswer = answer;
}

// ==========================================
// STUDENT: START / STOP / SUBMIT THE EXAM
// ==========================================
function startSessionSaver() {}
function clearExamSession() {}

async function finishExam(timeUp = false) {
    if (exam.submitted || exam.finishing) {
        return;
    }
    exam.finishing = true;

    // Finishing while a follow-up question is open: keep whatever the
    // student has typed for it. If they typed nothing, it stays unanswered.
    if (followUpNeedsAnswer && exam.current && exam.current.pendingFollowUp) {
        const followUpAnswer = el.responseBox ? el.responseBox.value.trim() : "";
        if (followUpAnswer) {
            recordAnswer(exam.current.pendingFollowUp, followUpAnswer);
        }
        exam.current.pendingFollowUp = null;
        followUpNeedsAnswer = false;
        // Empty the box, so the save below can't mistake this text for
        // the answer to the question itself.
        if (el.responseBox) el.responseBox.value = "";
    }

    saveUnsentAnswer();
    stopTimer();

    if (typeof stopAvatarSpeech === "function") {
        stopAvatarSpeech();
    }

    if (timeUp) {
        alert("Time is up! Your exam will now be submitted.");
    }

    try {
        // Stop recording and wait for all video uploads.
        if (typeof finishRecordings === "function") {
            await finishRecordings();
        }
    
        // Turn off the camera and microphone.
        if (typeof stopCamera === "function") {
            stopCamera();
        }
    
        await submitExam();
    
    } finally {
        exam.finishing = false;
    }

}

bindEvent(el.startButton, "click", async () => {
    if (!state.testRunning) {

        if (!el.studentName || !el.studentName.value.trim()) {
            alert("Please enter your name first.");
            return;
        }

        const code = (el.testCodeInput?.value || "").trim().toUpperCase();

        if (!code) {
            alert("Please enter your test code.");
            return;
        }
        // Feedback assessments need no consent, full-size window or extension.
        const testType = await fetchTestType(code);
        applyTestTypeToPage(testType);

        if (isWrongPage(testType)) {
            const question = ON_ASSESSMENT_PAGE
                ? "That code is for a graded test, not an assessment.\n\nOpen the Testing page to take it?"
                : "That code is for an assessment, not a graded test.\n\nOpen the Assessments page to take it?";
            if (confirm(question)) {
                location.href = otherPageLink();
            }
            return;
        }

        // On the Assessments page an unknown code skips the camera and
        // extension checks; the server then says the code was not found.
        exam.isFeedback = testType === "FEEDBACK" || (ON_ASSESSMENT_PAGE && testType === null);

        if (!exam.isFeedback) {
            const consent = document.getElementById("cameraConsent");

            if (consent && !consent.checked) {
                alert("Please tick the box to agree to being recorded before you start the test.");
                consent.focus();
                return;
            }

            if (!isWindowMaximized()) {
                alert("Please make your browser window full size, then click Start again.\n\nMac: double-click the top bar of the window. Windows: click the maximize button.");
                return;
            }
            const extensionInstalled = await checkAintExtension();

            const extensionStatus = document.getElementById("extensionStatus");

            if (extensionInstalled === "approval") {
                alert("AINT Exam Monitor needs your OK for this site first. Click Allow in its pop-up window, then click Start again.");
                return;
            }

            if (extensionInstalled === "blocked") {
                alert("AINT Exam Monitor isn't allowed on this site. Open the extension's options, remove this site from \"Sites you said no to\", reload this page and try again.");
                return;
            }

            if (extensionInstalled !== true) {
                if (extensionStatus) {
                    extensionStatus.textContent =
                        "AINT Exam Monitor is not detected. Please install it before starting.";
                }

                alert(
                    "The AINT Exam Monitor extension is required. " +
                    "Please install it and refresh this page."
                );

                return;
            }

            if (extensionStatus) {
                extensionStatus.textContent = "AINT extension detected.";
            }
        }

        el.startButton.disabled = true;

        // Clear any previous exam attempt before requesting a new one.
        exam.attemptId = null;
        exam.attemptToken = null;
        exam.attemptNumber = null;
        exam.maxAttempts = null;
        exam.testCode = null;
        exam.studentName = "";

        try {
            const studentName = el.studentName
                ? el.studentName.value.trim()
                : "";
            
            const response = await fetch(
                `${BACKEND_URL}/api/tests/${encodeURIComponent(code)}/start`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                        studentName
                    })
                }
            );

            if (response.status === 404) {
                alert(ON_ASSESSMENT_PAGE
                    ? "That assessment code was not found. Check it and try again."
                    : "That test code was not found. Check it and try again.");
                return;
            }
            
            const data = await response.json();
            
            if (response.status === 403) {
                alert(
                    data.error ||
                    data.message ||
                    "You have reached the maximum number of attempts for this test."
                );
                return;
            }
            
            if (!response.ok) {
                throw new Error(
                    data.error || data.message || `Server responded with ${response.status}`
                );
            }

            exam.testCode = code;
            exam.isFeedback = data.testType === "FEEDBACK";

            // Save the student and attempt information returned by the server.
            exam.studentName = studentName;
            exam.attemptId = Number(data.attemptId);
            exam.attemptToken = data.attemptToken;
            exam.attemptNumber = data.attemptNumber ?? null;
            exam.maxAttempts = data.maxAttempts ?? null;
            
            if (!Number.isInteger(exam.attemptId) || exam.attemptId <= 0) {
                throw new Error("The server did not create a valid exam attempt. Please try again.");
            }

            if (typeof exam.attemptToken !== "string" || !/^[a-f0-9]{64}$/i.test(exam.attemptToken)) {
                throw new Error("The server did not provide a valid exam security token. Please try again.");
            }

            // Save the approved websites returned by the backend.
            // Assessments can show a short note after each question.
            exam.feedbackPerQuestion = exam.isFeedback && Boolean(data.feedbackPerQuestion);

            exam.allowedTabs = Array.isArray(data.allowedTabs)
                ? data.allowedTabs
                : [];


            exam.testQuestions = data.questions;
            // Load the PDF associated with this test, if one exists.
            if (data.hasReadingMaterial !== false) await loadReadingMaterial(code);

            const limitSeconds = Number(data.timeLimitMinutes) * 60;
            exam.timerEnabled =
                Boolean(data.timerEnabled) &&
                Number.isFinite(limitSeconds) &&
                limitSeconds > 0;
            exam.timeLimitSeconds = exam.timerEnabled ? limitSeconds : 0;

            if (el.studentName) el.studentName.style.display = "none";
            if (el.testCodeInput) el.testCodeInput.style.display = "none";
            // Hide exam setup instructions after the exam starts
            const examSetupInstructions = document.getElementById("examSetupInstructions");

            if (examSetupInstructions) {
                examSetupInstructions.style.display = "none";
            }
            if (el.avatarContainer) el.avatarContainer.classList.add("avatar-container-large");

        } catch (error) {
            console.error("START ERROR:", error);
            alert(
                error instanceof TypeError || error instanceof SyntaxError
                    ? "Could not reach the exam server. Check your internet connection and try again."
                    : error.message
            );
            return;
        } finally {
            el.startButton.disabled = false;
        }

        exam.log = [];
        exam.current = null;
        exam.submitted = false;
        exam.finishing = false;
        exam.lastRecordedAnswer = null;
        followUpNeedsAnswer = false;
        awaitingNext = false;
        setEvaluateLabel();

        state.seconds = 0;
        state.selectedQuestions = [];
        updateTimerDisplay();
        startTimer();

        if (!exam.isFeedback) {
            startProctoring();
            // Start camera and microphone for answer recordings.
            if (typeof startCamera === "function") {
                pauseProctoring(10000);
                const cameraReady = await startCamera();

                if (!cameraReady) {
                    console.error("Camera or microphone could not start.");
                    alert("Camera and microphone access are required for this exam.");
                }
            }

            // Start website monitoring only after the exam has successfully started.
            notifyAintExtension("START");
        }
        document.body.classList.add("exam-active");
        // Hide the extension notice once the exam starts.
        const extensionNotice = document.getElementById("extensionNotice");

        if (extensionNotice) {
            extensionNotice.hidden = true;
        }
        startSessionSaver();
        addAllQuestions();
        askNextQuestion();

        return;
    }

    if (!confirm(finishConfirmText())) {
        return;
    }

    await finishExam();
});

// The question asked when a student clicks Finish / Stop. Says how many
// questions are answered and what happens to the rest.
function finishConfirmText() {
    const done = exam.isFeedback
        ? "Finish and send your answers for feedback?"
        : "Finish the exam and submit it for grading?";

    const total = (exam.log ? exam.log.length : 0) +
        (state.selectedQuestions ? state.selectedQuestions.length : 0);
    const typed = el.responseBox ? el.responseBox.value.trim() : "";
    const answered = (exam.log || []).filter((q) =>
        (q.exchanges && q.exchanges.length > 0) ||
        (q === exam.current && typed)
    ).length;

    const lines = [done];

    if (total && answered < total) {
        const left = total - answered;
        lines.push(
            `You have answered ${answered} of ${total} questions. ` +
            `The other ${left} ${left === 1 ? "question" : "questions"} will be marked as not answered` +
            (exam.isFeedback ? "." : " and score 0.")
        );
    }

    if (followUpNeedsAnswer) {
        lines.push(typed
            ? "Your answer to the follow-up question will be sent as it is."
            : "The follow-up question you're on will be left unanswered.");
    }

    lines.push("You can't change your answers after this.");
    return lines.join("\n\n");
}

// A short note under the Finish button while the test is running.
function showFinishHint(show) {
    if (!el.startButton) return;

    let hint = document.getElementById("finishHint");

    if (!show) {
        if (hint) hint.hidden = true;
        return;
    }

    if (!hint) {
        hint = document.createElement("p");
        hint.id = "finishHint";
        hint.className = "finish-hint";
        el.startButton.insertAdjacentElement("afterend", hint);
    }

    hint.textContent = `You can click ${STOP_LABEL} at any time to end ` +
        (exam.isFeedback ? "the assessment." : "the test.");
    hint.hidden = false;
}

async function submitExam() {
    if (exam.submitted) return;
    if (!Number.isInteger(exam.attemptId) || exam.attemptId <= 0 ||
        typeof exam.attemptToken !== "string" ||
        !/^[a-f0-9]{64}$/i.test(exam.attemptToken)) {
        alert("Your exam attempt could not be securely identified. Please contact your administrator.");
        return;
    }

    if (exam.log.length === 0) {
        if (el.evaluationBox) {
            el.evaluationBox.innerHTML = "<p>No questions were answered, so nothing was submitted.</p>";
        }
        stopProctoring();
        notifyAintExtension("STOP");
        clearExamSession();
        document.body.classList.remove("exam-active");
        return;
    }

    if (el.evaluationBox) {
        el.evaluationBox.innerHTML = exam.isFeedback
            ? "<p>Sending your answers. The AI is writing your feedback...</p>"
            : "<p>Submitting your exam for grading...</p>";
    }

    try {
        const response = await fetch(
            `${BACKEND_URL}/api/tests/${encodeURIComponent(exam.testCode)}/submit`,
            {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    studentName: exam.studentName,
                    attemptId: exam.attemptId,
                    attemptToken: exam.attemptToken,
                    durationSeconds: state.seconds,
                    log: exam.log
                })
            }
        );

        // 409 means the server already saved this attempt (for example the
        // first try succeeded but the reply was lost), so it counts as done.
        if (!response.ok && response.status !== 409) {
            throw new Error(`Server responded with ${response.status}`);
        }

        const result = await response.json().catch(() => ({}));

        exam.submitted = true;
        stopProctoring();
        notifyAintExtension("STOP");
        window.aintFullscreenRequired = false;
        leaveFullscreen();
        clearExamSession();
        document.body.classList.remove("exam-active");
        document.body.classList.add("exam-done");

        if (el.questionText) {
            el.questionText.textContent = "The exam is finished.";
        }

        if (exam.isFeedback) {
            const link = feedbackLink(exam.testCode, exam.attemptId, exam.attemptToken);
            saveFeedbackLink({
                code: exam.testCode,
                attemptId: exam.attemptId,
                token: exam.attemptToken,
                name: exam.studentName,
                savedAt: Date.now(),
            });

            if (el.questionText) {
                el.questionText.textContent = "";
            }

            if (ON_ASSESSMENT_PAGE && window.AintReport &&
                document.getElementById("assessmentResults")) {
                await showAssessmentResults(result, link);
            } else if (el.evaluationBox) {
                el.evaluationBox.replaceChildren();
                const box = document.createElement("div");
                box.className = "feedback-done";
                const title = document.createElement("h4");
                const text = document.createElement("p");
                const a = document.createElement("a");
                a.className = "feedback-link";
                a.href = link;

                if (result.feedbackReady) {
                    title.textContent = "Your feedback is ready";
                    text.textContent = "Open it to see what you did well and what to practice next.";
                    a.textContent = "See my feedback";
                } else {
                    title.textContent = "Answers sent";
                    text.textContent =
                        "Your teacher will review your feedback first. Open this link later, " +
                        "on this same computer, or find it under \"Your feedback\" on the Assessments page.";
                    a.textContent = "My feedback page";
                }

                box.append(title, text, a);
                el.evaluationBox.appendChild(box);
            }
        } else if (el.evaluationBox) {
            el.evaluationBox.innerHTML = `
                <h4>Exam submitted</h4>
                <p>Thank you. Your professor will share your results.</p>
            `;
        }

    } catch (error) {
        console.error("SUBMIT ERROR:", error);

        if (el.evaluationBox) {
            el.evaluationBox.innerHTML = `
                <h4>Submission problem</h4>
                <p>Your exam was not submitted. Keep this page open.</p>
                <button type="button" onclick="submitExam()">Try again</button>
            `;
        }
    }
}

window.submitExam = submitExam;

// Assessments page: show the feedback report, with every question and
// answer, right on the page. If the teacher reviews feedback first (or the
// AI could not write it), show the questions and answers with a note.
async function showAssessmentResults(result, link) {
    const box = document.getElementById("assessmentResults");
    const options = { doneHref: "assessments.html", doneText: "Take another assessment" };

    box.hidden = false;
    box.replaceChildren();
    const loading = document.createElement("p");
    loading.className = "report-status";
    loading.textContent = "Loading your feedback...";
    box.appendChild(loading);

    let report = null;
    if (result.feedbackReady) {
        try {
            const { ok, data } = await window.AintReport.fetchReport(
                exam.testCode, exam.attemptId, exam.attemptToken
            );
            if (ok && data.ready) report = data;
        } catch {
            // Fall back to showing the answers below.
        }
    }

    if (report) {
        window.AintReport.render(box, report, options);
    } else {
        window.AintReport.renderAnswers(box, {
            title: "Answers sent",
            message:
                "Your feedback isn't ready to show yet, usually because your teacher reads it first. " +
                "Here are your questions and answers. Your feedback will appear at your feedback link " +
                "once it's released. The link is also saved under \"Your feedback\" on this page.",
            link,
            questions: exam.log.map((q) => ({
                question: q.question,
                answers: q.exchanges || [],
                hasPhoto: Boolean(q.hasPhoto),
            })),
        }, options);
    }

    renderMyFeedbackLinks();
    box.scrollIntoView({ behavior: "smooth", block: "start" });
}

// Leaving or refreshing mid-exam uses up the attempt, so ask first.
window.addEventListener("beforeunload", (event) => {
    if (state.testRunning && !exam.submitted) {
        event.preventDefault();
        event.returnValue = "";
    }
});

// ==========================================
// STUDENT: PICKING AND ASKING QUESTIONS
// ==========================================

function safeSpeak(text) {
    lastSpokenText = text;
    setReplayEnabled(true);

    try {
        if (typeof speakAsAvatar === "function") {
            speakAsAvatar(text);
        } else {
            console.warn("speakAsAvatar is not loaded. Check js/avatar-speech.js");
        }
    } catch (error) {
        console.error("Avatar speech failed:", error);
    }
}

// Load every question from every category into one random pool.
// Each question keeps its category, points and image.
function addAllQuestions() {
    const all = exam.testQuestions || {};

    Object.keys(all).forEach(category => {
        const lowerCat = category.toLowerCase();
        const questionsList = all[category] || all[lowerCat] || [];

        questionsList.forEach(q => {
            const isObject = typeof q === "object" && q !== null;
            const questionText = isObject ? (q.text || q.question_text || "") : q;

            if (typeof questionText !== "string" || !questionText) return;

            state.selectedQuestions.push({
                id: isObject ? q.id : null,
                category: lowerCat,
                text: questionText,
                points: isObject ? (Number(q.points) || 10) : 10,
                image: isObject ? (q.image || "") : "",
                allowImageUpload: isObject ? Boolean(q.allowImageUpload) : false
            });
        });
    });
}

function showQuestionImage(src) {
    const questionImage = document.getElementById("question-image");
    const imageContainer = document.querySelector(".question-image-container");

    if (!questionImage || !imageContainer) return;

    if (src && typeof src === "string" && src.trim() !== "") {
        questionImage.src = src;
        questionImage.hidden = false;
        imageContainer.classList.add("show-image");
    } else {
        questionImage.removeAttribute("src");
        questionImage.hidden = true;
        imageContainer.classList.remove("show-image");
    }
}

// "Question 2 of 5" with a small bar (only on pages that have the element).
function updateQuestionProgress(finished = false) {
    const box = document.getElementById("questionProgress");
    if (!box) return;

    const asked = exam.log ? exam.log.length : 0;
    const total = asked + (state.selectedQuestions ? state.selectedQuestions.length : 0);
    if (!total) {
        box.hidden = true;
        return;
    }

    box.hidden = false;
    box.querySelector(".progress-label").textContent = finished
        ? `All ${total} questions answered`
        : `Question ${asked} of ${total}`;
    box.querySelector(".progress-fill").style.width =
        `${Math.round(((finished ? total : asked) / total) * 100)}%`;
}

// ==========================================
// PHOTO ANSWERS: for questions where the teacher allows it, the student
// can add one photo (for example, of written working). It is uploaded
// straight away and the AI looks at it with the student's words.
// ==========================================

const PHOTO_MAX_SIDE = 1600;          // pixels; keeps uploads small
const PHOTO_MAX_BYTES = 3 * 1024 * 1024;
const PHOTO_ONLY_ANSWER = "(I answered with a photo.)";

let photoUi = null;
let photoUploading = false;

function buildPhotoUi() {
    if (photoUi) return photoUi;
    const anchor = document.getElementById("wordCount") || document.querySelector(".response-row");
    if (!anchor) return null;

    const box = document.createElement("div");
    box.className = "photo-answer";
    box.hidden = true;

    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/jpeg,image/png,image/webp,image/*";
    input.id = "photoAnswerInput";
    input.className = "photo-answer-input";
    input.setAttribute("aria-label", "Add a photo of your answer");

    const button = document.createElement("label");
    button.className = "photo-answer-button";
    button.htmlFor = input.id;
    button.textContent = "📷 Add a photo of your answer";

    const preview = document.createElement("img");
    preview.className = "photo-answer-preview";
    preview.alt = "Your photo";
    preview.hidden = true;

    const status = document.createElement("span");
    status.className = "photo-answer-status";
    status.setAttribute("aria-live", "polite");

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "photo-answer-remove";
    remove.textContent = "Remove photo";
    remove.hidden = true;

    const hint = document.createElement("p");
    hint.className = "photo-answer-hint";
    hint.textContent = "You can take a picture of your work (for example, a drawing or written steps). Explain it in words too if you can.";

    box.append(input, button, preview, status, remove, hint);
    anchor.insertAdjacentElement("afterend", box);

    // Choosing a file opens a system window, which takes focus from the
    // exam. Don't count that as leaving the exam.
    button.addEventListener("click", () => {
        if (typeof pauseProctoring === "function") pauseProctoring(60000);
    });
    window.addEventListener("focus", () => {
        if (typeof pauseProctoring === "function" && photoUi && !photoUi.box.hidden) pauseProctoring(1500);
    });

    input.addEventListener("change", () => {
        const file = input.files && input.files[0];
        input.value = "";
        if (file) uploadPhotoAnswer(file);
    });
    remove.addEventListener("click", removePhotoAnswer);

    photoUi = { box, input, button, preview, status, remove };
    return photoUi;
}

// Show (or hide) the photo box for a new question.
function resetPhotoAnswer(allowed) {
    const ui = buildPhotoUi();
    if (!ui) return;
    ui.box.hidden = !allowed;
    ui.box.classList.remove("locked");
    ui.input.disabled = !allowed;
    ui.preview.hidden = true;
    ui.preview.removeAttribute("src");
    ui.remove.hidden = true;
    ui.status.textContent = "";
    ui.button.textContent = "📷 Add a photo of your answer";
}

// After the question is finished the photo can't be changed.
function lockPhotoAnswer() {
    if (!photoUi || photoUi.box.hidden) return;
    photoUi.box.classList.add("locked");
    photoUi.input.disabled = true;
    photoUi.remove.hidden = true;
    if (!exam.current || !exam.current.hasPhoto) photoUi.box.hidden = true;
}

// Shrink the picture in the browser so uploads are quick and small.
function shrinkPhoto(file) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            URL.revokeObjectURL(url);
            const scale = Math.min(1, PHOTO_MAX_SIDE / Math.max(img.width, img.height));
            const canvas = document.createElement("canvas");
            canvas.width = Math.max(1, Math.round(img.width * scale));
            canvas.height = Math.max(1, Math.round(img.height * scale));
            const ctx = canvas.getContext("2d");
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL("image/jpeg", 0.85));
        };
        img.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error("That file isn't a picture we can read. Try a JPG or PNG photo."));
        };
        img.src = url;
    });
}

async function uploadPhotoAnswer(file) {
    const ui = buildPhotoUi();
    const current = exam.current;
    if (!ui || !current || !current.id || photoUploading) return;

    photoUploading = true;
    ui.status.textContent = "Uploading your photo…";
    ui.input.disabled = true;

    try {
        const dataUrl = await shrinkPhoto(file);
        if (dataUrl.length * 0.75 > PHOTO_MAX_BYTES) {
            throw new Error("That photo is too large. Please try a smaller one.");
        }

        const response = await fetch(
            `${BACKEND_URL}/api/tests/${encodeURIComponent(exam.testCode)}/attempts/${exam.attemptId}/answer-image`,
            {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    attemptToken: exam.attemptToken,
                    questionId: current.id,
                    image: dataUrl
                })
            }
        );
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.success) {
            throw new Error(data.error || "Your photo could not be uploaded. Please try again.");
        }

        if (exam.current !== current) return; // moved on while uploading
        current.hasPhoto = true;
        ui.preview.src = dataUrl;
        ui.preview.hidden = false;
        ui.remove.hidden = false;
        ui.status.textContent = "Photo added ✓";
        ui.button.textContent = "📷 Change photo";
    } catch (error) {
        ui.status.textContent = error.message;
    } finally {
        photoUploading = false;
        if (!ui.box.classList.contains("locked")) ui.input.disabled = false;
    }
}

async function removePhotoAnswer() {
    const ui = buildPhotoUi();
    const current = exam.current;
    if (!ui || !current || photoUploading) return;

    try {
        await fetch(
            `${BACKEND_URL}/api/tests/${encodeURIComponent(exam.testCode)}/attempts/${exam.attemptId}/answer-image`,
            {
                method: "DELETE",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ attemptToken: exam.attemptToken, questionId: current.id })
            }
        );
    } catch {
        // If this fails the old photo simply stays with the answer.
    }

    current.hasPhoto = false;
    resetPhotoAnswer(true);
}

// The student's typed/spoken answer, or a stand-in when they only sent a photo.
// Returns "" when there is no answer at all.
function answerWithPhoto(text) {
    if (text) return text;
    return exam.current && exam.current.hasPhoto ? PHOTO_ONLY_ANSWER : "";
}

function photoStillUploading() {
    if (!photoUploading) return false;
    alert("Please wait for your photo to finish uploading.");
    return true;
}

function askNextQuestion() {
    if (followUpNeedsAnswer) return;
    awaitingNext = false;
    setEvaluateLabel();

    const questionTextEl = el.questionText || document.getElementById("questionText");
    if (!questionTextEl) return;

    saveUnsentAnswer();

    if (!state.selectedQuestions || state.selectedQuestions.length === 0) {
        questionTextEl.textContent = (!exam.log || exam.log.length === 0)
            ? "This test has no questions."
            : exam.isFeedback
                ? `That was the last question. Click ${STOP_LABEL} to finish and get your feedback.`
                : `That was the last question. Click ${STOP_LABEL} to submit your exam.`;
        updateQuestionProgress(true);
        showQuestionImage("");
        resetPhotoAnswer(false);
        if (el.evaluateButton) el.evaluateButton.disabled = true;
        return;
    }

    clearResponseBox();

    const randomIndex = Math.floor(Math.random() * state.selectedQuestions.length);
    const picked = state.selectedQuestions.splice(randomIndex, 1)[0];

    // The image is NOT stored in the log. The log is sent to the server when
    // the exam is submitted, and the image would be uploaded again for nothing.
    exam.current = {
        id: picked.id,
        category: picked.category,
        question: picked.text,
        points: picked.points,
        exchanges: []
    };

    exam.log.push(exam.current);
    exam.lastRecordedAnswer = null;
    updateQuestionProgress();

    questionTextEl.textContent = picked.text;
    showQuestionImage(picked.image);
    resetPhotoAnswer(Boolean(picked.allowImageUpload && picked.id && exam.attemptId));
    // Record the student's answer to this question.
    if (typeof startAnswerRecording === "function") {
        startAnswerRecording({
            questionId: picked.id,
            question: picked.text,
            kind: "answer"
        });
    }

    if (el.responseBox) el.responseBox.disabled = false;
    if (el.listenButton) el.listenButton.disabled = false;
    if (el.evaluateButton) el.evaluateButton.disabled = false;
    if (el.evaluationBox) el.evaluationBox.innerHTML = "<p>Waiting for student response...</p>";

    // Speak the question last, so a speech problem can't block the controls
    // TEMPORARILY DISABLED: AI avatar speech
    // safeSpeak(picked.text);
}



// ==========================================
// STUDENT: AI EVALUATION (follow-up questions)
// ==========================================

function addEvaluationLine(tag, text, label) {
    const node = document.createElement(tag);

    if (label) {
        const strong = document.createElement("strong");
        strong.textContent = label;
        node.appendChild(strong);
        node.appendChild(document.createTextNode(" " + text));
    } else {
        node.textContent = text;
    }

    if (el.evaluationBox) {
        el.evaluationBox.appendChild(node);
    }
}



async function handleEvaluate() {
    if (!exam.current || followUpNeedsAnswer) {
        return;
    }

    if (photoStillUploading()) return;

    const answer = answerWithPhoto(el.responseBox ? el.responseBox.value.trim() : "");

    if (!answer) {
        alert(photoUi && !photoUi.box.hidden
            ? "Please type or say your answer, or add a photo, before continuing."
            : "Please provide an answer before continuing.");
        return;
    }

    const originalQuestion = exam.current.question;

    // Finish recording the original answer.
    if (typeof stopAnswerRecording === "function") {
        await stopAnswerRecording();
    }

    // Save the original answer.
    saveOriginalAnswer(answer);
    exam.lastRecordedAnswer = answer;

    // Keep the evaluation hidden from the student.
    if (el.evaluationBox) {
        el.evaluationBox.innerHTML = "";
    }

    if (el.evaluateButton) {
        el.evaluateButton.disabled = true;
    }

    try {
        const response = await fetch(
            `${BACKEND_URL}/api/generate-followup`,
            {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    originalQuestion,
                    studentResponse: answer,
                    category: exam.current.category,
                    points: exam.current.points,
                    questionId: exam.current.id,
                    testCode: exam.testCode,
                    attemptId: exam.attemptId,
                    attemptToken: exam.attemptToken
                })
            }
        );

        if (!response.ok) {
            throw new Error(`Server responded with ${response.status}`);
        }

        const data = await response.json();

        const hasFollowUp =
            Boolean(data.needsFollowUp && data.followUpQuestion);

        if (hasFollowUp) {
            followUpNeedsAnswer = true;
            setQuestionButtonsEnabled(false);

            // Save the follow-up question.
            exam.current.pendingFollowUp = data.followUpQuestion;

            // Display ONLY the follow-up question.
            if (el.questionText) {
                el.questionText.textContent = data.followUpQuestion;
            }

            clearResponseBox();

            if (el.responseBox) {
                el.responseBox.disabled = false;
            }

            if (el.listenButton) {
                el.listenButton.disabled = false;
            }

            if (el.evaluateButton) {
                el.evaluateButton.disabled = false;
            }

            safeSpeak(data.followUpQuestion);

            if (typeof startAnswerRecording === "function") {
                startAnswerRecording({
                    questionId: exam.current.id,
                    question: data.followUpQuestion,
                    kind: "followup"
                });
            }

        } else {
            followUpNeedsAnswer = false;
            exam.current.pendingFollowUp = null;

            // No follow-up is needed. Let the student continue.
            lockPhotoAnswer();
            await showQuestionFeedback();
            awaitingNext = true;
            setEvaluateLabel();
        }

    } catch (error) {
        console.error("AI ERROR:", error);

        // The answer's clip stopped above. Start a new one so the student
        // is still recorded while they try again.
        if (
            typeof startAnswerRecording === "function" &&
            exam.current &&
            exam.current.question === originalQuestion &&
            !followUpNeedsAnswer
        ) {
            startAnswerRecording({
                questionId: exam.current.id,
                question: originalQuestion,
                kind: "answer"
            });
        }

        alert(
            "The AI could not respond to your answer. Your answer is saved. " +
            "Please try again in a moment (you can change your answer first)."
        );

    } finally {
        if (el.evaluateButton) {
            el.evaluateButton.disabled = false;
        }
    }
}


async function handleFollowUpAnswer() {
    if (!exam.current || !followUpNeedsAnswer) {
        return;
    }

    if (photoStillUploading()) return;

    const answer = el.responseBox
        ? el.responseBox.value.trim()
        : "";

    if (!answer) {
        alert("Please answer the follow-up question.");
        return;
    }

    const followUpQuestion = exam.current.pendingFollowUp;

    if (!followUpQuestion) {
        console.error("Missing follow-up question.");
        return;
    }

    if (typeof stopAnswerRecording === "function") {
        await stopAnswerRecording();
    }

    // Save the answer with the follow-up question.
    recordAnswer(followUpQuestion, answer);

    exam.current.pendingFollowUp = null;
    followUpNeedsAnswer = false;
    exam.lastRecordedAnswer = null;

    // Restore the original question.
    if (el.questionText) {
        el.questionText.textContent = exam.current.question;
    }

    clearResponseBox();

    // Clear any previous messages.
    if (el.evaluationBox) {
        el.evaluationBox.innerHTML = "";
    }

    lockPhotoAnswer();
    await showQuestionFeedback();
    awaitingNext = true;
    setEvaluateLabel();

    if (el.evaluateButton) {
        el.evaluateButton.disabled = false;
    }
}

// Assessments with "feedback after each question": once a question is
// finished (including any follow-up), show a short note before moving on.
// If the AI can't write it, say so and let the student carry on.
async function showQuestionFeedback() {
    if (!exam.isFeedback || !exam.feedbackPerQuestion || !exam.current || !el.evaluationBox) {
        return;
    }

    const current = exam.current;
    const box = el.evaluationBox;
    const make = (tag, className, text) => {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    };

    if (el.evaluateButton) el.evaluateButton.disabled = true;
    box.replaceChildren(make("p", "question-note-status", "Writing feedback on your answer..."));

    try {
        const response = await fetch(
            `${BACKEND_URL}/api/tests/${encodeURIComponent(exam.testCode)}/attempts/${exam.attemptId}/question-feedback`,
            {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    attemptToken: exam.attemptToken,
                    questionId: current.id,
                    exchanges: current.exchanges || [],
                }),
            }
        );
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.success) throw new Error(data.error || `Server responded with ${response.status}`);
        if (exam.current !== current) return;

        const note = make("div", "question-note");
        note.appendChild(make("h2", "", "Feedback on this question"));
        if (data.wentWell) {
            const good = make("div", "went-well");
            good.append(make("strong", "", "What went well"), make("p", "", data.wentWell));
            note.appendChild(good);
        }
        if (data.strengthen) {
            const grow = make("div", "strengthen");
            grow.append(make("strong", "", "To make it stronger"), make("p", "", data.strengthen));
            note.appendChild(grow);
        }
        if (data.exampleAnswer) {
            const example = make("div", "example");
            example.append(make("strong", "", "Example of a strong answer"), make("p", "", data.exampleAnswer));
            note.appendChild(example);
        }
        box.replaceChildren(note);
    } catch (error) {
        console.error("QUESTION FEEDBACK ERROR:", error);
        if (exam.current === current) {
            box.replaceChildren(make("p", "question-note-status",
                "Feedback for this question couldn't be written right now. You'll still get your full feedback at the end."));
        }
    } finally {
        if (el.evaluateButton) el.evaluateButton.disabled = false;
    }
}

bindEvent(el.evaluateButton, "click", () => {
    if (awaitingNext) {
        askNextQuestion();
    } else if (followUpNeedsAnswer) {
        handleFollowUpAnswer();
    } else {
        handleEvaluate();
    }
});

