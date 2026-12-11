// ==========================================
// SCHOOL SETTINGS
// ==========================================

const BACKEND_URL =
    location.hostname === "127.0.0.1" || location.hostname === "localhost"
        ? "http://localhost:3000"
        : "";

const SCHOOL_SETTINGS_API = `${BACKEND_URL}/api/school-settings`;
const EMAIL_SETTINGS_API = `${BACKEND_URL}/api/email-settings`;

const domainsInput = document.getElementById("allowedAdminDomains");
const saveButton = document.getElementById("saveSchoolSettings");
const statusMessage = document.getElementById("settingsStatus");

const senderNameInput = document.getElementById("senderName");
const senderAddressInput = document.getElementById("senderAddress");
const smtpHostInput = document.getElementById("smtpHost");
const smtpPortInput = document.getElementById("smtpPort");
const smtpSecurityInput = document.getElementById("smtpSecurity");
const smtpUsernameInput = document.getElementById("smtpUsername");
const smtpPasswordInput = document.getElementById("smtpPassword");

const saveEmailButton = document.getElementById("saveEmailSettings");
const testEmailButton = document.getElementById("testEmailSettings");
const emailStatus = document.getElementById("emailSettingsStatus");
const passwordStatus = document.getElementById("smtpPasswordStatus");

let smtpPasswordAlreadySaved = false;

function redirectToAdminLogin() {
    sessionStorage.setItem("adminReturnTo", "school-settings.html");
    window.location.replace("admin.html");
}

async function settingsFetch(url, options = {}) {
    const token = sessionStorage.getItem("adminToken");
    const setupToken = sessionStorage.getItem("setupToken");

    if (!token) {
        redirectToAdminLogin();
        throw new Error("Administrator login required.");
    }

    if (!setupToken) {
        window.location.replace("setup.html");
        throw new Error("School setup code required.");
    }

    const response = await fetch(url, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + token,
            "X-Setup-Token": setupToken,
            ...(options.headers || {})
        }
    });

    if (response.status === 401) {
        let message = "";

        try {
            message = (await response.clone().json()).error || "";
        } catch {}

        if (/setup/i.test(message)) {
            sessionStorage.removeItem("setupToken");
            window.location.replace("setup.html");
            throw new Error("Setup session expired. Enter the setup code again.");
        }

        sessionStorage.removeItem("adminToken");
        sessionStorage.removeItem("adminEmail");
        redirectToAdminLogin();
        throw new Error("Your session expired. Please log in again.");
    }

    return response;
}

function showStatus(element, message, success = null) {
    element.textContent = message;

    if (success === true) {
        element.style.color = "#2e7d32";
    } else if (success === false) {
        element.style.color = "#c62828";
    } else {
        element.style.color = "#64716f";
    }
}

async function readResponse(response, fallbackMessage) {
    let data = {};

    try {
        data = await response.json();
    } catch {}

    if (!response.ok) {
        throw new Error(data.error || fallbackMessage);
    }

    return data;
}

// ==========================================
// SCHOOL ADMINISTRATOR DOMAIN SETTINGS
// ==========================================

async function loadSchoolSettings() {
    try {
        const response = await settingsFetch(SCHOOL_SETTINGS_API);
        const data = await readResponse(
            response,
            "Could not load school settings."
        );

        domainsInput.value = data.allowedAdminDomains || "";
        showStatus(statusMessage, "School settings loaded.", true);
    } catch (error) {
        showStatus(statusMessage, error.message, false);
    }
}

async function saveSchoolSettings() {
    saveButton.disabled = true;
    showStatus(statusMessage, "Saving school settings...");

    try {
        const response = await settingsFetch(SCHOOL_SETTINGS_API, {
            method: "POST",
            body: JSON.stringify({
                allowedAdminDomains: domainsInput.value
            })
        });

        const data = await readResponse(
            response,
            "Could not save school settings."
        );

        domainsInput.value = data.allowedAdminDomains || "";
        showStatus(
            statusMessage,
            data.message || "School settings saved.",
            true
        );
    } catch (error) {
        showStatus(statusMessage, error.message, false);
    } finally {
        saveButton.disabled = false;
    }
}

