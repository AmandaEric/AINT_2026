
/*
 * ai-settings.js
 * Handles the school's AI Provider Settings page.
 *
 * Responsibilities:
 * - Load saved AI settings
 * - Select a primary AI provider
 * - Select an optional backup provider
 * - Test an AI connection
 * - Save AI settings to the AINT backend
 *
 * This file does NOT generate AI questions.
 * That responsibility stays in aiProvider.js.
 */

// ==========================================
// CONFIGURATION
// ==========================================

// Use the local backend during development.
// On hosted installations, use the server hosting this page.
const BACKEND_URL =
    location.hostname === "127.0.0.1" || location.hostname === "localhost"
        ? "http://localhost:3000"
        : "";

const AI_SETTINGS_API = `${BACKEND_URL}/api/ai-settings`;
const EMAIL_SETTINGS_API = `${BACKEND_URL}/api/email-settings`;

// ==========================================
// GET HTML ELEMENTS
// ==========================================

const apiKeyInput = document.getElementById("apiKey");
const backupApiKeyInput = document.getElementById("backupApiKey");
const modelInput = document.getElementById("model");
const backupModelInput = document.getElementById("backupModel");

const backupProviderSelect =
    document.getElementById("backupProvider");

const testConnectionButton =
    document.getElementById("testConnection");

const saveSettingsButton =
    document.getElementById("saveSettings");

const connectionStatus =
    document.getElementById("connectionStatus");

// ==========================================
// DATABASE SETTINGS ELEMENTS
// ==========================================

const DATABASE_SETTINGS_API =
    `${BACKEND_URL}/api/database-settings`;

const schoolNameInput =
    document.getElementById("schoolName");

const databaseTypeSelect =
    document.getElementById("databaseType");

const databaseHostInput =
    document.getElementById("databaseHost");

const databasePortInput =
    document.getElementById("databasePort");

const databaseNameInput =
    document.getElementById("databaseName");

const databaseUserInput =
    document.getElementById("databaseUser");

const databasePasswordInput =
    document.getElementById("databasePassword");

const testDatabaseButton =
    document.getElementById("testDatabaseConnection");

const saveDatabaseButton =
    document.getElementById("saveDatabaseSettings");

const databaseStatus =
    document.getElementById("databaseStatus");

let databaseHasSavedPassword = false;

const emailSenderNameInput = document.getElementById("emailSenderName");
const emailSenderAddressInput = document.getElementById("emailSenderAddress");
const emailSmtpHostInput = document.getElementById("emailSmtpHost");
const emailSmtpPortInput = document.getElementById("emailSmtpPort");
const emailSecuritySelect = document.getElementById("emailSecurity");
const emailSmtpUsernameInput = document.getElementById("emailSmtpUsername");
const emailSmtpPasswordInput = document.getElementById("emailSmtpPassword");
const testEmailButton = document.getElementById("testEmailConnection");
const saveEmailButton = document.getElementById("saveEmailSettings");
const emailStatus = document.getElementById("emailStatus");

// ==========================================
// GET SELECTED PRIMARY PROVIDER
// ==========================================

function getSelectedProvider() {

    const selectedProvider =
        document.querySelector('input[name="provider"]:checked');

    return selectedProvider ? selectedProvider.value : "";
}

function redirectToAdminLogin() {
    sessionStorage.setItem("adminReturnTo", "ai-settings.html");
    window.location.replace("admin.html");
}

function redirectToSetup() {
    window.location.replace("setup.html");
}

