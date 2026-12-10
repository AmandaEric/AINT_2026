// ==========================================
// SCHOOL SETTINGS
// ==========================================

const BACKEND_URL =
    location.hostname === "127.0.0.1" || location.hostname === "localhost"
        ? "http://localhost:3000"
        : "";

const SCHOOL_SETTINGS_API = `${BACKEND_URL}/api/school-settings`;

const domainsInput = document.getElementById("allowedAdminDomains");
const saveButton = document.getElementById("saveSchoolSettings");
const statusMessage = document.getElementById("settingsStatus");

function redirectToAdminLogin() {
    sessionStorage.setItem("adminReturnTo", "school-settings.html");
    window.location.replace("admin.html");
}

async function schoolSettingsFetch(options = {}) {
    const token = sessionStorage.getItem("adminToken");
    const setupToken = sessionStorage.getItem("setupToken");

    if (!token) { redirectToAdminLogin(); throw new Error("Administrator login required."); }
    if (!setupToken) { window.location.replace("setup.html"); throw new Error("School setup code required."); }

    const response = await fetch(SCHOOL_SETTINGS_API, {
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

function showStatus(message, success = null) {
    statusMessage.textContent = message;

    if (success === true) {
        statusMessage.style.color = "#2e7d32";
    } else if (success === false) {
        statusMessage.style.color = "#c62828";
    } else {
        statusMessage.style.color = "#64716f";
    }
}

async function loadSchoolSettings() {
    try {
        const response = await schoolSettingsFetch();
        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Could not load school settings.");
        }

        domainsInput.value = data.allowedAdminDomains || "";
        showStatus("School settings loaded.", true);
    } catch (error) {
        showStatus(error.message, false);
    }
}

async function saveSchoolSettings() {
    saveButton.disabled = true;
    showStatus("Saving school settings...");

    try {
        const response = await schoolSettingsFetch({
            method: "POST",
            body: JSON.stringify({
                allowedAdminDomains: domainsInput.value
            })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Could not save school settings.");
        }

        domainsInput.value = data.allowedAdminDomains;
        showStatus(data.message || "School settings saved.", true);
    } catch (error) {
        showStatus(error.message, false);
    } finally {
        saveButton.disabled = false;
    }
}

saveButton.addEventListener("click", saveSchoolSettings);

loadSchoolSettings();
