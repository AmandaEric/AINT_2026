/*
 * ============================================================
 * admin-login.js - ADMIN LOGIN
 * Email + password login (with an emailed code to create or reset the
 * password), the saved login token, adminFetch()
 * (fetch with the token attached), screen switching, and logout.
 * ============================================================
 */

// ==========================================
// ADMIN: LOGIN (email + password)
// ==========================================

// The login token lives in sessionStorage, so it is
// forgotten when the tab is closed
const admin = {
    token: sessionStorage.getItem("adminToken"),
    email: sessionStorage.getItem("adminEmail"),
    pendingEmail: null,
    // Only while switching from an old login code to a password
    oldCode: null
};


function setLoginMessage(text) {
    if (el.loginMessage) {
        el.loginMessage.textContent = text;
    }
}


// After login there are three screens, and only one shows at a time:
//   "menu"   = choose: create a new test OR view/edit an existing one
//   "create" = enter test name + questions
//   "tests"  = my tests, with results and editing
function showAdminScreen(name) {

    if (el.adminMenu) {
        el.adminMenu.hidden = name !== "menu";
    }

    if (el.createScreen) {
        el.createScreen.hidden = name !== "create";
    }

    if (el.testsScreen) {
        el.testsScreen.hidden = name !== "tests";
    }
}


// Show the admin page OR the login screen
function showAdminPanel(loggedIn) {

    if (el.adminLogin) {
        el.adminLogin.hidden = loggedIn;
    }

    if (el.adminPanel) {
        el.adminPanel.hidden = !loggedIn;
    }

    if (loggedIn) {

        if (el.adminEmailLabel) {
            el.adminEmailLabel.textContent = admin.email;
        }

        // Always land on the menu first
            showAdminScreen("menu");
    }
}


// Empty the results and edit areas
function clearTestViews() {

    if (el.resultsList) {
        el.resultsList.innerHTML = "";
    }

    if (el.editView) {
        el.editView.innerHTML = "";
        el.editView.dataset.code = "";
    }
}


// Show one login step: "email", "password" or "setPassword"
function showLoginStep(step) {

    if (el.loginStepEmail) {
        el.loginStepEmail.hidden = step !== "email";
    }

    if (el.loginStepPassword) {
        el.loginStepPassword.hidden = step !== "password";
    }

    if (el.loginStepSetPassword) {
        el.loginStepSetPassword.hidden = step !== "setPassword";
    }

    const focus = { email: el.loginEmail, password: el.loginPassword }[step];
    if (focus) focus.focus();
}


// fetch() for admin-only routes: adds the login token
async function adminFetch(path, options) {

    options = options || {};

    const response = await fetch(
        `${BACKEND_URL}${path}`,
        {

            method: options.method || "GET",

            headers: {
                "Content-Type": "application/json",
                "Authorization": "Bearer " + admin.token
            },

            body: options.body

        }
    );

    // Logged out or session expired
    if (response.status === 401) {

        logoutAdmin(false);

        setLoginMessage("Your session expired. Please log in again.");

        throw new Error("Your session expired. Please log in again.");
    }

    return response;
}


// Step 1: is this a returning teacher (ask for the password) or a new
// one (the server emails a code so they can create a password)?
async function requestLoginCode() {

    const email =
        el.loginEmail
            ? el.loginEmail.value.trim().toLowerCase()
            : "";

    if (email === "") {
        setLoginMessage("Enter your email address.");
        return;
    }

    if (el.sendCodeButton) {
        el.sendCodeButton.disabled = true;
    }

    setLoginMessage("Checking...");

    try {

        const data = await postLogin("/api/admin/request-code", { email: email });

        admin.pendingEmail = email;

        if (el.loginSentTo) {
            el.loginSentTo.textContent = email;
        }

        if (data.status === "existing") {
            showLoginStep("password");
            setLoginMessage("");
        } else {
            showSetPasswordStep("signup");
            setLoginMessage(data.message || "We emailed you a code.");
        }

    } catch (error) {
        showLoginError("REQUEST CODE ERROR", error);
    }

    if (el.sendCodeButton) {
        el.sendCodeButton.disabled = false;
    }
}