async function aiSettingsFetch(path = "", options = {}, apiBase = AI_SETTINGS_API) {

    const token = sessionStorage.getItem("adminToken");
    const setupToken = sessionStorage.getItem("setupToken");

    if (!token) {
        redirectToAdminLogin();
        throw new Error("Administrator login required.");
    }

    if (!setupToken) {
        redirectToSetup();
        throw new Error("School setup code required.");
    }

    const response = await fetch(`${apiBase}${path}`, {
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
        try { message = (await response.clone().json()).error || ""; } catch { }

        // The setup session expired: go back to the setup code screen.
        if (/setup/i.test(message)) {
            sessionStorage.removeItem("setupToken");
            redirectToSetup();
            throw new Error("Setup session expired. Enter the setup code again.");
        }

        // The administrator's session expired.
        sessionStorage.removeItem("adminToken");
        sessionStorage.removeItem("adminEmail");

        redirectToAdminLogin();

        throw new Error("Your session expired. Please log in again.");
    }

    return response;
}

// ==========================================
// UPDATE CONNECTION STATUS
// ==========================================

function updateStatus(message, success = null) {

    connectionStatus.textContent = message;

    if (success === true) {
        connectionStatus.style.color = "#2e7d32";
    } else if (success === false) {
        connectionStatus.style.color = "#c62828";
    } else {
        connectionStatus.style.color = "#64716f";
    }
}

// ==========================================
// LOAD SAVED AI SETTINGS
// ==========================================

async function loadAISettings() {

    try {

        updateStatus("Loading AI settings...");

        const response = await aiSettingsFetch();
        if (!response.ok) {
            throw new Error("Could not load AI settings.");
        }

        const settings = await response.json();

        // Select the saved primary provider.
        if (settings.provider) {

            const providerRadio = document.querySelector(
                `input[name="provider"][value="${settings.provider}"]`
            );

            if (providerRadio) {
                providerRadio.checked = true;
            }
        }

        // Load the saved AI model.
        if (settings.model) {
            modelInput.value = settings.model;
        }

        // Load the backup model.
        if (backupModelInput) {
            backupModelInput.value = settings.backupModel || "";
        }

        // Load the backup provider.
        if (settings.backupProvider) {
            backupProviderSelect.value =
                settings.backupProvider;
        }

        // Never retrieve or display saved API keys.
        apiKeyInput.value = "";
        backupApiKeyInput.value = "";

        updateStatus(
            settings.provider
                ? "Saved AI settings loaded. Enter a new API key only if you want to replace it."
                : "No AI provider has been configured yet."
        );

    } catch (error) {

        console.error("AI settings error:", error);

        updateStatus(
            "Unable to load AI settings. Check your AINT server.",
            false
        );
    }
}

// ==========================================
// VALIDATE SETTINGS
// ==========================================

function validateAISettings() {

    const provider = getSelectedProvider();
    const model = modelInput.value.trim();
    const backupProvider = backupProviderSelect.value;

    if (!provider) {
        updateStatus("Please select an AI provider.", false);
        return false;
    }

    if (!model) {
        updateStatus("Please enter an AI model.", false);
        return false;
    }

    if (backupProvider && !(backupModelInput?.value.trim())) {
        updateStatus("Please enter a model for the backup provider.", false);
        return false;
    }

    if (provider === backupProvider) {
        updateStatus(
            "Your backup provider must be different from your primary provider.",
            false
        );
        return false;
    }

    return true;
}

// ==========================================
// TEST AI CONNECTION
// ==========================================

async function testAIConnection() {

    if (!validateAISettings()) {
        return;
    }

    const provider = getSelectedProvider();
    const apiKey = apiKeyInput.value.trim();
    const model = modelInput.value.trim();
    const backupProvider = backupProviderSelect.value;
    const backupApiKey = backupApiKeyInput.value.trim();
    const backupModel = backupModelInput ? backupModelInput.value.trim() : "";

    try {

        testConnectionButton.disabled = true;

        updateStatus("Testing AI connection...");

        const response = await aiSettingsFetch("/test", {
            method: "POST",
        
            body: JSON.stringify({
                provider,
                apiKey,
                model,
                backupProvider,
                backupModel,
                backupApiKey
            })
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(
                result.error || result.message || "AI connection test failed."
            );
        }

        updateStatus(
            result.message || "AI connection successful!",
            true
        );

    } catch (error) {

        console.error("AI connection test error:", error);

        updateStatus(
            error.message || "Unable to connect to the AI provider.",
            false
        );

    } finally {

        testConnectionButton.disabled = false;
    }
}

// ==========================================
// SAVE AI SETTINGS
// ==========================================

async function saveAISettings() {

    if (!validateAISettings()) {
        return;
    }

    const provider = getSelectedProvider();
    const apiKey = apiKeyInput.value.trim();
    const model = modelInput.value.trim();
    const backupProvider = backupProviderSelect.value;
    const backupApiKey = backupApiKeyInput.value.trim();
    const backupModel = backupModelInput ? backupModelInput.value.trim() : "";

    try {

        saveSettingsButton.disabled = true;

        updateStatus("Saving AI settings...");
        const response = await aiSettingsFetch("", {
            method: "POST",
        
            body: JSON.stringify({
                provider,
                apiKey,
                model,
                backupProvider,
                backupModel,
                backupApiKey
            })
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(
                result.error || result.message || "Could not save AI settings."
            );
        }

        // Clear the API key from the page after saving.
        apiKeyInput.value = "";
        backupApiKeyInput.value = "";

        updateStatus(
            result.message || "AI settings saved successfully!",
            true
        );

    } catch (error) {

        console.error("Save AI settings error:", error);

        updateStatus(
            error.message || "Unable to save AI settings.",
            false
        );

    } finally {

        saveSettingsButton.disabled = false;
    }
}

// ==========================================
// DATABASE SETTINGS REQUEST
// ==========================================

async function databaseSettingsFetch(path = "", options = {}) {

    const token = sessionStorage.getItem("adminToken");

    if (!token) {
        throw new Error("Please log in as an administrator first.");
    }

    return fetch(`${DATABASE_SETTINGS_API}${path}`, {
        ...options,

        headers: {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + token,
            ...(options.headers || {})
        }
    });
}


// ==========================================
// UPDATE DATABASE STATUS
// ==========================================

function updateDatabaseStatus(message, success = null) {

    databaseStatus.textContent = message;

    if (success === true) {
        databaseStatus.style.color = "#2e7d32";
    } else if (success === false) {
        databaseStatus.style.color = "#c62828";
    } else {
        databaseStatus.style.color = "#64716f";
    }
}


// ==========================================
// VALIDATE DATABASE SETTINGS
// ==========================================

function validateDatabaseSettings() {

    if (!schoolNameInput.value.trim()) {
        updateDatabaseStatus("Please enter your college name.", false);
        return false;
    }

    if (!databaseHostInput.value.trim()) {
        updateDatabaseStatus("Please enter your database host.", false);
        return false;
    }

    if (!databaseNameInput.value.trim()) {
        updateDatabaseStatus("Please enter your database name.", false);
        return false;
    }

    if (!databaseUserInput.value.trim()) {
        updateDatabaseStatus("Please enter your database username.", false);
        return false;
    }

    if (!databasePasswordInput.value.trim() &&
        !databaseHasSavedPassword) {

        updateDatabaseStatus("Please enter your database password.", false);
        return false;
    }

    return true;
}


// ==========================================
// LOAD SAVED DATABASE SETTINGS
// ==========================================

async function loadDatabaseSettings() {

    try {

        updateDatabaseStatus("Loading database settings...");

        const response = await databaseSettingsFetch();

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.error || "Could not load database settings.");
        }

        if (!result.configured) {
            updateDatabaseStatus("No database has been configured yet.");
            return;
        }

        schoolNameInput.value = result.schoolName || "";
        databaseTypeSelect.value = result.databaseType || "mysql";
        databaseHostInput.value = result.databaseHost || "";
        databasePortInput.value = result.databasePort || 3306;
        databaseNameInput.value = result.databaseName || "";
        databaseUserInput.value = result.databaseUser || "";

        // Never retrieve the saved database password.
        databasePasswordInput.value = "";

        databaseHasSavedPassword = result.hasPassword === true;

        updateDatabaseStatus(
            "Saved database settings loaded. Your password is protected.",
            true
        );

    } catch (error) {

        console.error("Database settings error:", error);

        updateDatabaseStatus(
            error.message || "Unable to load database settings.",
            false
        );
    }
}


// ==========================================
// TEST DATABASE CONNECTION
// ==========================================

async function testDatabaseConnection() {

    if (!validateDatabaseSettings()) {
        return;
    }

    try {

        testDatabaseButton.disabled = true;

        updateDatabaseStatus("Testing database connection...");

        const response = await databaseSettingsFetch("/test", {
            method: "POST",

            body: JSON.stringify({
                databaseType: databaseTypeSelect.value,
                databaseHost: databaseHostInput.value.trim(),
                databasePort: Number(databasePortInput.value),
                databaseName: databaseNameInput.value.trim(),
                databaseUser: databaseUserInput.value.trim(),
                databasePassword: databasePasswordInput.value
            })
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.error || "Database connection failed.");
        }

        updateDatabaseStatus(
            result.message || "Database connection successful!",
            true
        );

    } catch (error) {

        console.error("Database connection error:", error);

        updateDatabaseStatus(
            error.message || "Unable to connect to the database.",
            false
        );

    } finally {

        testDatabaseButton.disabled = false;
    }
}


// ==========================================
// SAVE DATABASE SETTINGS
// ==========================================

async function saveDatabaseSettings() {

    if (!validateDatabaseSettings()) {
        return;
    }

    try {

        saveDatabaseButton.disabled = true;

        updateDatabaseStatus("Saving database settings...");

        const response = await databaseSettingsFetch("", {
            method: "POST",

            body: JSON.stringify({
                schoolName: schoolNameInput.value.trim(),
                databaseType: databaseTypeSelect.value,
                databaseHost: databaseHostInput.value.trim(),
                databasePort: Number(databasePortInput.value),
                databaseName: databaseNameInput.value.trim(),
                databaseUser: databaseUserInput.value.trim(),
                databasePassword: databasePasswordInput.value
            })
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.error || "Could not save database settings.");
        }

        databasePasswordInput.value = "";
        databaseHasSavedPassword = true;

        updateDatabaseStatus(
            result.message || "Database settings saved successfully!",
            true
        );

    } catch (error) {

        console.error("Save database settings error:", error);

        updateDatabaseStatus(
            error.message || "Unable to save database settings.",
            false
        );

    } finally {

        saveDatabaseButton.disabled = false;
    }
}


// ==========================================

// ==========================================
// SCHOOL EMAIL SETTINGS
// ==========================================

function updateEmailStatus(message, success = null) {
    emailStatus.textContent = message;
    emailStatus.style.color =
        success === true ? "#2e7d32" :
        success === false ? "#c62828" : "#64716f";
}

function getEmailSettings() {
    return {
        senderName: emailSenderNameInput.value.trim(),
        senderAddress: emailSenderAddressInput.value.trim(),
        host: emailSmtpHostInput.value.trim(),
        port: Number(emailSmtpPortInput.value),
        security: emailSecuritySelect.value,
        username: emailSmtpUsernameInput.value.trim(),
        password: emailSmtpPasswordInput.value
    };
}

async function loadEmailSettings() {
    try {
        const response = await aiSettingsFetch("", {}, EMAIL_SETTINGS_API);
        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.error || "Unable to load email settings.");
        }

        emailSenderNameInput.value = result.senderName || "";
        emailSenderAddressInput.value = result.senderAddress || "";
        emailSmtpHostInput.value = result.host || "";
        emailSmtpPortInput.value = result.port || 587;
        emailSecuritySelect.value = result.security || "starttls";
        emailSmtpUsernameInput.value = result.username || "";
        emailSmtpPasswordInput.value = "";

        updateEmailStatus(
            result.configured
                ? "Saved email settings loaded. Leave the password blank to keep the saved password."
                : "No school email settings saved yet."
        );
    } catch (error) {
        console.error("Load email settings error:", error);
        updateEmailStatus(error.message, false);
    }
}