// ==========================================
// SCHOOL SMTP EMAIL SETTINGS
// ==========================================

function getEmailSettings() {
    return {
        senderName: senderNameInput.value.trim(),
        senderAddress: senderAddressInput.value.trim(),
        host: smtpHostInput.value.trim(),
        port: smtpPortInput.value,
        security: smtpSecurityInput.value,
        username: smtpUsernameInput.value.trim(),
        password: smtpPasswordInput.value
    };
}

async function loadEmailSettings() {
    try {
        const response = await settingsFetch(EMAIL_SETTINGS_API);
        const data = await readResponse(
            response,
            "Could not load email settings."
        );

        senderNameInput.value = data.senderName || "";
        senderAddressInput.value = data.senderAddress || "";
        smtpHostInput.value = data.host || "";
        smtpPortInput.value = data.port || 587;
        smtpSecurityInput.value = data.security || "starttls";
        smtpUsernameInput.value = data.username || "";

        smtpPasswordAlreadySaved = data.hasPassword === true;

        passwordStatus.textContent = smtpPasswordAlreadySaved
            ? "An SMTP password is already saved. Leave the password field blank to keep it."
            : "No SMTP password has been saved yet.";

        showStatus(emailStatus, "Email settings loaded.", true);
    } catch (error) {
        showStatus(emailStatus, error.message, false);
    }
}

async function saveEmailSettings() {
    saveEmailButton.disabled = true;
    testEmailButton.disabled = true;

    showStatus(emailStatus, "Saving email settings...");

    try {
        const response = await settingsFetch(EMAIL_SETTINGS_API, {
            method: "POST",
            body: JSON.stringify(getEmailSettings())
        });

        const data = await readResponse(
            response,
            "Could not save email settings."
        );

        smtpPasswordAlreadySaved =
            smtpPasswordInput.value.length > 0 || smtpPasswordAlreadySaved;

        smtpPasswordInput.value = "";

        passwordStatus.textContent = smtpPasswordAlreadySaved
            ? "An SMTP password is saved securely. Leave the password field blank to keep it."
            : "No SMTP password has been saved yet.";

        showStatus(
            emailStatus,
            data.message || "Email settings saved.",
            true
        );
    } catch (error) {
        showStatus(emailStatus, error.message, false);
        throw error;
    } finally {
        saveEmailButton.disabled = false;
        testEmailButton.disabled = false;
    }
}

async function testEmailSettings() {
    saveEmailButton.disabled = true;
    testEmailButton.disabled = true;

    showStatus(emailStatus, "Saving settings and testing SMTP connection...");

    try {
        // Save first so the test uses the latest settings.
        const saveResponse = await settingsFetch(EMAIL_SETTINGS_API, {
            method: "POST",
            body: JSON.stringify(getEmailSettings())
        });

        const saveData = await readResponse(
            saveResponse,
            "Could not save email settings."
        );

        smtpPasswordAlreadySaved =
            smtpPasswordInput.value.length > 0 || smtpPasswordAlreadySaved;

        smtpPasswordInput.value = "";

        passwordStatus.textContent = smtpPasswordAlreadySaved
            ? "An SMTP password is saved securely. Leave the password field blank to keep it."
            : "No SMTP password has been saved yet.";

        showStatus(
            emailStatus,
            "Settings saved. Checking SMTP connection and sending test email..."
        );

        // The backend uses the saved password if this field is blank.
        const testResponse = await settingsFetch(
            `${EMAIL_SETTINGS_API}/test`,
            {
                method: "POST",
                body: JSON.stringify(getEmailSettings())
            }
        );

        const testData = await readResponse(
            testResponse,
            "SMTP test failed."
        );

        showStatus(
            emailStatus,
            testData.message || "Test email sent successfully.",
            true
        );
    } catch (error) {
        showStatus(emailStatus, error.message, false);
    } finally {
        saveEmailButton.disabled = false;
        testEmailButton.disabled = false;
    }
}

saveButton.addEventListener("click", saveSchoolSettings);
saveEmailButton.addEventListener("click", saveEmailSettings);
testEmailButton.addEventListener("click", testEmailSettings);

loadSchoolSettings();
loadEmailSettings();
