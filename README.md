# AINT
AI testing students. Ask questions, Records answers, evaluates response, and follows up. 

## Project layout

    server.js, aiProviders.js   the backend (npm start runs server.js)
    public/                     everything the browser loads: pages, style.css,
                                js/, avatar-frames/, downloads/aint-extension.zip
    db/schema.sql               full database schema for a new install
    db/migrations/              changes for existing databases. The server applies
                                new ones itself when it starts; npm run migrate
                                does the same by hand
    scripts/                    command-line tools: migrate.js, create-admin.js,
                                generate-setup-code.js, build-extension.sh,
                                project-check.sh
    extension/                  source of the AINT Exam Monitor Chrome extension.
                                After changing it, raise the version in
                                manifest.json and run: npm run build-extension
    tts/                        optional local Kokoro speech server (Python)
    docs/                       setup and test-creation guides (.docx)

Only public/ is served to browsers. Never put secrets or backend code there.

## Two kinds of test

- **Graded exam**: taken on the Testing page (public/main.html). The AI scores each
  answer. Students need the Chrome extension; answers are recorded on camera and tabs
  are monitored.
- **Feedback assessment**: taken on the Assessments page (public/assessments.html).
  No scores and no proctoring. Teachers can add an example of a strong answer to each
  question and write learning goals. When the student finishes, the AI writes feedback
  (what went well, what to strengthen, a next step) and the page shows it straight away
  with every question and answer. If the teacher chose to review feedback first, the
  student sees their questions and answers, and the feedback appears at their private
  link (public/feedback.html) once released. The teacher can edit it, regenerate it,
  see a class overview, and release it.
  Teachers can also turn on "Also give feedback after each question" (only with
  "Right away", since those notes are not reviewed): after each question the student
  sees a short note on what went well and how to make it stronger.

Each page sends a code of the other kind to the right page.

**Using your own domain**: the Chrome extension works on any AINT site. The first time a
student opens an exam on a new site, the extension checks the site is an AINT server
(its /health page says `"app": "AINT"`) and asks once: "Allow this exam site?". The
answer is remembered and can be changed in the extension's options. The original
Railway address is trusted without asking (BUILT_IN_HOSTS in extension/background.js).

**Photo answers** (both kinds of test): tick "Student can answer with a photo" on a
question and the student gets an "Add a photo of your answer" button for it. The photo
is shrunk in the browser, saved in the Answer_Images table, and sent to the AI with the
student's words for follow-ups, grading and feedback. If the school's AI model can't
read pictures, grading still finishes from the text and asks the teacher to check the
photo. Teachers see the photo in the results; students see it in their feedback.
Photos are deleted with their attempt or test, and after 2 days if the exam was never
handed in.

# AINT — setup

## 1. Create API Keys put in .env

## 2. Install and run
    npm install
    cp .env.example .env      # then paste the new key into .env
    npm start

Open http://localhost:3000 — not the index.html file directly. Opening the file with
file:// means there is no server to call, so /api/question will fail, and speech
recognition needs localhost or https to get microphone permission.

## 3. How a round works
1. Clicking a type button sets the mode and enables Start.
2. Start posts the mode to /api/question. The server asks Gemini for a question plus a
   hidden grading key and sends both back.
3. The question is written into .question-output and spoken aloud. The avatar box gets
   the class "talking" for as long as it speaks, so you can drive the animation off that.
4. Speech recognition listens, stopping ~2 seconds after you stop talking.
5. The transcript plus the grading key go to /api/grade, which returns
   correct / close / incorrect, a 0-100 score, and one line of feedback.

## 4. CSS hooks you'll want in style.css
    .button-group button.selected { /* which type is active */ }
    .avatar-container.talking     { /* mouth/pulse animation */ }
    .status.correct               { }
    .status.close                 { }
    .status.incorrect             { }
    .heard                        { /* live transcript, keep it quiet */ }

## 5. Browser support
Speech recognition (SpeechRecognition / webkitSpeechRecognition) works in Chrome and
Edge. Firefox and Safari will show the "can't listen" message. If you need those,
record audio with MediaRecorder and transcribe it server-side instead.

Stage 1: Get question generation working — button click → LLM returns a question → displayed as text on screen. No voice yet.
Stage 2: Add TTS so the question is spoken aloud, plus a basic "talking" animation (even just pulsing/scaling the avatar while audio plays).
Stage 3: Add the microphone + speech-to-text so the student's answer gets captured as text.
Stage 4: Wire up the follow-up logic — feed the Q&A back to the LLM.
Stage 5: Build the professor page and connect it to prompt storage.
