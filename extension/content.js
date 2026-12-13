
/*
 * AINT content.js
 * Connects the AINT page to the Chrome extension.
 */

function tellPage(type) {
    window.postMessage({ source: "AINT_EXTENSION", type }, window.location.origin);
}

// The student clicked Allow in the extension's pop-up window.
chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === "AINT_SITE_APPROVED") tellPage("AINT_EXTENSION_READY");
});

window.addEventListener("message", (event) => {

    if (event.source !== window) return;
    if (event.origin !== window.location.origin) return;

    const message = event.data;

    if (!message || message.source !== "AINT_PAGE") return;

    // Respond to the installation check. The extension only works on sites
    // the student has allowed; on a new AINT site it asks them first.
    if (message.type === "AINT_EXTENSION_CHECK") {
        chrome.runtime.sendMessage({ type: "AINT_SITE_CHECK" }, (response) => {
            if (chrome.runtime.lastError || !response) return;

            if (response.status === "approved") {
                tellPage("AINT_EXTENSION_READY");
            } else if (response.status === "unknown") {
                tellPage("AINT_EXTENSION_NEEDS_APPROVAL");
            } else {
                tellPage("AINT_EXTENSION_BLOCKED");
            }
        });

        return;
    }

    // Forward exam START and STOP messages.
    if (
        message.type === "AINT_PROCTORING_START" ||
        message.type === "AINT_PROCTORING_STOP"
    ) {
        chrome.runtime.sendMessage({
            type: message.type,
            payload: {
                ...(message.payload || {}),
                backendUrl:
                    message.payload?.backendUrl || window.location.origin
            }
        });
    }
});
