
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

const AI_SETTINGS_API = "http://localhost:3000/api/ai-settings";

// ==========================================
// GET HTML ELEMENTS
// ==========================================

const apiKeyInput = document.getElementById("apiKey");
const modelInput = document.getElementById("model");

const backupProviderSelect =
    document.getElementById("backupProvider");

const testConnectionButton =
    document.getElementById("testConnection");

const saveSettingsButton =
    document.getElementById("saveSettings");

const connectionStatus =
    document.getElementById("connectionStatus");

// ==========================================
// GET SELECTED PRIMARY PROVIDER
// ==========================================

function getSelectedProvider() {

    const selectedProvider =
        document.querySelector('input[name="provider"]:checked');

    return selectedProvider ? selectedProvider.value : "";
}
async function aiSettingsFetch(path, options = {}) {

    const token = sessionStorage.getItem("adminToken");

    if (!token) {
        throw new Error("Please log in as an administrator first.");
    }

    return fetch(`${AI_SETTINGS_API}${path}`, {
        method: options.method || "GET",

        headers: {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + token
        },

        body: options.body
    });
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

        const response = await fetch(AI_SETTINGS_API);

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

        // Load the backup provider.
        if (settings.backupProvider) {
            backupProviderSelect.value =
                settings.backupProvider;
        }

        // Never retrieve or display the saved API key.
        apiKeyInput.value = "";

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

    try {

        testConnectionButton.disabled = true;

        updateStatus("Testing AI connection...");

        const response = await fetch(
            `${AI_SETTINGS_API}/test`,
            {
                method: "POST",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({
                    provider,
                    apiKey,
                    model
                })
            }
        );

        const result = await response.json();

        if (!response.ok) {
            throw new Error(
                result.message || "AI connection test failed."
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

    try {

        saveSettingsButton.disabled = true;

        updateStatus("Saving AI settings...");

        const response = await fetch(
            AI_SETTINGS_API,
            {
                method: "POST",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({
                    provider,
                    apiKey,
                    model,
                    backupProvider
                })
            }
        );

        const result = await response.json();

        if (!response.ok) {
            throw new Error(
                result.message || "Could not save AI settings."
            );
        }

        // Clear the API key from the page after saving.
        apiKeyInput.value = "";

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

// ==========================================
// STARTUP
// ==========================================

document.addEventListener("DOMContentLoaded", () => {

    loadAISettings();

});
