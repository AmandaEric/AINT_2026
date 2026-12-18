/* ----------------------------------------------------------
   QUESTION READER AVATAR
   A small cartoon character that reads each question (and each
   follow-up) aloud with the browser's built-in voice. Free: no
   account or outside service, and nothing about the student is sent
   anywhere. The question text always stays on screen.

   It works on its own: it watches the question text and speaks
   whatever appears there while a test or assessment is running.
   Students can turn the voice off; the choice is remembered.
   ---------------------------------------------------------- */

(function () {
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === "undefined") return;

    const STORAGE_KEY = "aintAvatarVoice";
    const RATE = 0.95;

    let questionEl = null;
    let wrap = null;
    let readAgainButton = null;
    let voiceButton = null;
    let lastSpoken = "";
    let speakTimer = null;
    let voice = null;
    let speakingId = 0;

    const voiceOn = () => localStorage.getItem(STORAGE_KEY) !== "off";

    // Prefer a natural-sounding voice in the page's language.
    function pickVoice() {
        const voices = synth.getVoices();
        if (!voices.length) return null;
        const lang = (document.documentElement.lang || navigator.language || "en").slice(0, 2).toLowerCase();
        const inLang = voices.filter((v) => v.lang.toLowerCase().startsWith(lang));
        const pool = inLang.length ? inLang : voices;
        const preferred = [/natural/i, /google/i, /samantha/i, /aria|jenny|guy/i, /premium|enhanced/i];
        for (const pattern of preferred) {
            const found = pool.find((v) => pattern.test(v.name));
            if (found) return found;
        }
        return pool.find((v) => v.default) || pool[0];
    }

    // Chrome stops long utterances after about 15 seconds, so speak one
    // sentence at a time.
    function sentences(text) {
        return (text.match(/[^.!?]+[.!?]*\s*/g) || [text])
            .map((s) => s.trim())
            .filter(Boolean);
    }

    function setTalking(on) {
        wrap?.classList.toggle("talking", on);
    }

    function stop() {
        speakingId++;
        clearTimeout(speakTimer);
        synth.cancel();
        setTalking(false);
    }

    function speak(text) {
        stop();
        if (!voiceOn() || !text) return;

        const id = speakingId;
        const parts = sentences(text);
        voice = voice || pickVoice();

        parts.forEach((part, index) => {
            const utterance = new SpeechSynthesisUtterance(part);
            if (voice) utterance.voice = voice;
            utterance.rate = RATE;
            utterance.onstart = () => { if (id === speakingId) setTalking(true); };
            // A little bounce on each word, so the mouth follows the voice.
            utterance.onboundary = () => {
                if (id !== speakingId || !wrap) return;
                wrap.classList.remove("word");
                void wrap.offsetWidth;
                wrap.classList.add("word");
            };
            const done = () => {
                if (id === speakingId && index === parts.length - 1) setTalking(false);
            };
            utterance.onend = done;
            utterance.onerror = done;
            synth.speak(utterance);
        });
    }

    function running() {
        return document.body.classList.contains("exam-active") &&
            !document.body.classList.contains("exam-done");
    }

    function currentText() {
        return (questionEl?.textContent || "").trim();
    }

    // Wait a moment after the text changes, so a question that is set in
    // two steps is read once.
    function onQuestionChanged() {
        clearTimeout(speakTimer);
        speakTimer = setTimeout(() => {
            const text = currentText();
            if (!running() || !text || text === lastSpoken) return;
            lastSpoken = text;
            speak(text);
        }, 250);
    }

    function updateVoiceButton() {
        const on = voiceOn();
        voiceButton.textContent = on ? "🔊 Voice on" : "🔇 Voice off";
        voiceButton.setAttribute("aria-pressed", String(on));
        voiceButton.title = on ? "Turn off reading questions aloud" : "Turn on reading questions aloud";
        readAgainButton.disabled = !on;
    }

    function buildAvatar() {
        wrap = document.createElement("div");
        wrap.className = "question-avatar";
        wrap.innerHTML = `
            <svg class="avatar-face" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
                <line x1="60" y1="10" x2="60" y2="20" stroke="#223e5b" stroke-width="4" stroke-linecap="round"/>
                <circle cx="60" cy="9" r="6" fill="#f4917a"/>
                <circle cx="60" cy="64" r="46" fill="#e9f4ee" stroke="#223e5b" stroke-width="4"/>
                <circle cx="34" cy="76" r="7" fill="#f8c4b4" opacity="0.8"/>
                <circle cx="86" cy="76" r="7" fill="#f8c4b4" opacity="0.8"/>
                <g class="avatar-eyes">
                    <ellipse cx="44" cy="58" rx="6" ry="8" fill="#223e5b"/>
                    <ellipse cx="76" cy="58" rx="6" ry="8" fill="#223e5b"/>
                    <circle cx="46" cy="55" r="2" fill="#fff"/>
                    <circle cx="78" cy="55" r="2" fill="#fff"/>
                </g>
                <path class="avatar-smile" d="M46 82 Q60 94 74 82" fill="none" stroke="#223e5b" stroke-width="4" stroke-linecap="round"/>
                <g class="avatar-mouth">
                    <ellipse cx="60" cy="86" rx="12" ry="8" fill="#223e5b"/>
                    <ellipse cx="60" cy="90" rx="7" ry="3" fill="#f4917a"/>
                </g>
            </svg>
            <div class="avatar-controls">
                <button type="button" class="avatar-read-again">↻ Read again</button>
                <button type="button" class="avatar-voice" aria-pressed="true"></button>
            </div>`;

        readAgainButton = wrap.querySelector(".avatar-read-again");
        voiceButton = wrap.querySelector(".avatar-voice");

        readAgainButton.addEventListener("click", () => speak(currentText()));
        voiceButton.addEventListener("click", () => {
            localStorage.setItem(STORAGE_KEY, voiceOn() ? "off" : "on");
            updateVoiceButton();
            if (voiceOn()) speak(currentText());
            else stop();
        });
        updateVoiceButton();

        // Avatar and question side by side.
        const row = document.createElement("div");
        row.className = "question-with-avatar";
        questionEl.parentNode.insertBefore(row, questionEl);
        row.append(wrap, questionEl);
    }

    function init() {
        questionEl = document.querySelector(".question-output .question-text");
        if (!questionEl) return;

        buildAvatar();
        document.body.classList.add("has-question-avatar");

        new MutationObserver(onQuestionChanged)
            .observe(questionEl, { childList: true, characterData: true, subtree: true });

        // The first question can appear just before the test counts as
        // started; the end of the test stops the voice.
        new MutationObserver(() => {
            if (running()) onQuestionChanged();
            else { stop(); lastSpoken = ""; }
        }).observe(document.body, { attributes: true, attributeFilter: ["class"] });

        // Stop talking when the student starts to answer or moves on, so the
        // microphone hears the student, not the avatar.
        document.addEventListener("click", (event) => {
            if (event.target.closest(".listen, .evaluate, .start")) stop();
        }, true);
        window.addEventListener("pagehide", stop);

        if (synth.onvoiceschanged !== undefined) {
            synth.onvoiceschanged = () => { voice = pickVoice(); };
        }
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();