async function saveEmailSettings() {
    saveEmailButton.disabled = true;
    try {
        const response = await aiSettingsFetch(
            "",
            { method: "POST", body: JSON.stringify(getEmailSettings()) },
            EMAIL_SETTINGS_API
        );
        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.error || "Unable to save email settings.");
        }

        emailSmtpPasswordInput.value = "";
        updateEmailStatus(result.message || "Email settings saved successfully!", true);
    } catch (error) {
        console.error("Save email settings error:", error);
        updateEmailStatus(error.message, false);
    } finally {
        saveEmailButton.disabled = false;
    }
}

async function testEmailConnection() {
    testEmailButton.disabled = true;
    try {
        const response = await aiSettingsFetch(
            "/test",
            { method: "POST", body: JSON.stringify(getEmailSettings()) },
            EMAIL_SETTINGS_API
        );
        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.error || "Email connection test failed.");
        }

        updateEmailStatus(
            result.message || "Test email sent successfully. Check your administrator inbox.",
            true
        );
    } catch (error) {
        console.error("Test email error:", error);
        updateEmailStatus(error.message, false);
    } finally {
        testEmailButton.disabled = false;
    }
}

// CONNECT BUTTONS
// ==========================================

testConnectionButton.addEventListener(
    "click",
    testAIConnection
);

saveSettingsButton.addEventListener(
    "click",
    saveAISettings
);
testDatabaseButton.addEventListener(
    "click",
    testDatabaseConnection
);

saveDatabaseButton.addEventListener(
    "click",
    saveDatabaseSettings
);

testEmailButton.addEventListener("click", testEmailConnection);
saveEmailButton.addEventListener("click", saveEmailSettings);
// ==========================================
// STARTUP
// ==========================================

document.addEventListener("DOMContentLoaded", () => {

    // Require an administrator login before loading settings.
    if (!sessionStorage.getItem("adminToken")) {
        redirectToAdminLogin();
        return;
    }

    loadAISettings();

    loadDatabaseSettings();

    loadEmailSettings();

});