// Step 2: log in with the password
async function verifyLoginCode() {

    const password = el.loginPassword ? el.loginPassword.value : "";

    if (password === "") {
        setLoginMessage("Enter your password.");
        return;
    }

    if (el.verifyCodeButton) {
        el.verifyCodeButton.disabled = true;
    }

    try {

        const data = await postLogin("/api/admin/verify", {
            email: admin.pendingEmail,
            password: password
        });

        if (data.mustSetPassword) {
            // Logged in with an old permanent login code: choose a password now.
            saveLogin(data);
            admin.oldCode = password;
            showSetPasswordStep("upgrade");
            setLoginMessage("");
        } else {
            finishLogin(data);
        }

    } catch (error) {
        showLoginError("VERIFY ERROR", error);
    }

    if (el.loginPassword) {
        el.loginPassword.value = "";
    }

    if (el.verifyCodeButton) {
        el.verifyCodeButton.disabled = false;
    }
}


// "Forgot password?" (mode "reset") and "Email me a new code" (the
// current mode): email a one-time code
async function requestPasswordReset(mode) {

    if (el.forgotPasswordButton) {
        el.forgotPasswordButton.disabled = true;
    }

    try {

        // A new teacher gets a fresh sign-up code; everyone else a reset code.
        const data = mode === "signup"
            ? await postLogin("/api/admin/request-code", { email: admin.pendingEmail })
            : await postLogin("/api/admin/forgot-password", { email: admin.pendingEmail });

        showSetPasswordStep(mode);
        setLoginMessage(data.message || "We emailed you a code.");

    } catch (error) {
        showLoginError("FORGOT PASSWORD ERROR", error);
    }

    if (el.forgotPasswordButton) {
        el.forgotPasswordButton.disabled = false;
    }
}


// Save the new password: with the emailed code, or (after logging in
// with an old login code) with that old code.
async function saveNewPassword() {

    const mode = el.loginStepSetPassword ? el.loginStepSetPassword.dataset.mode : "";
    const code = el.emailCode ? el.emailCode.value.trim() : "";
    const password = el.newPassword ? el.newPassword.value : "";
    const again = el.confirmPassword ? el.confirmPassword.value : "";

    if (mode !== "upgrade" && code === "") {
        setLoginMessage("Enter the code from your email.");
        return;
    }

    if (password.length < 8) {
        setLoginMessage("Your password needs at least 8 characters.");
        return;
    }

    if (password !== again) {
        setLoginMessage("The two passwords don't match.");
        return;
    }

    if (el.savePasswordButton) {
        el.savePasswordButton.disabled = true;
    }

    try {

        if (mode === "upgrade") {

            const response = await adminFetch("/api/admin/change-password", {
                method: "POST",
                body: JSON.stringify({ currentPassword: admin.oldCode, newPassword: password })
            });

            const data = await response.json().catch(function () { return {}; });

            if (!response.ok) {
                throw new Error(data.error || `Server responded with ${response.status}`);
            }

            admin.oldCode = null;
            finishLogin({ token: admin.token, email: admin.email });

        } else {

            const data = await postLogin("/api/admin/set-password", {
                email: admin.pendingEmail,
                code: code,
                password: password
            });

            finishLogin(data);
        }

    } catch (error) {
        showLoginError("SET PASSWORD ERROR", error);
    }

    if (el.savePasswordButton) {
        el.savePasswordButton.disabled = false;
    }
}


