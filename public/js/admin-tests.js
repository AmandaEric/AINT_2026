/* ==========================================================
   AINT ADMIN TESTS
   - Add, display, and remove questions (with points and an optional image)
   - Add, display, and remove grading guidelines
   - Optional timer (enabled + minutes)
   - Optional limit on the number of attempts per student
   - Create tests
   - Upload and replace PDF reading materials
   - View existing tests
   - Edit test names, questions, grading guidelines, timer and attempts

   Needs core.js to be loaded first (BACKEND_URL, AINT_LIMITS).
   ========================================================== */

   (() => {
    "use strict";

    const API = BACKEND_URL;

    const LIMITS = typeof AINT_LIMITS !== "undefined"
        ? AINT_LIMITS
        : {
            defaultPoints: 10,
            maxPoints: 100,
            maxQuestionLength: 1000,
            maxGuidelinesLength: 5000,
        };

    const DEFAULT_POINTS = LIMITS.defaultPoints;
    const MAX_POINTS = LIMITS.maxPoints;
    const MAX_QUESTION_LENGTH = LIMITS.maxQuestionLength;
    const MAX_GUIDELINES_LENGTH = LIMITS.maxGuidelinesLength;

    // Must match cleanMaxAttempts() in server.js
    const MAX_ATTEMPTS_LIMIT = LIMITS.maxAttempts || 100;

    const categories = {
        objective: {
            input: "objectiveInput",
            button: "objectiveAdd",
            list: "objectiveList",
            label: "Objective",
            points: "objectivePoints",
            image: "objectiveImage",
            example: "objectiveExample",
            photo: "objectiveAllowPhoto",
        },
        semi: {
            input: "semiInput",
            button: "semiAdd",
            list: "semiList",
            label: "Semi-Objective",
            points: "semiPoints",
            image: "semiImage",
            example: "semiExample",
            photo: "semiAllowPhoto",
        },
        qualitative: {
            input: "qualitativeInput",
            button: "qualitativeAdd",
            list: "qualitativeList",
            label: "Qualitative",
            points: "qualitativePoints",
            image: "qualitativeImage",
            example: "qualitativeExample",
            photo: "qualitativeAllowPhoto",
        },
    };

    let questions = {
        objective: [],
        semi: [],
        qualitative: [],
    };

    let allowedTabs = [];
    let currentTestCode = null;
    let currentTestName = "";
    let currentTestGuidelines = "";
    let editingTest = false;
    let testType = "GRADED";

    /* ----------------------------------------------------------
       TEST TYPE: graded exam or feedback assessment
       ---------------------------------------------------------- */

    function isFeedbackTest() {
        return testType === "FEEDBACK";
    }

    function setTestType(type, locked = false) {
        testType = type === "FEEDBACK" ? "FEEDBACK" : "GRADED";

        document.querySelectorAll('input[name="testType"]').forEach((radio) => {
            radio.checked = radio.value === testType;
            radio.disabled = locked;
        });

        if ($("typeLockedNote")) $("typeLockedNote").hidden = !locked;

        $("createScreen")?.classList.toggle("feedback-mode", isFeedbackTest());
        updateExampleFieldLabels();

        if ($("createTest") && !editingTest) {
            $("createTest").textContent = isFeedbackTest() ? "Create Assessment" : "Create Test";
        }

        for (const category of Object.keys(categories)) {
            renderQuestions(category);
        }
    }

    function resetFeedbackSettings() {
        document.querySelectorAll('input[name="feedbackRelease"]').forEach((radio) => {
            radio.checked = radio.value === "IMMEDIATE";
        });
        if ($("showExamples")) $("showExamples").checked = true;
        if ($("feedbackLevel")) $("feedbackLevel").value = "";
        if ($("feedbackTone")) $("feedbackTone").value = "encouraging";
        if ($("feedbackPerQuestion")) $("feedbackPerQuestion").checked = false;
        syncPerQuestionSetting();
    }

    // Feedback after each question isn't reviewed by the teacher, so it can
    // only be turned on when feedback is shown right away.
    function syncPerQuestionSetting() {
        const box = $("feedbackPerQuestion");
        if (!box) return;
        const release = document.querySelector('input[name="feedbackRelease"]:checked');
        const immediate = !release || release.value === "IMMEDIATE";
        box.disabled = !immediate;
        if (!immediate) box.checked = false;
        box.closest("label")?.classList.toggle("is-disabled", !immediate);
        if ($("perQuestionHelp")) {
            $("perQuestionHelp").textContent = immediate
                ? "After each question, students see a short note: what went well and how to make it stronger."
                : "Only available with \"Right away\", because these notes are shown before you can review them.";
        }
    }

    function loadFeedbackSettings(test) {
        document.querySelectorAll('input[name="feedbackRelease"]').forEach((radio) => {
            radio.checked = radio.value === (test.feedbackRelease || "REVIEW");
        });
        if ($("showExamples")) $("showExamples").checked = test.showExamples !== false;
        if ($("feedbackLevel")) $("feedbackLevel").value = test.feedbackLevel || "";
        if ($("feedbackTone")) $("feedbackTone").value = test.feedbackTone || "encouraging";
        if ($("feedbackPerQuestion")) $("feedbackPerQuestion").checked = Boolean(test.feedbackPerQuestion);
        syncPerQuestionSetting();
    }

    function getFeedbackSettings() {
        const release = document.querySelector('input[name="feedbackRelease"]:checked');
        return {
            test_type: testType,
            feedback_release: release ? release.value : "REVIEW",
            show_examples: $("showExamples") ? $("showExamples").checked : true,
            feedback_level: $("feedbackLevel")?.value || "",
            feedback_tone: $("feedbackTone")?.value || "encouraging",
            feedback_per_question: Boolean($("feedbackPerQuestion")?.checked &&
                (!release || release.value === "IMMEDIATE")),
        };
    }

    const $ = (id) => document.getElementById(id);

    function getToken() {
        return sessionStorage.getItem("adminToken") || "";
    }

    /* ----------------------------------------------------------
       API
       ---------------------------------------------------------- */

    async function api(path, options = {}) {
        const token = getToken();

        if (!token) {
            throw new Error("You are not logged in. Please log in again.");
        }

        // FormData must NOT receive an application/json header.
        // The browser automatically adds the multipart boundary.
        const isFormData = options.body instanceof FormData;

        const headers = {
            ...(options.body && !isFormData
                ? { "Content-Type": "application/json" }
                : {}),
            Authorization: `Bearer ${token}`,
            ...(options.headers || {}),
        };

        const response = await fetch(`${API}${path}`, {
            ...options,
            headers,
        });

        if (response.status === 401) {
            if (typeof logoutAdmin === "function") {
                logoutAdmin(false);
            }

            if (typeof setLoginMessage === "function") {
                setLoginMessage("Your session expired. Please log in again.");
            }

            throw new Error("Your session expired. Please log in again.");
        }

        let data;

        try {
            data = await response.json();
        } catch {
            throw new Error(
                `Server returned an invalid response (${response.status}).`
            );
        }

        if (!response.ok || data.success === false) {
            throw new Error(
                data.error || `Request failed (${response.status}).`
            );
        }

        return data;
    }

    /* ----------------------------------------------------------
       MESSAGES AND BUTTONS
       ---------------------------------------------------------- */

    function showMessage(id, message, isError = false) {
        const element = $(id);
        if (!element) return;

        element.textContent = message;
        element.style.color = isError ? "#c62828" : "";
    }

    function makeButton(label, className, onClick) {
        const button = document.createElement("button");

        button.type = "button";
        button.textContent = label;

        if (className) {
            button.className = className;
        }

        button.addEventListener("click", onClick);

        return button;
    }

    /* ----------------------------------------------------------
       PDF READING MATERIALS
       ---------------------------------------------------------- */

    async function uploadReadingMaterial(code, file) {
        if (!file) return null;

        if (file.type !== "application/pdf") {
            throw new Error("Please choose a PDF file.");
        }

        if (file.size > 10 * 1024 * 1024) {
            throw new Error("PDF must be 10 MB or smaller.");
        }

        const formData = new FormData();

        // This must match pdfUpload.single("readingMaterial")
        formData.append("readingMaterial", file);

        return await api(
            `/api/tests/${encodeURIComponent(code)}/reading-material`,
            {
                method: "POST",
                body: formData,
            }
        );
    }

    async function checkReadingMaterial(code) {
        try {
            const data = await api(
                `/api/tests/${encodeURIComponent(code)}/reading-material`
            );

            return data;
        } catch (error) {
            console.error("Could not check reading material:", error);
            return {
                exists: false,
                fileName: "",
            };
        }
    }

    function resetReadingMaterialInput() {
        const input = $("readingMaterial");

        if (input) {
            input.value = "";
        }

        showMessage("readingMaterialStatus", "");
    }

    async function uploadSelectedReadingMaterial(code) {
        const input = $("readingMaterial");
        const file = input?.files?.[0];

        // No new PDF selected. Leave the existing PDF unchanged.
        if (!file) {
            return {
                uploaded: false,
                success: true,
            };
        }

        showMessage("readingMaterialStatus", "Uploading PDF...");

        try {
            const result = await uploadReadingMaterial(code, file);

            showMessage(
                "readingMaterialStatus",
                `PDF uploaded successfully: ${result.fileName || file.name}`
            );

            input.value = "";

            return {
                uploaded: true,
                success: true,
                fileName: result.fileName || file.name,
            };
        } catch (error) {
            showMessage(
                "readingMaterialStatus",
                `PDF upload failed: ${error.message}`,
                true
            );

            return {
                uploaded: false,
                success: false,
                error: error.message,
            };
        }
    }

    /* ----------------------------------------------------------
       IMAGES
       ---------------------------------------------------------- */

    function fileToDataUrl(file, maxSize = 800) {
        return new Promise((resolve, reject) => {
            if (!file.type.startsWith("image/")) {
                reject(new Error("Please choose an image file."));
                return;
            }

            const reader = new FileReader();

            reader.onerror = () => {
                reject(new Error("Could not read the image."));
            };

            reader.onload = () => {
                const img = new Image();

                img.onerror = () => {
                    reject(new Error("That file is not a valid image."));
                };

                img.onload = () => {
                    const scale = Math.min(
                        1,
                        maxSize / Math.max(img.width, img.height)
                    );

                    const canvas = document.createElement("canvas");

                    canvas.width = Math.round(img.width * scale);
                    canvas.height = Math.round(img.height * scale);

                    const ctx = canvas.getContext("2d");

                    ctx.fillStyle = "#ffffff";
                    ctx.fillRect(0, 0, canvas.width, canvas.height);

                    ctx.drawImage(
                        img,
                        0,
                        0,
                        canvas.width,
                        canvas.height
                    );

                    resolve(canvas.toDataURL("image/jpeg", 0.8));
                };

                img.src = reader.result;
            };

            reader.readAsDataURL(file);
        });
    }

    /* ----------------------------------------------------------
       QUESTIONS
       ---------------------------------------------------------- */

    function renderQuestions(category) {
        const config = categories[category];
        const list = $(config.list);

        if (!list) return;

        list.replaceChildren();

        if (questions[category].length === 0) {
            const empty = document.createElement("p");
            empty.className = "q-empty";
            empty.textContent = "No questions of this type yet.";
            list.appendChild(empty);
        }

        questions[category].forEach((question, index) => {
            const item = document.createElement("div");
            item.className = "admin-list-item q-item";

            const number = document.createElement("span");
            number.className = "q-num";
            number.textContent = String(index + 1);

            const text = document.createElement("span");
            text.className = "q-text";
            text.textContent = question.text;

            const points = document.createElement("span");
            points.className = "q-points graded-only";
            const pts = question.points || DEFAULT_POINTS;
            points.textContent = `${pts} ${pts === 1 ? "pt" : "pts"}`;

            item.append(number, text);

            if (question.image) {
                const thumb = document.createElement("img");

                thumb.src = question.image;
                thumb.alt = "Question image";
                thumb.className = "q-thumb";

                item.appendChild(thumb);
            }

            if (question.allowImageUpload) {
                const photoTag = document.createElement("span");
                photoTag.className = "q-photo-tag";
                photoTag.textContent = "📷 Photo answer";
                photoTag.title = "Students can upload a photo for this question";
                item.appendChild(photoTag);
            }

            item.appendChild(points);

            const edit = makeButton("Edit", "edit-question btn-small", () => {
                showQuestionEditor(category, question, index, item);
            });

            const remove = makeButton("Remove", "remove-question btn-small btn-danger", () => {
                if (question.id && currentTestCode && editingTest) {
                    deleteSavedQuestion(category, question, item);
                    return;
                }

                questions[category].splice(index, 1);
                renderQuestions(category);
            });

            const actions = document.createElement("span");
            actions.className = "q-actions";
            actions.append(edit, remove);

            item.appendChild(actions);
            list.appendChild(item);

            if (question.exampleAnswer) {
                const example = document.createElement("div");
                example.className = isFeedbackTest() ? "q-example" : "q-example q-answer-key";
                const label = document.createElement("b");
                label.textContent = isFeedbackTest()
                    ? "Example of a strong answer: "
                    : "Answer key (students never see it): ";
                example.append(label, document.createTextNode(question.exampleAnswer));
                list.appendChild(example);
            }
        });

        updateTestSummary();
    }

    // Graded tests call this field the answer key (the AI grades against
    // it; students never see it). Feedback assessments call it an example
    // of a strong answer (students may see it afterwards). Same column.
    function updateExampleFieldLabels() {
        const feedback = isFeedbackTest();
        document.querySelectorAll("#createScreen .example-input").forEach((input) => {
            const text = feedback ? input.dataset.feedbackPlaceholder : input.dataset.gradedPlaceholder;
            if (text) input.placeholder = text;
        });
        document.querySelectorAll("#createScreen .example-label").forEach((label) => {
            label.textContent = isFeedbackTest() ? "Example of a strong answer" : "Answer key";
        });
    }

    // The bar at the bottom of the builder: "5 questions · 60 points".
    function updateTestSummary() {
        const summary = $("testSummary");
        if (!summary) return;

        const all = Object.values(questions).flat();
        const total = all.reduce((sum, q) => sum + (Number(q.points) || DEFAULT_POINTS), 0);

        const count = `${all.length} ${all.length === 1 ? "question" : "questions"}`;

        summary.textContent = all.length === 0
            ? "No questions yet"
            : isFeedbackTest()
                ? `${count} · feedback only`
                : `${count} · ${total} points`;
    }

    function showQuestionEditor(category, question, index, item) {
        item.replaceChildren();

        const editor = document.createElement("div");
        editor.className = "question-editor";

        const questionLabel = document.createElement("label");
        questionLabel.textContent = "Question";

        const questionInput = document.createElement("textarea");
        questionInput.className = "admin-question-text";
        questionInput.rows = 4;
        questionInput.maxLength = MAX_QUESTION_LENGTH;
        questionInput.value = question.text;

        const pointsLabel = document.createElement("label");
        pointsLabel.textContent = "Points";
        pointsLabel.className = "graded-only";

        const exampleLabel = document.createElement("label");
        exampleLabel.textContent = isFeedbackTest()
            ? "Example of a strong answer (optional)"
            : "Answer key (optional, students never see it)";

        const exampleInput = document.createElement("textarea");
        exampleInput.className = "admin-question-text";
        exampleInput.rows = 3;
        exampleInput.maxLength = 2000;
        exampleInput.value = question.exampleAnswer || "";

        const photoLabel = document.createElement("label");
        photoLabel.className = "photo-toggle";
        const photoInput = document.createElement("input");
        photoInput.type = "checkbox";
        photoInput.checked = Boolean(question.allowImageUpload);
        const photoText = document.createElement("span");
        photoText.textContent = "Student can answer with a photo";
        photoLabel.append(photoInput, photoText);

        const pointsInput = document.createElement("input");
        pointsInput.type = "number";
        pointsInput.min = "1";
        pointsInput.max = String(MAX_POINTS);
        pointsInput.value = question.points || DEFAULT_POINTS;
        pointsInput.className = "graded-only";

        const save = makeButton("Save changes", "btn-primary btn-small", async () => {
            const newText = questionInput.value.trim();
            const newPoints = Number(pointsInput.value);
            const newExample = exampleInput.value.trim();

            if (!newText) {
                alert("Question text cannot be empty.");
                questionInput.focus();
                return;
            }

            if (newText.length > MAX_QUESTION_LENGTH) {
                alert(
                    `Questions can be at most ${MAX_QUESTION_LENGTH} characters.`
                );
                return;
            }

            if (
                !Number.isInteger(newPoints) ||
                newPoints < 1 ||
                newPoints > MAX_POINTS
            ) {
                alert(`Points must be between 1 and ${MAX_POINTS}.`);
                pointsInput.focus();
                return;
            }

            const updatedQuestion = {
                ...question,
                text: newText,
                points: newPoints,
                exampleAnswer: newExample,
                allowImageUpload: photoInput.checked,
            };

            if (question.id && currentTestCode && editingTest) {
                try {
                    await api(
                        `/api/tests/${encodeURIComponent(currentTestCode)}/questions/${question.id}`,
                        {
                            method: "PATCH",
                            body: JSON.stringify({
                                text: newText,
                                points: newPoints,
                                exampleAnswer: newExample,
                                allowImageUpload: photoInput.checked,
                            }),
                        }
                    );

                    questions[category][index] = updatedQuestion;
                    renderQuestions(category);
                } catch (error) {
                    alert(`Could not save question: ${error.message}`);
                }

                return;
            }

            questions[category][index] = updatedQuestion;
            renderQuestions(category);
        });

        const cancel = makeButton("Cancel", "btn-secondary btn-small", () => {
            renderQuestions(category);
        });

        editor.append(
            questionLabel,
            questionInput,
            pointsLabel,
            pointsInput,
            exampleLabel,
            exampleInput,
            photoLabel,
            save,
            cancel
        );

        item.appendChild(editor);
        questionInput.focus();
    }

    function resetQuestionExtras(category) {
        const config = categories[category];

        if ($(config.points)) {
            $(config.points).value = DEFAULT_POINTS;
        }

        if ($(config.image)) {
            $(config.image).value = "";
        }

        if ($(config.example)) {
            $(config.example).value = "";
        }

        if ($(config.photo)) {
            $(config.photo).checked = false;
        }
    }

    async function addQuestion(category) {
        const config = categories[category];
        const input = $(config.input);

        if (!input) return;

        const text = input.value.trim();

        if (!text) {
            input.focus();
            return;
        }

        if (text.length > MAX_QUESTION_LENGTH) {
            alert(`Questions can be at most ${MAX_QUESTION_LENGTH} characters.`);
            return;
        }

        const points =
            parseInt($(config.points)?.value, 10) || DEFAULT_POINTS;

        if (points < 1 || points > MAX_POINTS) {
            alert(`Points must be between 1 and ${MAX_POINTS}.`);
            return;
        }

        const file = $(config.image)?.files[0];
        let image = null;

        if (file) {
            try {
                image = await fileToDataUrl(file);
            } catch (error) {
                alert(error.message);
                return;
            }
        }

        const question = {
            text,
            points,
            image,
            exampleAnswer: $(config.example)?.value.trim() || "",
            allowImageUpload: Boolean($(config.photo)?.checked),
        };

        if (editingTest && currentTestCode) {
            await addSavedQuestion(category, question);
            return;
        }

        questions[category].push(question);

        input.value = "";
        resetQuestionExtras(category);
        renderQuestions(category);
        input.focus();
    }

    async function addSavedQuestion(category, question) {
        try {
            await api(
                `/api/tests/${encodeURIComponent(currentTestCode)}/questions`,
                {
                    method: "POST",
                    body: JSON.stringify({
                        category,
                        text: question.text,
                        points: question.points,
                        image: question.image,
                        exampleAnswer: question.exampleAnswer || "",
                        allowImageUpload: Boolean(question.allowImageUpload),
                    }),
                }
            );

            const input = $(categories[category].input);

            if (input) {
                input.value = "";
            }

            resetQuestionExtras(category);

            await loadTestForEditing(currentTestCode);
        } catch (error) {
            alert(`Could not add question: ${error.message}`);
        }
    }

    async function deleteSavedQuestion(category, question, item) {
        if (!confirm("Delete this question permanently?")) return;

        try {
            await api(
                `/api/tests/${encodeURIComponent(currentTestCode)}/questions/${question.id}`,
                {
                    method: "DELETE",
                }
            );

            questions[category] = questions[category].filter(
                (q) => q.id !== question.id
            );

            renderQuestions(category);
        } catch (error) {
            alert(`Could not delete question: ${error.message}`);
        }
    }

    function resetQuestions() {
        questions = {
            objective: [],
            semi: [],
            qualitative: [],
        };

        for (const category of Object.keys(categories)) {
            const input = $(categories[category].input);

            if (input) {
                input.value = "";
            }

            resetQuestionExtras(category);
            renderQuestions(category);
        }
    }

    /* ----------------------------------------------------------
       GRADING GUIDELINES
       ---------------------------------------------------------- */

    // The grading instructions are one plain text box. (They used to be
    // added line by line, and anything typed without pressing "Add" was lost.)
    function resetGuidelines() {
        const input = $("grading_guidelines");

        if (input) {
            input.value = "";
        }
    }

    function getGuidelinesString() {
        return ($("grading_guidelines")?.value || "")
            .trim()
            .slice(0, MAX_GUIDELINES_LENGTH);
    }

    function loadGuidelinesString(value) {
        const input = $("grading_guidelines");

        if (input) {
            input.value = String(value || "").trim();
        }
    }

    /* ----------------------------------------------------------
       TIMER
       ---------------------------------------------------------- */

    function resetTimerInputs() {
        if ($("timerEnabled")) {
            $("timerEnabled").checked = false;
        }

        if ($("timeLimit")) {
            $("timeLimit").value = "";
        }

        if ($("timerSettings")) {
            $("timerSettings").hidden = true;
        }
    }

    function getTimerSettings() {
        const enabled = $("timerEnabled")?.checked || false;
        const minutes = parseInt($("timeLimit")?.value, 10);

        if (
            enabled &&
            (!Number.isInteger(minutes) || minutes < 1 || minutes > 600)
        ) {
            return {
                error: "Enter a time limit between 1 and 600 minutes.",
            };
        }

        return {
            timer_enabled: enabled,
            time_limit_minutes: enabled ? minutes : null,
        };
    }

    /* ----------------------------------------------------------
       ALLOWED ATTEMPTS
       max_attempts is a whole number, or null for "no limit".
       ---------------------------------------------------------- */

    function resetAttemptInputs() {
        if ($("allowedAttemptsEnabled")) {
            $("allowedAttemptsEnabled").checked = false;
        }

        if ($("maxAttempts")) {
            $("maxAttempts").value = 1;
        }

        if ($("attemptSettings")) {
            $("attemptSettings").hidden = true;
        }
    }

    // Shows a saved value from the server (a number, or null for no limit)
    function showAttemptSettings(maxAttempts) {
        const hasLimit =
            maxAttempts !== null &&
            maxAttempts !== undefined &&
            Number(maxAttempts) > 0;

        if ($("allowedAttemptsEnabled")) {
            $("allowedAttemptsEnabled").checked = hasLimit;
        }

        if ($("maxAttempts")) {
            $("maxAttempts").value = hasLimit ? Number(maxAttempts) : 1;
        }

        if ($("attemptSettings")) {
            $("attemptSettings").hidden = !hasLimit;
        }
    }

    // Returns { error } if invalid, otherwise { max_attempts }
    function getAttemptSettings() {
        const enabled = $("allowedAttemptsEnabled")?.checked || false;
        const attempts = parseInt($("maxAttempts")?.value, 10);

        if (
            enabled &&
            (!Number.isInteger(attempts) ||
                attempts < 1 ||
                attempts > MAX_ATTEMPTS_LIMIT)
        ) {
            return {
                error: `Enter a number of attempts between 1 and ${MAX_ATTEMPTS_LIMIT}.`,
            };
        }

        return {
            max_attempts: enabled ? attempts : null,
        };
    }
    /* ----------------------------------------------------------
    APPROVED WEBSITES
    ---------------------------------------------------------- */

    // Display the approved websites in the admin page.
    function renderAllowedTabs() {
        const list = $("allowedTabsList");
        if (!list) return;

        list.replaceChildren();

        if (allowedTabs.length === 0) {
            const empty = document.createElement("p");
            empty.textContent = "No approved websites added.";
            list.appendChild(empty);
            return;
        }

        allowedTabs.forEach((website, index) => {
            const item = document.createElement("div");
            item.className = "admin-list-item";

            const description = document.createElement("span");
            description.textContent =
                `${website.allowed_url} — ${
                    website.match_type === "DOMAIN"
                        ? "Entire domain"
                        : "Exact URL"
                }`;

            const remove = makeButton("Remove", "remove-website btn-small btn-danger", () => {
                allowedTabs.splice(index, 1);
                renderAllowedTabs();
            });

            item.append(description, remove);
            list.appendChild(item);
        });
    }

    // Add a website when the admin clicks the button.
    function addAllowedTab() {
        const urlInput = $("allowedTabUrl");
        const matchInput = $("allowedTabMatchType");

        if (!urlInput || !matchInput) return;

        const url = urlInput.value.trim();
        const matchType = matchInput.value;

        if (!url) {
            alert("Please enter a website URL or domain.");
            urlInput.focus();
            return;
        }

        const duplicate = allowedTabs.some(
            website =>
                website.allowed_url.toLowerCase() === url.toLowerCase() &&
                website.match_type === matchType
        );

        if (duplicate) {
            alert("That website has already been added.");
            return;
        }

        allowedTabs.push({
            allowed_url: url,
            match_type: matchType
        });

        urlInput.value = "";
        renderAllowedTabs();
        urlInput.focus();
    }

    // Load saved websites when opening an existing test.
    async function loadAllowedTabs(code) {
        const data = await api(
            `/api/tests/${encodeURIComponent(code)}/allowed-tabs`
        );

        allowedTabs = data.allowedTabs || [];
        renderAllowedTabs();
    }

    // Save the current website list to the database.
    async function saveAllowedTabs(code) {
        await api(
            `/api/tests/${encodeURIComponent(code)}/allowed-tabs`,
            {
                method: "PUT",
                body: JSON.stringify({
                    allowedTabs: allowedTabs
                })
            }
        );
    }

    // Clear the list when starting a completely new test.
    function resetAllowedTabs() {
        allowedTabs = [];

        if ($("allowedTabUrl")) {
            $("allowedTabUrl").value = "";
        }

        renderAllowedTabs();
    }

    /* ----------------------------------------------------------
       CREATE TEST
       ---------------------------------------------------------- */

    function showCreatedTest(code, warning) {
        const output = $("createdTest");
        if (!output) return;

        output.replaceChildren();
        output.style.color = "";

        const box = document.createElement("div");
        box.className = "created-box";

        const title = document.createElement("p");
        title.className = "created-title";
        title.textContent = "Your test is ready. Give students this code:";

        const codeRow = document.createElement("div");
        codeRow.className = "created-code-row";

        const codeText = document.createElement("span");
        codeText.className = "created-code";
        codeText.textContent = code;

        const copy = makeButton("Copy code", "btn-secondary btn-small", async () => {
            try {
                await navigator.clipboard.writeText(code);
                copy.textContent = "Copied!";
            } catch {
                copy.textContent = "Select and copy the code";
            }
            setTimeout(() => { copy.textContent = "Copy code"; }, 2000);
        });

        codeRow.append(codeText, copy);

        const help = document.createElement("p");
        help.className = "created-help";
        help.textContent = testType === "FEEDBACK"
            ? "Students enter this code on the Assessments page. You can see results under My tests and results."
            : "Students enter this code on the Testing page. You can see results under My tests and results.";

        box.append(title, codeRow, help);

        if (warning) {
            const warn = document.createElement("p");
            warn.className = "created-warning";
            warn.textContent = warning;
            box.appendChild(warn);
        }

        output.appendChild(box);
        output.scrollIntoView({ behavior: "smooth", block: "center" });
    }

    async function createTest() {
        const button = $("createTest");
        const name = $("testName")?.value.trim() || "";

        // When editing, save the test details and upload a replacement
        // PDF only if a new PDF has been selected.
        if (editingTest) {
            await saveTestDetails();
            return;
        }

        const toPayload = (q) => ({
            text: q.text,
            points: q.points || DEFAULT_POINTS,
            image: q.image || null,
            exampleAnswer: q.exampleAnswer || "",
            allowImageUpload: Boolean(q.allowImageUpload),
        });

        const questionPayload = {
            objective: questions.objective.map(toPayload),
            semi: questions.semi.map(toPayload),
            qualitative: questions.qualitative.map(toPayload),
        };

        const totalQuestions = Object.values(questionPayload)
            .reduce((total, group) => total + group.length, 0);

        if (totalQuestions === 0) {
            alert("Please add at least one question before creating the test.");
            return;
        }

        const timer = getTimerSettings();

        if (timer.error) {
            alert(timer.error);
            return;
        }

        const attempts = getAttemptSettings();

        if (attempts.error) {
            alert(attempts.error);
            return;
        }

        if (button) {
            button.disabled = true;
        }

        showMessage("createdTest", "Creating test...");

        try {
            const data = await api("/api/tests", {
                method: "POST",
                body: JSON.stringify({
                    name,
                    questions: questionPayload,
                    grading_guidelines: getGuidelinesString(),
                    timer_enabled: timer.timer_enabled,
                    time_limit_minutes: timer.time_limit_minutes,
                    max_attempts: attempts.max_attempts,
                    ...getFeedbackSettings(),
                }),
            });
            // Save approved websites for this newly created test.
            // Feedback assessments have no website monitoring.
            let websitesSaved = true;

            if (!isFeedbackTest()) {
                try {
                    await saveAllowedTabs(data.code);
                } catch (error) {
                    websitesSaved = false;
                    console.error("Could not save approved websites:", error);
                }
            }

            // The test now exists. Upload its PDF separately.
            const pdfResult = await uploadSelectedReadingMaterial(data.code);

            showCreatedTest(data.code, !websitesSaved
                ? "Approved websites could not be saved. Open the test from My Tests to add them again."
                : !pdfResult.success
                    ? "The PDF could not be uploaded. Open the test from My Tests to try again."
                    : "");

            currentTestCode = null;
            editingTest = false;

            resetQuestions();
            resetGuidelines();
            resetTimerInputs();
            resetAttemptInputs();
            resetAllowedTabs();
            resetFeedbackSettings();

            if ($("testName")) {
                $("testName").value = "";
            }

            // Only clear the PDF input if the upload succeeded or no file
            // was selected. A failed upload remains selected for retry.
            if (pdfResult.success) {
                resetReadingMaterialInput();
            }

            if (!pdfResult.success) {
                showMessage(
                    "readingMaterialStatus",
                    `The test was created with code ${data.code}, but the PDF could not be uploaded: ${pdfResult.error}`,
                    true
                );
            }
        } catch (error) {
            showMessage("createdTest", error.message, true);
        } finally {
            if (button) {
                button.disabled = false;
            }
        }
    }

    /* ----------------------------------------------------------
       VIEW EXISTING TESTS
       ---------------------------------------------------------- */

    // The results panel opens right under the test it belongs to.
    // There is one panel (#resultsList); it moves to the clicked test.
    let resultsOpenFor = null;

    function parkResults() {
        const results = $("resultsList");
        const tests = $("myTests");
        if (results && tests && results.parentNode !== tests.parentNode) {
            tests.after(results);
        }
    }

    function closeResults() {
        const results = $("resultsList");
        if (results) results.hidden = true;
        resultsOpenFor = null;
        document.querySelectorAll("#myTests .test-card").forEach((card) => {
            card.classList.remove("results-open");
            const button = card.querySelector(".view-results");
            if (button) {
                button.textContent = "View Results";
                button.setAttribute("aria-expanded", "false");
            }
        });
    }

    function openResultsUnder(card, code) {
        const results = $("resultsList");
        if (!results) return;
        closeResults();
        card.after(results);
        results.hidden = false;
        resultsOpenFor = code;
        card.classList.add("results-open");
        const button = card.querySelector(".view-results");
        if (button) {
            button.textContent = "Hide Results";
            button.setAttribute("aria-expanded", "true");
        }
    }

    async function loadTests() {
        const container = $("myTests");

        if (!container) return;

        // Keep the results panel out of the list while it is rebuilt.
        parkResults();
        container.textContent = "Loading tests...";

        try {
            const data = await api("/api/admin/tests");

            container.replaceChildren();

            if (!data.tests || data.tests.length === 0) {
                container.textContent =
                    "You haven't created any tests yet.";
                return;
            }

            data.tests.forEach((test) => {
                const card = document.createElement("div");
                card.className = "test-card";

                const heading = document.createElement("h3");
                heading.textContent = test.name || "Untitled test";

                const details = document.createElement("p");

                details.textContent =
                    `Code: ${test.code} | Questions: ${test.questionCount} | ` +
                    `Submissions: ${test.submitted}` +
                    (test.testType === "FEEDBACK" && test.waitingForReview
                        ? ` | ${test.waitingForReview} waiting for your review`
                        : "");

                if (test.testType === "FEEDBACK") {
                    const tag = document.createElement("span");
                    tag.className = "type-tag";
                    tag.textContent = "Feedback assessment";
                    heading.appendChild(tag);
                }

                if (test.closed) {
                    card.classList.add("test-closed");
                    const tag = document.createElement("span");
                    tag.className = "type-tag closed-tag";
                    tag.textContent = "Closed";
                    tag.title = "Students can't start this test. Anyone already taking it can still finish.";
                    heading.appendChild(tag);
                }

                // Close the test after the deadline so nobody new can start it.
                const closeButton = makeButton(
                    test.closed ? "Reopen Test" : "Close Test",
                    "btn-secondary",
                    async () => {
                        const closing = !test.closed;
                        const message = closing
                            ? `Close "${test.name || test.code}" (${test.code})?\n\n` +
                              "Students won't be able to start it. Anyone taking it right now can still finish and submit. " +
                              "Results stay as they are, and you can reopen it at any time."
                            : `Reopen "${test.name || test.code}" (${test.code}) so students can start it again?`;

                        if (!confirm(message)) return;

                        closeButton.disabled = true;

                        try {
                            await api(`/api/tests/${encodeURIComponent(test.code)}`, {
                                method: "PATCH",
                                body: JSON.stringify({ closed: closing })
                            });
                            await loadTests();
                        } catch (error) {
                            alert(`Could not ${closing ? "close" : "reopen"} the test: ${error.message}`);
                            closeButton.disabled = false;
                        }
                    }
                );

                const editButton = makeButton(
                    "Edit Test",
                    "",
                    async () => {
                        await loadTestForEditing(test.code);
                    }
                );

                const resultsButton = makeButton("View Results", "btn-secondary view-results", async () => {
                    if (resultsOpenFor === test.code && !$("resultsList")?.hidden) {
                        closeResults();
                        return;
                    }

                    // Results from another test must not show under this one.
                    if ($("resultsList")) $("resultsList").textContent = "";
                    openResultsUnder(card, test.code);
                    await loadResults(test.code);
                    card.scrollIntoView({ behavior: "smooth", block: "start" });
                });
                resultsButton.setAttribute("aria-expanded", "false");
                resultsButton.setAttribute("aria-controls", "resultsList");

                const deleteButton = makeButton("Delete Test", "delete-test btn-danger", async () => {
                    const confirmed = confirm(
                        `Are you sure you want to permanently delete "${test.name}" (${test.code})?\n\n` +
                        "This will delete ALL student attempts, grades, recordings, " +
                        "proctoring events, questions, and uploaded materials.\n\n" +
                        "This cannot be undone."
                    );

                    if (!confirmed) return;

                    deleteButton.disabled = true;
                    deleteButton.textContent = "Deleting...";

                    try {
                        await api(`/api/tests/${encodeURIComponent(test.code)}`, {
                            method: "DELETE"
                        });

                        if (resultsOpenFor === test.code) {
                            parkResults();
                            closeResults();
                        }

                        alert(`Test "${test.name}" was successfully deleted.`);

                        await loadTests();

                    } catch (error) {
                        alert(`Could not delete test: ${error.message}`);
                        deleteButton.disabled = false;
                        deleteButton.textContent = "Delete Test";
                    }
                });


                card.append(
                    heading,
                    details,
                    editButton,
                    resultsButton,
                    closeButton,
                    deleteButton
                );

                container.appendChild(card);

                // Results that were open stay open under their test.
                if (resultsOpenFor === test.code && !$("resultsList")?.hidden) {
                    openResultsUnder(card, test.code);
                    loadResults(test.code);
                }
            });

            if (resultsOpenFor && !container.querySelector(".test-card.results-open")) {
                closeResults();
            }
        } catch (error) {
            container.textContent =
                `Could not load tests: ${error.message}`;
        }
    }

    /* ----------------------------------------------------------
       EDIT EXISTING TEST
       ---------------------------------------------------------- */

    async function loadTestForEditing(code) {
        try {
            const test = await api(
                `/api/tests/${encodeURIComponent(code)}/edit`
            );

            currentTestCode = test.code;
            currentTestName = test.name || "";
            currentTestGuidelines = test.gradingGuidelines || "";
            editingTest = true;
            await loadAllowedTabs(test.code);

            const mapQuestion = (q) => ({
                id: q.id,
                text: q.text,
                points: q.points || DEFAULT_POINTS,
                image: q.image || null,
                exampleAnswer: q.exampleAnswer || "",
                allowImageUpload: Boolean(q.allowImageUpload),
            });

            questions = {
                objective: (test.questions.objective || []).map(mapQuestion),
                semi: (test.questions.semi || []).map(mapQuestion),
                qualitative: (test.questions.qualitative || []).map(mapQuestion),
            };

            setTestType(test.testType, Number(test.submitted) > 0);
            loadFeedbackSettings(test);

            if ($("testName")) {
                $("testName").value = currentTestName;
            }

            loadGuidelinesString(currentTestGuidelines);

            if ($("timerEnabled")) {
                $("timerEnabled").checked = Boolean(test.timerEnabled);
            }

            if ($("timeLimit")) {
                $("timeLimit").value = test.timeLimitMinutes || "";
            }

            if ($("timerSettings")) {
                $("timerSettings").hidden = !test.timerEnabled;
            }

            // Allowed attempts (null means no limit)
            showAttemptSettings(test.maxAttempts);

            // Clear any previously selected PDF.
            resetReadingMaterialInput();

            // Check whether this test already has a PDF.
            const material = await checkReadingMaterial(test.code);

            if (material.exists) {
                showMessage(
                    "readingMaterialStatus",
                    `Current PDF: ${material.fileName}. Choose another PDF to replace it.`
                );
            } else {
                showMessage(
                    "readingMaterialStatus",
                    "No PDF is currently attached to this test."
                );
            }

            if ($("createHeading")) {
                $("createHeading").textContent = "Edit Existing Test";
            }

            $("createScreen")?.classList.add("editing");

            if ($("createTest")) {
                $("createTest").textContent = "Save Test Changes";
            }

            showMessage(
                "createdTest",
                `Editing test ${test.code}. Changes to existing questions save individually.`
            );

            showScreen("createScreen");

            $("createScreen")?.scrollIntoView({
                behavior: "smooth",
                block: "start",
            });
        } catch (error) {
            alert(`Could not open test: ${error.message}`);
        }
    }

    async function saveTestDetails() {
        if (!currentTestCode) return;

        const name = $("testName")?.value.trim() || "";
        const guidelines = getGuidelinesString();

        const timer = getTimerSettings();

        if (timer.error) {
            alert(timer.error);
            return;
        }

        const attempts = getAttemptSettings();

        if (attempts.error) {
            alert(attempts.error);
            return;
        }

        const button = $("createTest");

        if (button) {
            button.disabled = true;
        }

        try {
            await api(
                `/api/tests/${encodeURIComponent(currentTestCode)}`,
                {
                    method: "PATCH",
                    body: JSON.stringify({
                        name,
                        grading_guidelines: guidelines,
                        timer_enabled: timer.timer_enabled,
                        time_limit_minutes: timer.time_limit_minutes,
                        max_attempts: attempts.max_attempts,
                        ...getFeedbackSettings(),
                    }),
                }
            );
            if (!isFeedbackTest()) {
                await saveAllowedTabs(currentTestCode);
            }

            currentTestName = name;
            currentTestGuidelines = guidelines;

            // Upload a new PDF if one was selected.
            // If none was selected, the current PDF stays unchanged.
            const pdfResult =
                await uploadSelectedReadingMaterial(currentTestCode);

            if (pdfResult.success) {
                showMessage(
                    "createdTest",
                    "Your test changes were saved successfully!"
                );
            } else {
                showMessage(
                    "createdTest",
                    `Test details were saved, but the PDF upload failed: ${pdfResult.error}`,
                    true
                );
            }

            await loadTests();
        } catch (error) {
            alert(`Could not save test details: ${error.message}`);
        } finally {
            if (button) {
                button.disabled = false;
            }
        }
    }

    /* ----------------------------------------------------------
       RESULTS
       ---------------------------------------------------------- */
    // Fetch a recording using the admin's authorization token.
        // The always-visible line of a student's result: name, date, score.
        function resultRowSummary(submission, eventCount) {
            const line = document.createElement("summary");
            line.className = "result-summary";

            const name = document.createElement("span");
            name.className = "rs-name";
            name.textContent = submission.studentName || "Unknown student";

            const when = submission.inProgress ? submission.startedAt : submission.submittedAt;
            const whenDate = when ? new Date(when) : null;
            const date = document.createElement("span");
            date.className = "rs-date";
            date.textContent = whenDate && !Number.isNaN(whenDate.getTime())
                ? (submission.inProgress ? "Started " : "") +
                  whenDate.toLocaleString([], {
                      month: "short", day: "numeric", year: "numeric",
                      hour: "numeric", minute: "2-digit"
                  })
                : "";

            const score = document.createElement("span");
            score.className = "rs-score";
            if (submission.inProgress) {
                score.textContent = "Not submitted";
                score.classList.add("rs-muted");
            } else if (submission.gradingFailed) {
                score.textContent = "Not graded";
                score.classList.add("rs-warn");
            } else {
                score.textContent = `${submission.percent}%`;
            }

            line.append(name, date, score);

            if (eventCount > 0) {
                const flag = document.createElement("span");
                flag.className = "rs-events";
                flag.textContent = `${eventCount} monitoring ${eventCount === 1 ? "event" : "events"}`;
                line.appendChild(flag);
            }

            return line;
        }

        // Open or close every student's row at once.
        function makeExpandAllButton(container) {
            const button = makeButton("Open all", "btn-secondary btn-small expand-all", () => {
                const rows = [...container.querySelectorAll("details.result-row")];
                const open = rows.some((r) => !r.open);
                rows.forEach((r) => { r.open = open; });
                button.textContent = open ? "Close all" : "Open all";
            });
            return button;
        }

        // Download the results as a spreadsheet (CSV) for the gradebook.
        function makeCsvButton(code) {
            const button = makeButton("Download grades (CSV)", "btn-secondary btn-small csv-download", async () => {
                button.disabled = true;

                try {
                    let timeZone = "";
                    try {
                        timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
                    } catch {
                    }

                    const response = await fetch(
                        `${API}/api/tests/${encodeURIComponent(code)}/results.csv?tz=${encodeURIComponent(timeZone)}`,
                        { headers: { Authorization: `Bearer ${getToken()}` } }
                    );

                    if (!response.ok) {
                        let message = "Could not make the spreadsheet.";
                        try {
                            const data = await response.json();
                            message = data.error || message;
                        } catch {
                        }
                        throw new Error(message);
                    }

                    const url = URL.createObjectURL(await response.blob());
                    const link = document.createElement("a");
                    link.href = url;
                    link.download = `AINT-${code}-results.csv`;
                    document.body.appendChild(link);
                    link.click();
                    link.remove();
                    setTimeout(() => URL.revokeObjectURL(url), 10000);
                } catch (error) {
                    alert(error.message);
                } finally {
                    button.disabled = false;
                }
            });

            button.title = "One row per submitted attempt. Open it in Excel or Google Sheets and copy the scores into Canvas.";
            return button;
        }

        async function fetchRecording(code, recordingId, download = false) {
            const downloadQuery = download ? "?download=1" : "";

            const response = await fetch(
                `${API}/api/tests/${encodeURIComponent(code)}/recordings/${recordingId}${downloadQuery}`,
                {
                    headers: {
                        Authorization: `Bearer ${getToken()}`
                    }
                }
            );

            if (!response.ok) {
                let message = "Could not load recording.";

                try {
                    const data = await response.json();
                    message = data.error || message;
                } catch {
                }

                throw new Error(message);
            }

            return await response.blob();
        }


        // Display Play and Download buttons for one recording.
        // When a clip started. Older clips only have the upload time.
        function recordingStartTime(recording) {
            const date = new Date(recording.started_at || recording.created_at || "");
            return Number.isNaN(date.getTime()) ? null : date;
        }

        // Oldest first, and "part 2 of 3" for long answers that were split.
        function orderRecordings(list) {
            const sorted = [...list].sort((a, b) =>
                (recordingStartTime(a)?.getTime() || 0) - (recordingStartTime(b)?.getTime() || 0) ||
                a.id - b.id
            );

            const groups = new Map();
            sorted.forEach((recording) => {
                const key = `${recording.kind}|${recording.question_id ?? ""}|${recording.question_text || ""}`;
                if (!groups.has(key)) groups.set(key, []);
                groups.get(key).push(recording);
            });

            groups.forEach((clips) => {
                clips.forEach((recording, index) => {
                    recording.partLabel = clips.length > 1
                        ? `part ${index + 1} of ${clips.length}`
                        : "";
                });
            });

            return sorted;
        }

        function renderRecording(recording, code, container) {
            const item = document.createElement("div");
            item.className = "recording-item";

            const description = document.createElement("p");

            const kindLabel = {
                answer: "Answer recording",
                followup: "Follow-up recording",
            }[recording.kind] || "Recording";
            const seconds = Math.max(1, Math.round((recording.duration_ms || 0) / 1000));
            const started = recordingStartTime(recording);
            description.textContent = [
                kindLabel + (recording.partLabel ? ` (${recording.partLabel})` : ""),
                started
                    ? `recorded at ${started.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" })}`
                    : "",
                `${seconds} ${seconds === 1 ? "second" : "seconds"}`
            ].filter(Boolean).join(" · ");

            const videoContainer = document.createElement("div");

            const playButton = makeButton("Play Recording", "", async () => {
                playButton.disabled = true;
                playButton.textContent = "Loading...";

                try {
                    const blob = await fetchRecording(
                        code,
                        recording.id
                    );

                    const videoUrl = URL.createObjectURL(blob);

                    const video = document.createElement("video");
                    video.controls = true;
                    video.preload = "metadata";
                    video.src = videoUrl;
                    video.style.display = "block";
                    video.style.width = "100%";
                    video.style.maxWidth = "600px";
                    video.style.marginTop = "10px";

                    videoContainer.replaceChildren(video);

                    await video.play();

                    playButton.textContent = "Play Again";
                } catch (error) {
                    alert(`Could not play recording: ${error.message}`);
                    playButton.textContent = "Play Recording";
                } finally {
                    playButton.disabled = false;
                }
            });

            const downloadButton = makeButton("Download", "", async () => {
                downloadButton.disabled = true;

                try {
                    const blob = await fetchRecording(
                        code,
                        recording.id,
                        true
                    );

                    const url = URL.createObjectURL(blob);
                    const link = document.createElement("a");

                    link.href = url;
                    link.download =
                        `AINT-recording-${recording.id}.${blob.type.includes("mp4") ? "mp4" : "webm"}`;

                    document.body.appendChild(link);
                    link.click();
                    link.remove();

                    URL.revokeObjectURL(url);
                } catch (error) {
                    alert(`Could not download recording: ${error.message}`);
                } finally {
                    downloadButton.disabled = false;
                }
            });

            item.append(
                description,
                playButton,
                downloadButton,
                videoContainer
            );

            container.appendChild(item);
        }

        function interpretProctoringEvent(event) {
            const interpretations = {
                WINDOW_BLUR: {
                    title: "Exam window lost focus",
                    description: "The exam window lost focus. The student may have interacted with another application.",
                    severity: "review"
                },
                UNAUTHORIZED_TAB_ALREADY_OPEN: {
                    title: "Unauthorized website already open",
                    description: "This website was already open when the student started the exam.",
                    severity: "review"
                },
                TAB_HIDDEN: {
                    title: "Exam tab hidden",
                    description: "The exam tab became hidden or the student navigated away from it.",
                    severity: "review"
                },
                UNAUTHORIZED_TAB_OPENED: {
                    title: "Unauthorized tab opened",
                    description: "A browser tab was opened that was not on the approved website list.",
                    severity: "review"
                },
                UNAUTHORIZED_TAB_SWITCHED: {
                    title: "Unauthorized tab switch",
                    description: "The student switched to a browser tab that was not approved for this exam.",
                    severity: "review"
                },
                UNAUTHORIZED_WEBSITE_ACTIVE: {
                    title: "Unauthorized website active",
                    description: "The student accessed a website that was not approved for this exam.",
                    severity: "review"
                },
                FULLSCREEN_EXIT: {
                    title: "Fullscreen exited",
                    description: "The student exited the required fullscreen exam environment.",
                    severity: "review"
                },
                PAGE_RELOAD: {
                    title: "Exam page reloaded",
                    description: "The exam page was refreshed or reloaded during the attempt.",
                    severity: "review"
                },
                WINDOW_NOT_MAXIMIZED: {
                    title: "Browser not maximized",
                    description: "The browser window was not maximized.",
                    severity: "review"
                },
                CAMERA_LOST: {
                    title: "Camera connection interrupted",
                    description: "The camera connection was interrupted during the exam.",
                    severity: "technical"
                },
                MIC_LOST: {
                    title: "Microphone connection interrupted",
                    description: "The microphone connection was interrupted during the exam.",
                    severity: "technical"
                },
                CAMERA_UPLOAD_FAILED: {
                    title: "Recording upload failed",
                    description: "A camera or microphone recording could not be uploaded successfully.",
                    severity: "technical"
                },
                WINDOW_FOCUS: {
                    title: "Student returned to exam window",
                    description: "The exam window regained focus.",
                    severity: "context"
                },
                TAB_VISIBLE: {
                    title: "Student returned to exam tab",
                    description: "The exam tab became visible again.",
                    severity: "context"
                },
                WINDOW_MAXIMIZED: {
                    title: "Browser maximized",
                    description: "The browser window was maximized.",
                    severity: "context"
                }
            };

            const result = interpretations[event.event_type] || {
                title: event.event_type || "Unknown event",
                description: "An unrecognized proctoring event was recorded.",
                severity: "technical"
            };

            return {
                ...event,
                ...result
            };
        }

        // Convert a database timestamp into a JavaScript Date.
        function parseProctoringTimestamp(value) {

            if (!value) return null;

            if (value instanceof Date) {
                return Number.isNaN(value.getTime()) ? null : value;
            }

            let timestamp = String(value).trim();

            // MySQL DATETIME values often look like:
            // 2026-11-20 16:30:00
            //
            // Treat timestamps without a timezone as UTC.
            if (!/[zZ]|[+-]\d{2}:?\d{2}$/.test(timestamp)) {
                timestamp = timestamp.replace(" ", "T") + "Z";
            }

            const date = new Date(timestamp);

            return Number.isNaN(date.getTime()) ? null : date;
        }


        // Display a readable date and time.
        function formatProctoringTimestamp(value) {

            const date = parseProctoringTimestamp(value);

            if (!date) {
                return "Time unavailable";
            }

            return date.toLocaleString([], {
                dateStyle: "medium",
                timeStyle: "short"
            });
        }


        // Find a website URL inside the event.
        function getEventWebsiteUrl(event) {

            if (event.url) {
                return event.url;
            }

            const details = String(event.details || "");

            const match = details.match(/https?:\/\/[^\s]+/i);

            if (!match) return "";

            return match[0].replace(/[.,;]+$/, "");
        }


        // Convert a long URL into a readable website name.
        function getWebsiteDisplayName(url) {

            if (!url) return "";

            try {

                const parsed = new URL(url);

                const hostname = parsed.hostname.replace(/^www\./, "");

                const path = parsed.pathname.replace(/\/$/, "");

                return hostname + (path && path !== "/" ? path : "");

            } catch {

                return url;
            }
        }


        // How many times a (possibly condensed) row happened.
        function eventCount(event) {
            return Math.max(1, Number(event.repeat_count) || 1);
        }

        // "42 s", "3 min 5 s", "1 h 2 min".
        function formatDuration(ms) {
            const totalSeconds = Math.max(0, Math.round(Number(ms) / 1000));
            const h = Math.floor(totalSeconds / 3600);
            const m = Math.floor((totalSeconds % 3600) / 60);
            const sec = totalSeconds % 60;
            if (h) return `${h} h ${m} min`;
            if (m) return sec ? `${m} min ${sec} s` : `${m} min`;
            return `${sec} s`;
        }

        // Time of day with seconds, for spans within one exam.
        function formatProctoringClock(value) {
            const date = parseProctoringTimestamp(value);
            return date
                ? date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" })
                : "unknown time";
        }

        // The time line for one event: when it happened, and for condensed
        // rows how long the student was away and how many times.
        function describeEventTime(event) {
            const start = formatProctoringTimestamp(event.event_timestamp);
            const count = eventCount(event);
            const leaveTypes = ["TAB_HIDDEN", "WINDOW_BLUR", "WINDOW_NOT_MAXIMIZED"];

            if (leaveTypes.includes(event.event_type) && event.last_seen_at !== undefined) {
                const away = Number(event.away_ms) || 0;
                const parts = [start];
                if (count > 1) parts.push(`${count} times, last at ${formatProctoringClock(event.last_seen_at)}`);
                if (event.ended_at) {
                    parts.push(`back at ${formatProctoringClock(event.ended_at)}`);
                    parts.push(`${count > 1 ? "total time away" : "away for"} ${formatDuration(away)}`);
                } else {
                    parts.push(away ? `away ${formatDuration(away)} so far, no return recorded`
                                    : "no return recorded");
                }
                return parts.join(" · ");
            }

            if (count > 1 && event.last_seen_at) {
                return `${start} · ${count} times, last at ${formatProctoringClock(event.last_seen_at)}`;
            }
            return start;
        }

        // Sort events chronologically, oldest first.
        function sortProctoringEvents(events) {

            return [...events].sort((a, b) => {

                const timeA =
                    parseProctoringTimestamp(a.event_timestamp)?.getTime() || 0;

                const timeB =
                    parseProctoringTimestamp(b.event_timestamp)?.getTime() || 0;

                return timeA - timeB;
            });
        }
        // Display interpreted proctoring events for one exam attempt.
// Display a grouped, chronological proctoring report.
function renderProctoringReport(events, container) {

    const section = document.createElement("div");
    section.className = "proctoring-report";

    const heading = document.createElement("h4");
    heading.textContent = "Proctoring Event Report";

    section.appendChild(heading);

    if (!events || events.length === 0) {

        const empty = document.createElement("p");
        empty.textContent =
            "No proctoring events were recorded for this attempt.";

        section.appendChild(empty);
        container.appendChild(section);

        return;
    }

    // Sort all events chronologically.
    const sortedEvents = sortProctoringEvents(events);

    // Separate websites that were already open at exam start.
    const alreadyOpen = sortedEvents.filter(
        event => event.event_type === "UNAUTHORIZED_TAB_ALREADY_OPEN"
    );

    // Everything else happened during the exam.
    const duringExam = sortedEvents.filter(
        event => event.event_type !== "UNAUTHORIZED_TAB_ALREADY_OPEN"
    );

    // A condensed row can stand for several occurrences.
    const countOf = (list) =>
        list.reduce((total, event) => total + eventCount(event), 0);

    const reviewCount = countOf(sortedEvents.filter(
        event => event.severity === "review"
    ));

    const technicalCount = countOf(sortedEvents.filter(
        event => event.severity === "technical"
    ));

    const summary = document.createElement("div");
    summary.className = "proctoring-summary";

    summary.textContent =
        `${reviewCount} event(s) requiring review | ` +
        `${technicalCount} technical event(s) | ` +
        `${alreadyOpen.length} unauthorized website(s) already open | ` +
        `${countOf(duringExam.filter(event =>
            event.event_type === "UNAUTHORIZED_WEBSITE_ACTIVE"
        ))} unauthorized website visit(s) during exam`;

    section.appendChild(summary);


    // Create one group of events.
    function createEventGroup(title, groupEvents, emptyMessage) {

        const group = document.createElement("div");
        group.className = "proctoring-event-group";

        const groupHeading = document.createElement("h5");
        groupHeading.textContent =
            `${title} (${groupEvents.length})`;

        group.appendChild(groupHeading);

        if (groupEvents.length === 0) {

            const empty = document.createElement("p");
            empty.textContent = emptyMessage;

            group.appendChild(empty);

            section.appendChild(group);

            return;
        }

        const list = document.createElement("div");
        list.className = "proctoring-event-list";

        groupEvents.forEach((event) => {

            const item = document.createElement("div");

            item.className =
                `proctoring-event ${event.severity || "technical"}`;

            // Event title.
            const titleElement = document.createElement("strong");
            titleElement.textContent =
                (event.title || event.event_type || "Unknown event") +
                (eventCount(event) > 1 ? ` (×${eventCount(event)})` : "");

            item.appendChild(titleElement);


            // Event explanation.
            const description = document.createElement("p");

            description.textContent =
                event.description ||
                "No additional explanation is available.";

            item.appendChild(description);


            // Website name, when applicable.
            const websiteUrl = getEventWebsiteUrl(event);

            if (websiteUrl) {

                const website = document.createElement("p");

                website.className = "proctoring-website";

                const websiteName =
                    getWebsiteDisplayName(websiteUrl);

                const websiteLink = document.createElement("a");

                websiteLink.textContent = websiteName;
                websiteLink.href = websiteUrl;
                websiteLink.target = "_blank";
                websiteLink.rel = "noopener noreferrer";

                website.append("Website: ", websiteLink);

                item.appendChild(website);
            }


            // Timestamp.
            const time = document.createElement("small");

            time.className = "proctoring-time";

            time.textContent = describeEventTime(event);

            item.appendChild(time);


            // Additional event details, if available.
            if (event.details) {

                const details = document.createElement("p");

                details.className = "proctoring-details";

                // Avoid repeating an entire URL in the details.
                details.textContent = websiteUrl
                    ? "Additional details: Unauthorized website activity recorded."
                    : `Recorded details: ${event.details}`;

                item.appendChild(details);
            }

            list.appendChild(item);
        });

        group.appendChild(list);
        section.appendChild(group);
    }


    // Group 1: Websites already open before the exam.
    createEventGroup(
        "Websites Already Open When Exam Started",
        alreadyOpen,
        "No unauthorized websites were open when the exam began."
    );


    // Group 2: Activity during the exam.
    createEventGroup(
        "Activity During Exam",
        duringExam,
        "No additional activity was recorded."
    );


    // Instructor reminder.
    const disclaimer = document.createElement("p");

    disclaimer.className = "proctoring-disclaimer";

    disclaimer.textContent =
        "Proctoring events are indicators for instructor review. " +
        "They do not independently prove academic dishonesty.";

    section.appendChild(disclaimer);

    container.appendChild(section);
}

        /* ----------------------------------------------------------
           RESULTS OF A FEEDBACK ASSESSMENT
           ---------------------------------------------------------- */

        function el2(tag, className, text) {
            const node = document.createElement(tag);
            if (className) node.className = className;
            if (text !== undefined) node.textContent = text;
            return node;
        }

        function listOf(items) {
            const ul = document.createElement("ul");
            (items || []).forEach((item) => ul.appendChild(el2("li", "", item)));
            if (!ul.children.length) ul.appendChild(el2("li", "", "None"));
            return ul;
        }

        function renderClassOverview(data, container, code) {
            const box = el2("div", "class-overview");
            box.appendChild(el2("h4", "", "Class overview"));

            const overview = data.classOverview;
            const finished = data.submissions.filter((s) => !s.inProgress).length;

            if (overview) {
                const when = overview.updatedAt ? new Date(overview.updatedAt) : null;
                box.appendChild(el2(
                    "p",
                    "muted",
                    `What the AI noticed across ${overview.basedOn || finished} student(s)` +
                    (when && !Number.isNaN(when.getTime()) ? ` · updated ${when.toLocaleString()}` : "")
                ));

                const chips = el2("div", "chips");
                (overview.strengths || []).forEach((t) => chips.appendChild(el2("span", "chip good", `✓ ${t}`)));
                (overview.gaps || []).forEach((t) => chips.appendChild(el2("span", "chip", t)));
                box.appendChild(chips);
            } else {
                box.appendChild(el2(
                    "p",
                    "muted",
                    "See what most students understood and the most common gaps, across the whole class."
                ));
            }

            if (finished > 0) {
                const label = overview ? "Update class overview" : "Create class overview";
                const button = makeButton(label, "btn-secondary btn-small", async () => {
                    button.disabled = true;
                    button.textContent = "Working...";
                    try {
                        await api(`/api/tests/${encodeURIComponent(code)}/class-overview`, { method: "POST" });
                        await loadResults(code);
                    } catch (error) {
                        alert(`Could not create the class overview: ${error.message}`);
                        button.disabled = false;
                        button.textContent = label;
                    }
                });
                box.appendChild(button);
            }

            container.appendChild(box);
        }

        // A student's photo answer, loaded with the teacher's login.
        // Click it to open the full-size picture in a new tab.
        function answerPhoto(code, imageId) {
            const link = document.createElement("a");
            link.className = "answer-photo";
            link.target = "_blank";
            link.rel = "noopener";
            link.textContent = "Loading photo…";

            fetch(`${API}/api/tests/${encodeURIComponent(code)}/answer-images/${imageId}`, {
                headers: { Authorization: `Bearer ${getToken()}` },
            })
                .then((r) => (r.ok ? r.blob() : Promise.reject(new Error())))
                .then((blob) => {
                    const url = URL.createObjectURL(blob);
                    const img = document.createElement("img");
                    img.src = url;
                    img.alt = "The student's photo answer";
                    link.href = url;
                    link.replaceChildren(img);
                })
                .catch(() => {
                    link.textContent = "The photo could not be loaded.";
                });

            const box = document.createElement("div");
            box.className = "answer-photo-box";
            const label = document.createElement("strong");
            label.textContent = "Photo answer:";
            box.append(label, link);
            return box;
        }

        function renderFeedbackDetail(submission, panel, code) {
            panel.replaceChildren();
            const fb = submission.feedback || {};

            panel.appendChild(el2("h5", "", "What the student did well"));
            panel.appendChild(listOf(fb.strengths));
            panel.appendChild(el2("h5", "", "Keep working on"));
            panel.appendChild(listOf(fb.workOn));
            if (fb.nextStep) {
                panel.appendChild(el2("h5", "", "Next step"));
                panel.appendChild(el2("p", "", fb.nextStep));
            }

            (submission.questions || []).forEach((q, index) => {
                const box = el2("div", "fb-question");
                box.appendChild(el2("strong", "", `${index + 1}. ${q.question || ""}`));

                const exchanges = Array.isArray(q.exchanges) ? q.exchanges : [];
                if (!exchanges.length) {
                    box.appendChild(el2("p", "said", "Not answered."));
                }
                exchanges.forEach((e) => {
                    if (e.question && e.question.trim() !== String(q.question || "").trim()) {
                        box.appendChild(el2("p", "", `Follow-up: ${e.question}`));
                    }
                    box.appendChild(el2("p", "said", `“${e.answer || ""}”`));
                });
                if (q.imageId && code) box.appendChild(answerPhoto(code, q.imageId));

                if (q.wentWell || q.strengthen) {
                    const pair = el2("div", "fb-pair");
                    const good = el2("div", "went-well");
                    good.append(el2("strong", "", "What went well "), el2("span", "", q.wentWell || "—"));
                    const grow = el2("div", "strengthen");
                    grow.append(el2("strong", "", "To make it stronger "), el2("span", "", q.strengthen || "—"));
                    pair.append(good, grow);
                    box.appendChild(pair);
                }

                panel.appendChild(box);
            });
        }

        function renderFeedbackEditor(submission, panel, code) {
            panel.replaceChildren();
            const fb = submission.feedback || {};
            const form = el2("div", "feedback-edit");

            const area = (label, value, rows = 3) => {
                const l = el2("label", "", label);
                const t = document.createElement("textarea");
                t.className = "admin-question-text";
                t.rows = rows;
                t.value = value || "";
                form.append(l, t);
                return t;
            };

            const strengths = area("What the student did well (one point per line)", (fb.strengths || []).join("\n"));
            const workOn = area("Keep working on (one point per line)", (fb.workOn || []).join("\n"));
            const nextStep = area("Next step", fb.nextStep, 2);

            const questionInputs = (submission.questions || []).map((q, index) => {
                form.appendChild(el2("h5", "", `${index + 1}. ${q.question || ""}`));
                return {
                    wentWell: area("What went well", q.wentWell, 2),
                    strengthen: area("To make it stronger", q.strengthen, 2),
                };
            });

            const lines = (t) => t.value.split("\n").map((x) => x.trim()).filter(Boolean);

            const save = makeButton("Save feedback", "btn-primary btn-small", async () => {
                save.disabled = true;
                try {
                    await api(
                        `/api/tests/${encodeURIComponent(code)}/attempts/${submission.attemptId}/feedback`,
                        {
                            method: "PUT",
                            body: JSON.stringify({
                                strengths: lines(strengths),
                                workOn: lines(workOn),
                                nextStep: nextStep.value.trim(),
                                questions: questionInputs.map((q) => ({
                                    wentWell: q.wentWell.value.trim(),
                                    strengthen: q.strengthen.value.trim(),
                                })),
                            }),
                        }
                    );
                    await loadResults(code);
                } catch (error) {
                    alert(`Could not save feedback: ${error.message}`);
                    save.disabled = false;
                }
            });

            const cancel = makeButton("Cancel", "btn-secondary btn-small", () => {
                renderFeedbackDetail(submission, panel, code);
            });

            form.append(el2("div"), save, cancel);
            panel.appendChild(form);
            panel.hidden = false;
        }

        function renderFeedbackResults(data, container, code) {
            container.replaceChildren();

            const head = el2("div", "feedback-results-head");
            const heading = el2("h3", "", `Results: ${data.name || data.code}`);
            const tag = el2("span", "type-tag", "Feedback assessment");
            heading.appendChild(tag);
            head.appendChild(heading);

            const finished = data.submissions.filter((s) => !s.inProgress);
            const waiting = finished.filter((s) => !s.feedbackReleased && !s.gradingFailed && s.feedback);
            head.appendChild(el2(
                "p",
                "",
                `Code ${data.code} · ${finished.length} finished · ${waiting.length} waiting for your review`
            ));

            if (waiting.length > 0) {
                const releaseAll = makeButton(`Release all (${waiting.length})`, "btn-primary btn-small", async () => {
                    if (!confirm(`Let ${waiting.length} student(s) see their feedback now?`)) return;
                    releaseAll.disabled = true;
                    try {
                        await api(`/api/tests/${encodeURIComponent(code)}/release-all`, { method: "POST" });
                        await loadResults(code);
                    } catch (error) {
                        alert(`Could not release feedback: ${error.message}`);
                        releaseAll.disabled = false;
                    }
                });
                head.appendChild(releaseAll);
            }

            head.appendChild(makeCsvButton(code));
            container.appendChild(head);

            if (!data.submissions.length) {
                container.appendChild(el2("p", "", "No students have taken this assessment yet."));
                return;
            }

            renderClassOverview(data, container, code);

            data.submissions.forEach((submission) => {
                const card = el2("div", "result-card feedback-card");
                const top = el2("div", "card-top");
                top.appendChild(el2("h4", "", submission.studentName || "Unknown student"));

                let badge;
                if (submission.inProgress) badge = el2("span", "status-badge open", "Not finished");
                else if (submission.gradingFailed || !submission.feedback) badge = el2("span", "status-badge failed", "Feedback not written");
                else if (submission.feedbackReleased) badge = el2("span", "status-badge released", "Released");
                else badge = el2("span", "status-badge waiting", "Waiting for review");
                top.appendChild(badge);
                card.appendChild(top);

                const when = submission.inProgress ? submission.startedAt : submission.submittedAt;
                const date = when ? new Date(when) : null;
                card.appendChild(el2(
                    "p",
                    "result-date",
                    date && !Number.isNaN(date.getTime())
                        ? `${submission.inProgress ? "Started" : "Finished"}: ${date.toLocaleString()}`
                        : ""
                ));

                const fb = submission.feedback;
                if (submission.inProgress) {
                    card.appendChild(el2("p", "", "The student started but did not finish. Delete this attempt to let them start again."));
                } else if (submission.gradingFailed || !fb) {
                    card.appendChild(el2("p", "", "The AI could not write feedback. The answers were saved."));
                } else {
                    const line = el2("p", "feedback-line");
                    if (fb.strengths && fb.strengths[0]) {
                        line.append(el2("span", "good", "Did well: "), document.createTextNode(fb.strengths[0] + " "));
                    }
                    if (fb.workOn && fb.workOn[0]) {
                        line.append(el2("span", "grow", "Work on: "), document.createTextNode(fb.workOn[0]));
                    }
                    card.appendChild(line);
                }

                const panel = el2("div", "feedback-detail");
                panel.hidden = true;

                const hasAttempt = submission.attemptId !== null && submission.attemptId !== undefined;
                const base = hasAttempt
                    ? `/api/tests/${encodeURIComponent(code)}/attempts/${submission.attemptId}`
                    : "";

                if (!submission.inProgress && hasAttempt) {
                    if (fb && !submission.gradingFailed) {
                        const releaseLabel = submission.feedbackReleased ? "Hide from student" : "Release to student";
                        const release = makeButton(
                            releaseLabel,
                            submission.feedbackReleased ? "btn-secondary" : "btn-primary",
                            async () => {
                                release.disabled = true;
                                try {
                                    await api(`${base}/release`, {
                                        method: "POST",
                                        body: JSON.stringify({ released: !submission.feedbackReleased }),
                                    });
                                    await loadResults(code);
                                } catch (error) {
                                    alert(`Could not change this: ${error.message}`);
                                    release.disabled = false;
                                }
                            }
                        );
                        card.appendChild(release);

                        card.appendChild(makeButton("Edit feedback", "btn-secondary", () => {
                            renderFeedbackEditor(submission, panel, code);
                        }));
                    }

                    const regenLabel = submission.gradingFailed || !fb ? "Write feedback now" : "Regenerate feedback";
                    const regen = makeButton(regenLabel, submission.gradingFailed || !fb ? "btn-primary" : "btn-secondary", async () => {
                        if (fb && !submission.gradingFailed &&
                            !confirm(`Write new feedback for ${submission.studentName}?\n\nThe AI's new feedback will replace the current feedback, including any edits you made.`)) {
                            return;
                        }
                        regen.disabled = true;
                        regen.textContent = "Writing...";
                        try {
                            await api(`${base}/regrade`, { method: "POST" });
                            await loadResults(code);
                        } catch (error) {
                            alert(`Could not write feedback: ${error.message}`);
                            regen.disabled = false;
                            regen.textContent = regenLabel;
                        }
                    });
                    card.appendChild(regen);

                    const view = makeButton("View answers", "btn-secondary", () => {
                        if (panel.hidden || panel.querySelector(".feedback-edit")) {
                            renderFeedbackDetail(submission, panel, code);
                            panel.hidden = false;
                            view.textContent = "Hide answers";
                        } else {
                            panel.hidden = true;
                            view.textContent = "View answers";
                        }
                    });
                    card.appendChild(view);
                }

                if (hasAttempt) {
                    const del = makeButton("Delete Attempt", "delete-attempt-button", async () => {
                        if (!confirm(`Permanently delete ${submission.studentName}'s attempt?\n\nThis deletes their answers and feedback. This cannot be undone.`)) return;
                        del.disabled = true;
                        try {
                            await api(base, { method: "DELETE" });
                            await loadResults(code);
                        } catch (error) {
                            alert(`Could not delete attempt: ${error.message}`);
                            del.disabled = false;
                        }
                    });
                    card.appendChild(del);
                }

                card.appendChild(panel);
                container.appendChild(card);
            });
        }

        async function loadResults(code) {
            const container = $("resultsList");
        
            if (!container) return;

            // Rows the teacher had open stay open after a reload (e.g. Regrade).
            const openAttempts = new Set(
                [...container.querySelectorAll("details.result-row[open]")]
                    .map((row) => row.dataset.attempt)
            );
        
            container.textContent = "Loading results...";
        
            try {
                // Load the scores.
                const data = await api(
                    `/api/tests/${encodeURIComponent(code)}/results`
                );

                // Feedback assessments have no scores, recordings or proctoring.
                if (data.testType === "FEEDBACK") {
                    renderFeedbackResults(data, container, code);
                    return;
                }
        
                // Load recording information.
                // The video files themselves are loaded only when Play is clicked.
                let recordings = [];
                let recordingError = "";
        
                try {
                    const recordingData = await api(
                        `/api/tests/${encodeURIComponent(code)}/recordings`
                    );
        
                    recordings = recordingData.recordings || [];
                } catch (error) {
                    recordingError = error.message;
                }
        
                container.replaceChildren();
        
                const heading = document.createElement("h3");
                heading.textContent = `Results: ${data.name || data.code}`;
        
                container.append(heading, makeCsvButton(code), makeExpandAllButton(container));
        
                if (recordingError) {
                    const warning = document.createElement("p");
                    warning.textContent =
                        `Could not load recordings: ${recordingError}`;
                    warning.style.color = "#c62828";
        
                    container.appendChild(warning);
                }
        
                if (!data.submissions.length) {
                    const empty = document.createElement("p");
                    empty.textContent = "No student submissions yet.";
        
                    container.appendChild(empty);
                    return;
                }
        
                // Group recordings by exam attempt.
                const recordingsByAttempt = new Map();
        
                recordings.forEach((recording) => {
                    const attemptId = Number(recording.attempt_id);
        
                    if (!Number.isInteger(attemptId)) return;
        
                    if (!recordingsByAttempt.has(attemptId)) {
                        recordingsByAttempt.set(attemptId, []);
                    }
        
                    recordingsByAttempt.get(attemptId).push(recording);
                });
        
                // Keep track of recordings connected to a submission.
                const matchedRecordingIds = new Set();
        
                data.submissions.forEach((submission) => {
                    // One short row per student (name, date and score).
                    // Clicking it opens the answers, recordings and buttons.
                    const row = document.createElement("details");
                    row.className = "result-card result-row";
                    row.dataset.attempt = String(submission.attemptId ?? "");
                    row.open = row.dataset.attempt !== "" && openAttempts.has(row.dataset.attempt);

                    const card = document.createElement("div");
                    card.className = "result-body";

                    const date = document.createElement("p");

                    const submittedDate = submission.submittedAt
                        ? new Date(submission.submittedAt)
                        : null;

                    const startedDate = submission.startedAt
                        ? new Date(submission.startedAt)
                        : null;

                    if (submission.inProgress) {
                        date.textContent =
                            startedDate && !Number.isNaN(startedDate.getTime())
                                ? `Started: ${startedDate.toLocaleString()} (not submitted)`
                                : "Started, not submitted";
                    } else {
                        date.textContent =
                            submittedDate && !Number.isNaN(submittedDate.getTime())
                                ? `Submitted: ${submittedDate.toLocaleString()}`
                                : "Submission date unavailable";
                    }

                    date.className = "result-date";
        
                    const score = document.createElement("p");
        
                    score.textContent = submission.inProgress
                        ? "Not submitted. The exam is still running, or the student left or was disconnected. " +
                          "Delete this attempt to let the student start again."
                        : submission.gradingFailed
                            ? "Grading failed; answers were saved."
                            : `Score: ${submission.percent}%`;
        
                    const summary = document.createElement("p");
                    summary.textContent = submission.summary || "";

                    const eventCount = (data.proctoringEvents || []).filter(
                        (event) =>
                            submission.attemptId !== null &&
                            submission.attemptId !== undefined &&
                            Number(event.attempt_id) === Number(submission.attemptId)
                    ).length;

                    row.appendChild(resultRowSummary(submission, eventCount));
                    row.appendChild(card);

                    if (submission.inProgress || submission.gradingFailed) {
                        card.append(score);
                    }
                    if (submission.summary) {
                        card.append(summary);
                    }

                    // Regrade button: grade the saved answers again with the AI.
                    if (!submission.inProgress &&
                        submission.attemptId !== null &&
                        submission.attemptId !== undefined) {

                        const regradeLabel = submission.gradingFailed ? "Grade Now" : "Regrade";
                        const regradeButton = makeButton(
                            regradeLabel,
                            submission.gradingFailed
                                ? "regrade-button btn-primary"
                                : "regrade-button btn-secondary",
                            async () => {
                                if (!submission.gradingFailed) {
                                    const confirmed = confirm(
                                        `Grade ${submission.studentName}'s answers again?\n\n` +
                                        "The AI will use the current grading guidelines. " +
                                        "The new score and feedback will replace the current ones."
                                    );
                                    if (!confirmed) return;
                                }

                                regradeButton.disabled = true;
                                regradeButton.textContent = "Grading...";

                                try {
                                    await api(
                                        `/api/tests/${encodeURIComponent(code)}/attempts/${submission.attemptId}/regrade`,
                                        { method: "POST" }
                                    );

                                    await loadResults(code);
                                } catch (error) {
                                    alert(`Could not grade this attempt: ${error.message}`);

                                    regradeButton.disabled = false;
                                    regradeButton.textContent = regradeLabel;
                                }
                            }
                        );

                        card.appendChild(regradeButton);
                    }

                    // Delete button for this specific student attempt.
                    if (submission.attemptId !== null &&
                        submission.attemptId !== undefined) {

                        const deleteButton = makeButton(
                            "Delete Attempt",
                            "delete-attempt-button",
                            async () => {
                                const confirmed = confirm(
                                    `Permanently delete ${submission.studentName}'s attempt?\n\n` +
                                    "This will delete the score, answers, recordings, " +
                                    "and proctoring events for this attempt.\n\n" +
                                    "This cannot be undone."
                                );

                                if (!confirmed) return;

                                deleteButton.disabled = true;
                                deleteButton.textContent = "Deleting...";

                                try {
                                    await api(
                                        `/api/tests/${encodeURIComponent(code)}/attempts/${submission.attemptId}`,
                                        { method: "DELETE" }
                                    );

                                    alert("Student attempt deleted successfully.");

                                    // Reload the results without the deleted attempt.
                                    await loadResults(code);

                                } catch (error) {
                                    alert(`Could not delete attempt: ${error.message}`);

                                    deleteButton.disabled = false;
                                    deleteButton.textContent = "Delete Attempt";
                                }
                            }
                        );

                        card.appendChild(deleteButton);
                    }

                    
                    // Show only events belonging to this exact exam attempt.

                    const attemptEvents = (data.proctoringEvents || [])
                        .filter(
                            event =>
                                submission.attemptId !== null &&
                                submission.attemptId !== undefined &&
                                Number(event.attempt_id) === Number(submission.attemptId)
                        )
                        .map(interpretProctoringEvent);
                
                    renderProctoringReport(attemptEvents, card);
                

                    // Find recordings for this exact attempt.
                    const studentRecordings = orderRecordings(
                        submission.attemptId
                            ? recordingsByAttempt.get(Number(submission.attemptId)) || []
                            : []
                    );

                    // Which question section each shown recording went into.
                    const sectionByRecording = new Map();
                    const itemByRecording = new Map();
        
                    // Show each question and its matching recordings.
                    (submission.questions || []).forEach((q, index) => {
                        const questionSection = document.createElement("div");
                        questionSection.className = "result-question";
        
                        const question = document.createElement("p");
        
                        question.textContent =
                            `${index + 1}. ${q.question || ""}` +
                            (q.score !== undefined
                                ? ` — ${q.score}/${q.maxPoints || DEFAULT_POINTS}`
                                : "") +
                            (q.feedback ? ` | ${q.feedback}` : "");
        

                            questionSection.appendChild(question);


                            // ==========================================
                            // DISPLAY STUDENT'S WRITTEN RESPONSES
                            // ==========================================
                            const exchanges = Array.isArray(q.exchanges)
                                ? q.exchanges
                                : [];

                            if (exchanges.length > 0) {
                                const answersHeading = document.createElement("strong");
                                answersHeading.textContent = "Student's answers:";

                                questionSection.appendChild(answersHeading);

                                exchanges.forEach((exchange) => {
                                    const responseBlock = document.createElement("div");
                                    responseBlock.className = "student-response";

                                    // Only display a prompt if it is a follow-up question.
                                    if (
                                        exchange.question &&
                                        exchange.question.trim() !== q.question.trim()
                                    ) {
                                        const prompt = document.createElement("p");
                                        prompt.textContent = `Follow-up: ${exchange.question}`;
                                        responseBlock.appendChild(prompt);
                                    }

                                    const answer = document.createElement("p");
                                    answer.textContent =
                                        `Student answer: ${exchange.answer || "No answer recorded."}`;

                                    responseBlock.appendChild(answer);
                                    questionSection.appendChild(responseBlock);
                                });
                            } else {
                                const noAnswer = document.createElement("p");
                                noAnswer.textContent = "No written response recorded.";
                                questionSection.appendChild(noAnswer);
                            }

                            if (q.imageId) {
                                questionSection.appendChild(answerPhoto(code, q.imageId));
                            }

                            
                            // Match the recording to the question text.
                            const normalize = (value) =>
                                String(value || "").trim().toLowerCase();
                            
                        const questionRecordings = studentRecordings.filter(
                            (recording) =>
                                q.id !== undefined && q.id !== null &&
                                recording.question_id !== null &&
                                recording.question_id !== undefined
                                    ? Number(recording.question_id) === Number(q.id)
                                    : normalize(recording.question_text) ===
                                      normalize(q.question)
                        );
        
                        if (questionRecordings.length > 0) {
                            const recordingHeading = document.createElement("strong");
                            recordingHeading.textContent = "Question recordings:";
        
                            questionSection.appendChild(recordingHeading);
        
                            questionRecordings.forEach((recording) => {
                                matchedRecordingIds.add(recording.id);
                                sectionByRecording.set(recording.id, questionSection);
        
                                renderRecording(
                                    recording,
                                    code,
                                    questionSection
                                );
                                itemByRecording.set(recording.id, questionSection.lastElementChild);
                            });
                        }
        
                        card.appendChild(questionSection);
                    });
        
                    // A follow-up clip that couldn't be matched by question
                    // (for example it was saved with only the follow-up's
                    // wording) goes under the question answered just before it.
                    let previousSection = null;
                    let previousItem = null;
                    studentRecordings.forEach((recording) => {
                        if (sectionByRecording.has(recording.id)) {
                            previousSection = sectionByRecording.get(recording.id);
                            previousItem = itemByRecording.get(recording.id) || null;
                        } else if (recording.kind === "followup" && previousSection) {
                            renderRecording(recording, code, previousSection);
                            const item = previousSection.lastElementChild;
                            // Keep the clips in the order they were recorded.
                            if (previousItem && previousItem !== item) previousItem.after(item);
                            previousItem = item;
                            matchedRecordingIds.add(recording.id);
                            sectionByRecording.set(recording.id, previousSection);
                            itemByRecording.set(recording.id, item);
                        }
                    });

                    // Recordings already shown under their question aren't
                    // repeated; only any others for this attempt are listed here.
                    const otherRecordings = studentRecordings.filter(
                        (recording) => !matchedRecordingIds.has(recording.id)
                    );
                    studentRecordings.forEach((recording) => matchedRecordingIds.add(recording.id));

                    if (studentRecordings.length === 0) {
                        const recordingsHeading = document.createElement("h4");
                        recordingsHeading.textContent = "Recordings";
                        const empty = document.createElement("p");
                        empty.textContent =
                            "No recordings found for this attempt.";
                        card.append(recordingsHeading, empty);
                    } else if (otherRecordings.length > 0) {
                        const recordingsHeading = document.createElement("h4");
                        recordingsHeading.textContent = "Other recordings from this attempt";
                        card.appendChild(recordingsHeading);
                        otherRecordings.forEach((recording) => {
                            renderRecording(
                                recording,
                                code,
                                card
                            );
                        });
                    }
        
                    container.appendChild(row);
                });
        
                // Show recordings that could not be matched to a score.
                const unmatchedRecordings = recordings.filter(
                    (recording) => !matchedRecordingIds.has(recording.id)
                );
        
                if (unmatchedRecordings.length > 0) {
                    const unmatchedSection = document.createElement("div");
        
                    const unmatchedHeading = document.createElement("h3");
                    unmatchedHeading.textContent =
                        "Other Recordings (Not Matched to a Submission)";
        
                    unmatchedSection.appendChild(unmatchedHeading);
        
                    unmatchedRecordings.forEach((recording) => {
                        const label = document.createElement("p");
        
                        label.textContent =
                            `${recording.student_name || "Unknown student"} — ` +
                            `Attempt ${recording.attempt_id}`;
        
                        unmatchedSection.appendChild(label);
        
                        renderRecording(
                            recording,
                            code,
                            unmatchedSection
                        );
                    });
        
                    container.appendChild(unmatchedSection);
                }
        
            } catch (error) {
                container.textContent =
                    `Could not load results: ${error.message}`;
            }
        }
    /* ----------------------------------------------------------
       NAVIGATION
       ---------------------------------------------------------- */

    function showScreen(screenId) {
        const screens = [
            "adminMenu",
            "createScreen",
            "testsScreen",
        ];

        screens.forEach((id) => {
            const screen = $(id);

            if (screen) {
                screen.hidden = id !== screenId;
            }
        });
    }

    function startNewTest() {
        currentTestCode = null;
        currentTestName = "";
        currentTestGuidelines = "";
        editingTest = false;

        resetQuestions();
        resetGuidelines();
        resetTimerInputs();
        resetAttemptInputs();
        resetReadingMaterialInput();
        resetAllowedTabs();
        resetFeedbackSettings();

        if ($("testName")) {
            $("testName").value = "";
        }

        if ($("createHeading")) {
            $("createHeading").textContent = "Create a New Test";
        }

        setTestType("GRADED");

        showMessage("createdTest", "");

        $("createScreen")?.classList.remove("editing");
        showScreen("createScreen");
    }

    /* ----------------------------------------------------------
       INITIALIZE
       ---------------------------------------------------------- */

    function initialize() {
        const onAdminPage =
            $("createScreen") ||
            $("testsScreen") ||
            $("createTest") ||
            $("myTests");

        if (!onAdminPage) return;

        for (const config of Object.values(categories)) {
            if ($(config.input)) {
                $(config.input).maxLength = MAX_QUESTION_LENGTH;
            }

            if ($(config.points)) {
                $(config.points).min = 1;
                $(config.points).max = MAX_POINTS;
            }
        }

        if ($("maxAttempts")) {
            $("maxAttempts").min = 1;
            $("maxAttempts").max = MAX_ATTEMPTS_LIMIT;
        }

        // Feedback after each question depends on "Right away".
        document.querySelectorAll('input[name="feedbackRelease"]').forEach((radio) => {
            radio.addEventListener("change", syncPerQuestionSetting);
        });
        syncPerQuestionSetting();

        // Graded exam or feedback assessment.
        document.querySelectorAll('input[name="testType"]').forEach((radio) => {
            radio.addEventListener("change", () => {
                if (radio.checked) setTestType(radio.value);
            });
        });

        // Add-question buttons.
        for (const [category, config] of Object.entries(categories)) {
            $(config.button)?.addEventListener("click", () => {
                addQuestion(category);
            });
        }

        // Timer.
        $("timerEnabled")?.addEventListener("change", (event) => {
            if ($("timerSettings")) {
                $("timerSettings").hidden = !event.target.checked;
            }
        });

        // Allowed attempts.
        $("allowedAttemptsEnabled")?.addEventListener("change", (event) => {
            if ($("attemptSettings")) {
                $("attemptSettings").hidden = !event.target.checked;
            }
        });
        // Approved websites.
        $("addAllowedTabButton")?.addEventListener(
            "click",
            addAllowedTab
        );

        $("allowedTabUrl")?.addEventListener("keydown", (event) => {
            if (event.key === "Enter") {
                event.preventDefault();
                addAllowedTab();
            }
        });

        renderAllowedTabs();

        // Create or save test.
        $("createTest")?.addEventListener("click", createTest);

        // Clear questions and guidelines.
        document.querySelector(".clearQuestion")?.addEventListener(
            "click",
            () => {
                if (!confirm(
                    "Clear all questions and grading instructions on this page?"
                )) {
                    return;
                }

                resetQuestions();
                resetGuidelines();
            }
        );

        // Navigation.
        $("menuCreateButton")?.addEventListener(
            "click",
            startNewTest
        );

        $("menuViewButton")?.addEventListener(
            "click",
            async () => {
                showScreen("testsScreen");
                // Start with every test's results closed.
                parkResults();
                closeResults();
                await loadTests();
            }
        );

        $("createBackButton")?.addEventListener(
            "click",
            async () => {
                if (editingTest) {
                    editingTest = false;
                    currentTestCode = null;
                    currentTestName = "";
                    currentTestGuidelines = "";

                    if ($("createHeading")) {
                        $("createHeading").textContent =
                            "Create a New Test";
                    }

                    if ($("createTest")) {
                        $("createTest").textContent = "Create Test";
                    }

                    resetQuestions();
                    resetGuidelines();
                    resetTimerInputs();
                    resetAttemptInputs();
                    resetReadingMaterialInput();

                    if ($("testName")) {
                        $("testName").value = "";
                    }

                    showMessage("createdTest", "");
                    $("createScreen")?.classList.remove("editing");

                    showScreen("testsScreen");
                    await loadTests();
                } else {
                    showScreen("adminMenu");
                }
            }
        );

        $("testsBackButton")?.addEventListener("click", () => {
            showScreen("adminMenu");
        });

        // Show the empty lists and the question total.
        for (const category of Object.keys(categories)) {
            renderQuestions(category);
        }

        // Load tests on a stand-alone My Tests page.
        if ($("myTests") && !$("menuViewButton")) {
            loadTests();
        }
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initialize);
    } else {
        initialize();
    }
    // ==========================================
    // ADMIN: AI AND DATABASE SETTINGS
    // ==========================================

    const menuSettingsButton = document.getElementById("menuSettingsButton");

    if (menuSettingsButton) {
        menuSettingsButton.addEventListener("click", () => {
            window.location.href = "ai-settings.html";
        });
    }

    const menuSchoolSettingsButton =
        document.getElementById("menuSchoolSettingsButton");

    if (menuSchoolSettingsButton) {
        menuSchoolSettingsButton.addEventListener("click", () => {
            window.location.href = "school-settings.html";
        });
    }

    // Optional functions for debugging from the browser console.
    window.AINTAdminTests = {
        loadTests,
        loadTestForEditing,
        getGuidelinesString,
        uploadReadingMaterial,
        checkReadingMaterial,
    };
})();