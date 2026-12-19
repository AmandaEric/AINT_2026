# AINT
AI testing students. Ask questions, Records answers, evaluates response, and follows up. 

## Project layout

    server.js, aiProviders.js   the backend (npm start runs server.js)
    public/                     everything the browser loads: pages, style.css,
                                js/, downloads/aint-extension.zip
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
    docs/                       setup and test-creation guides (.docx), and
                                grading-experiment.md (how consistent is the AI
                                grader? npm run grading-experiment)
    tests/                      automated tests (npm test), see section 6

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

## 1. Fill in .env
Copy .env.example to .env and fill in the database details, AI_SETTINGS_ENCRYPTION_KEY
(openssl rand -hex 32) and SETUP_CODE_HASH (npm run generate-setup-code -- "School Name").
The AI provider's API key is not kept in .env: enter it on the AI and database settings
page after starting the server.

## 2. Install and run
    npm install
    cp .env.example .env      # then fill it in (see step 1)
    npm start

Open http://localhost:3000 — not the index.html file directly. Opening the file with
file:// means there is no server to call, so every request fails, and speech
recognition needs localhost or https to get microphone permission.

## 3. How a test works
1. The student types their name and the 4-letter code and presses Start. The page calls
   /api/tests/:code/start, which returns the questions (shown in random order).
2. Each question is shown as text. The student answers out loud (Start Listening turns
   speech into text) or by typing, and can add a photo if the teacher allowed it.
3. Submit Answer sends the answer to /api/generate-followup. The AI may ask one
   follow-up question, shown as text, before moving on.
4. Stop Test / Finish Assessment sends every answer to /api/tests/:code/submit. The AI
   grades a graded exam, or writes feedback for a feedback assessment. Teachers see
   the results, recordings, photos and monitoring reports under My tests and results.

The AI provider (Google Gemini, OpenAI, Anthropic Claude, Groq, OpenRouter, Mistral AI, DeepSeek, xAI Grok, Together AI, Fireworks AI or Cerebras, with an optional backup) is chosen
on the AI and database settings page, not in .env.

There is no talking avatar: questions and follow-ups are shown as text only.

## 4. Browser support
Speech recognition (SpeechRecognition / webkitSpeechRecognition) works in Chrome and
Edge. In other browsers students type their answers instead. Graded exams need Chrome,
because they use the AINT Exam Monitor extension. Feedback assessments work in any
up-to-date browser.

## 5. Teacher logins
Teachers log in with their email and a password they choose:
- **New teacher:** enter your email on the Admin page. If its domain is approved (School
  settings), AINT emails a one-time code. Enter it and create a password (at least 8
  characters).
- **Forgot password?** AINT emails a one-time code; enter it and choose a new password.
  The old password keeps working until then. Choosing a new password logs out every other
  browser.
- Emailed codes work for 15 minutes, once, and 5 wrong tries cancel them. 5 wrong
  passwords lock the account for 15 minutes (Forgot password? unlocks it).
- Passwords and codes are stored only as hashes, so nobody can look them up, not even in
  the database.
- Teachers who still have an old permanent login code log in with it once, as their
  password, and are then asked to choose a password. Their tests are kept.
- If email is not working, an administrator can run
  `npm run create-admin -- teacher@school.edu --reset`. It prints a temporary login code
  that works the same way.

## 6. Automated tests
    npm test

This starts the real server on a new, empty database named aint_test_..., runs about
45 checks and deletes that database again. Your real database is never touched. It uses
a fake AI (tests/helpers/fake-ai.js) instead of a real provider, so it costs nothing and
gives the same answers every time. A full run takes a few seconds.

What it checks:
- pages.test.js: every page loads, every header has the same tabs, and no page links to
  a missing file.
- graded-test.test.js: a student starts, gets follow-ups, submits once (a second submit is
  refused), the teacher sees the score and can export a CSV. The answer key never reaches
  the student, and the AI never sees the student's name.
- practice-assessment.test.js: instant feedback, feedback held for teacher review, the
  class overview.
- attempts-and-closing.test.js: attempt limits, Close Test / Reopen, deleting attempts
  and tests without leaving anything behind.
- grading-experiment.test.js: the grading experiment script runs all three rounds.
- admin-signup-login.test.js, admin-forgot-password.test.js, admin-old-code.test.js:
  signing up, logging in, resetting a password, and switching from an old login code.
- teacher-access.test.js: teacher pages need a login, and one teacher can't see or change
  another teacher's tests.

It needs MySQL running. It logs in with the DB_* values in .env (or TEST_DB_HOST,
TEST_DB_PORT, TEST_DB_USER, TEST_DB_PASSWORD if set), and that user must be allowed to
create databases. On GitHub the same tests run by themselves on every pull request
(.github/workflows/tests.yml).

When you change how the site works, run npm test. If a test fails, read its name: it
says what broke. Add a test when you add a feature.