// POST to a login route; returns the reply, or throws its error message
async function postLogin(path, body) {

    const response = await fetch(`${BACKEND_URL}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
    });

    const data = await response.json().catch(function () { return {}; });

    if (!response.ok) {
        throw new Error(data.error || `Server responded with ${response.status}`);
    }

    return data;
}


function showLoginError(label, error) {

    console.error(label + ":", error);

    setLoginMessage(
        error instanceof TypeError
            ? "Could not reach the server. Make sure the backend is running."
            : error.message
    );
}


// Show the "set a password" step for a new teacher ("signup"), a
// forgotten password ("reset"), or an old login code ("upgrade").
function showSetPasswordStep(mode) {

    if (el.loginStepSetPassword) {
        el.loginStepSetPassword.dataset.mode = mode;
    }

    if (el.setPasswordIntro) {
        el.setPasswordIntro.textContent =
            mode === "upgrade"
                ? "AINT now uses passwords. Choose your own password to replace your login code."
                : mode === "signup"
                    ? "Welcome! Enter the code we emailed you and create your password."
                    : "Enter the code we emailed you and choose a new password.";
    }

    if (el.emailCodeField) {
        el.emailCodeField.hidden = mode === "upgrade";
    }

    if (el.setPasswordLinks) {
        el.setPasswordLinks.hidden = mode === "upgrade";
    }

    for (const input of [el.emailCode, el.newPassword, el.confirmPassword]) {
        if (input) input.value = "";
    }

    showLoginStep("setPassword");

    const first = mode === "upgrade" ? el.newPassword : el.emailCode;
    if (first) first.focus();
}


function saveLogin(data) {

    admin.token = data.token;
    admin.email = data.email;

    sessionStorage.setItem("adminToken", admin.token);
    sessionStorage.setItem("adminEmail", admin.email);
}


// Logged in: go back to the settings page that asked for a login, or open the admin page
function finishLogin(data) {

    saveLogin(data);
    setLoginMessage("");

    const returnTo = sessionStorage.getItem("adminReturnTo");

    if (returnTo === "ai-settings.html" ||
        returnTo === "school-settings.html") {
        sessionStorage.removeItem("adminReturnTo");
        window.location.replace(returnTo);
        return;
    }

    showAdminPanel(true);
}


function logoutAdmin(tellServer) {

    // Invalidate the token on the server too
    if (tellServer && admin.token) {

        fetch(
            `${BACKEND_URL}/api/admin/logout`,
            {
                method: "POST",
                headers: {
                    "Authorization": "Bearer " + admin.token
                }
            }
        ).catch(function () {});

    }

    admin.token = null;
    admin.email = null;
    admin.pendingEmail = null;
    admin.oldCode = null;

    sessionStorage.removeItem("adminToken");
    sessionStorage.removeItem("adminEmail");

    // Clear anything private from the screen
    if (el.myTests) {
        el.myTests.innerHTML = "";
    }

    clearTestViews();

    if (el.createdTest) {
        el.createdTest.innerHTML = "";
    }

    if (el.loginEmail) {
        el.loginEmail.value = "";
    }

    showLoginStep("email");

    showAdminPanel(false);
}


// ------------------------------------------
// BUTTONS
// ------------------------------------------

on(el.sendCodeButton, "click", requestLoginCode);

on(el.verifyCodeButton, "click", verifyLoginCode);

on(el.forgotPasswordButton, "click", function () {
    requestPasswordReset("reset");
});

on(el.resendCodeButton, "click", function () {
    const mode = el.loginStepSetPassword ? el.loginStepSetPassword.dataset.mode : "";
    requestPasswordReset(mode === "signup" ? "signup" : "reset");
});

on(el.savePasswordButton, "click", saveNewPassword);

function backToEmail() {
    setLoginMessage("");
    showLoginStep("email");
}

on(el.backToEmailButton, "click", backToEmail);

on(el.setPasswordBackButton, "click", backToEmail);

on(el.logoutButton, "click", function () {
    logoutAdmin(true);
});

// Enter key submits each step
on(el.loginEmail, "keydown", function (event) {
    if (event.key === "Enter") {
        requestLoginCode();
    }
});

on(el.loginPassword, "keydown", function (event) {
    if (event.key === "Enter") {
        verifyLoginCode();
    }
});

for (const input of [el.emailCode, el.newPassword, el.confirmPassword]) {
    on(input, "keydown", function (event) {
        if (event.key === "Enter") {
            saveNewPassword();
        }
    });
}

function initAdminPage() {
    if (!el.adminLogin || !el.adminPanel) return;

    showLoginStep("email");
    showAdminPanel(Boolean(admin.token));
}