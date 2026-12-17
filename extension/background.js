
/*
 * AINT background.js
 *
 * Monitors active Chrome tabs during AINT exams.
 *
 * Improvements:
 * - Does not flag websites just because they were already open.
 * - Checks the active tab in the focused Chrome window.
 * - Detects when a student switches Chrome windows.
 * - Detects navigation to unauthorized websites.
 * - Ignores approved websites.
 * - Records unauthorized activity with the correct attempt ID.
 */

const activeExams = new Map();

// Which websites may start exam monitoring.
// The content script runs on every site, so without this check any website
// could start "monitoring" and receive the addresses of the student's other
// tabs. Any school can run AINT on its own domain: the first time a student
// opens a new AINT site, the extension asks them once whether to trust it
// (see approve.html), and remembers the answer.

// Trusted without asking.
const BUILT_IN_HOSTS = new Set([
    "aint2026-production.up.railway.app",
    "studentaintcenter.org"
]);

// Local development servers.
const DEV_HOSTS = new Set(["localhost", "127.0.0.1"]);

// Sites the student allowed or refused (chrome.storage.local).
async function getSiteLists() {
    const { approvedHosts = [], blockedHosts = [] } =
        await chrome.storage.local.get(["approvedHosts", "blockedHosts"]);
    return { approvedHosts, blockedHosts };
}

// "approved", "blocked" or "unknown" for a page address.
async function siteStatus(pageUrl) {
    let url;
    try {
        url = new URL(pageUrl);
    } catch {
        return "blocked";
    }
    if (DEV_HOSTS.has(url.hostname)) return "approved";
    if (url.protocol !== "https:") return "blocked";
    if (BUILT_IN_HOSTS.has(url.hostname)) return "approved";

    const { approvedHosts, blockedHosts } = await getSiteLists();
    if (approvedHosts.includes(url.hostname)) return "approved";
    if (blockedHosts.includes(url.hostname)) return "blocked";
    return "unknown";
}

// Returns the AINT site's origin (e.g. https://aint.example.edu) for a
// sender tab, or null if the tab is not on an approved AINT site.
async function aintOriginFor(tabUrl) {
    if ((await siteStatus(tabUrl)) !== "approved") return null;
    return new URL(tabUrl).origin;
}

// Only ask about sites that really run AINT, so ordinary websites can't
// make the question pop up.
async function looksLikeAint(origin) {
    try {
        const response = await fetch(`${origin}/health`, {
            credentials: "omit",
            signal: AbortSignal.timeout(5000)
        });
        if (!response.ok) return false;
        const data = await response.json();
        return data?.app === "AINT" || /AINT server/.test(String(data?.message || ""));
    } catch {
        return false;
    }
}

// Hosts with an open "Allow this site?" window, and hosts the student
// closed the window for without choosing (not asked again until Chrome
// restarts).
const askingHosts = new Set();

async function askToApprove(origin) {
    const host = new URL(origin).hostname;
    if (askingHosts.has(host)) return;

    const { dismissedHosts = [] } = await chrome.storage.session.get("dismissedHosts");
    if (dismissedHosts.includes(host)) return;

    if (!(await looksLikeAint(origin))) return;

    askingHosts.add(host);
    const win = await chrome.windows.create({
        url: chrome.runtime.getURL(`approve.html?origin=${encodeURIComponent(origin)}`),
        type: "popup",
        width: 480,
        height: 430,
        focused: true
    });

    // Closed without choosing: don't ask again this browser session.
    const onClosed = async (windowId) => {
        if (windowId !== win.id) return;
        chrome.windows.onRemoved.removeListener(onClosed);
        if (!askingHosts.has(host)) return;
        askingHosts.delete(host);
        const { dismissedHosts: list = [] } = await chrome.storage.session.get("dismissedHosts");
        await chrome.storage.session.set({ dismissedHosts: [...new Set([...list, host])] });
    };
    chrome.windows.onRemoved.addListener(onClosed);
}

// Save the student's choice and tell any open tabs on that site.
async function saveDecision(origin, allow) {
    const host = new URL(origin).hostname;
    askingHosts.delete(host);

    const { approvedHosts, blockedHosts } = await getSiteLists();
    const approved = approvedHosts.filter((h) => h !== host);
    const blocked = blockedHosts.filter((h) => h !== host);
    (allow ? approved : blocked).push(host);
    await chrome.storage.local.set({ approvedHosts: approved, blockedHosts: blocked });

    if (!allow) return;
    const tabs = await chrome.tabs.query({ url: `${origin}/*` });
    for (const tab of tabs) {
        chrome.tabs.sendMessage(tab.id, { type: "AINT_SITE_APPROVED" }).catch(() => {});
    }
}

/* ==========================================
   RECEIVE EXAM START AND STOP MESSAGES
========================================== */

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {

    // The "Allow this site?" window reports the student's choice.
    if (message?.type === "AINT_APPROVAL_DECISION") {
        if (sender.url && sender.url.startsWith(chrome.runtime.getURL("approve.html"))) {
            saveDecision(String(message.origin), Boolean(message.allow))
                .then(() => sendResponse({ ok: true }), () => sendResponse({ ok: false }));
            return true;
        }
        return;
    }

    if (sender.tab?.id === undefined) return;

    // A page asks whether the extension will work on this site.
    if (message?.type === "AINT_SITE_CHECK") {
        siteStatus(sender.tab.url).then((status) => {
            if (status === "unknown") askToApprove(new URL(sender.tab.url).origin);
            sendResponse({ status });
        });
        return true;
    }

    handleExamMessage(message, sender);
});

async function handleExamMessage(message, sender) {

    const examTabId = sender.tab.id;

    const aintOrigin = await aintOriginFor(sender.tab.url);

    if (!aintOrigin) {
        console.warn("AINT: Ignored a monitoring request from a site that hasn't been allowed.");
        return;
    }

    if (message?.type === "AINT_PROCTORING_START") {

        const payload = message.payload || {};

        if (
            !payload.testCode ||
            !payload.attemptId ||
            typeof payload.attemptToken !== "string" ||
            !/^[a-f0-9]{64}$/i.test(payload.attemptToken)
        ) {
            console.error("AINT: Missing or invalid exam information.");
            return;
        }

        activeExams.set(examTabId, {
            // Always report to the AINT site itself, never to an address
            // supplied in the message.
            backendUrl: aintOrigin,
            testCode: payload.testCode,
            attemptId: payload.attemptId,
            attemptToken: payload.attemptToken,

            // Remember the window containing the AINT exam.
            examWindowId: sender.tab.windowId,

            allowedTabs: Array.isArray(payload.allowedTabs)
                ? payload.allowedTabs
                : [],

            reportedUrls: new Set()
        });

        console.log(
            "AINT monitoring started:",
            payload.testCode,
            "Attempt:",
            payload.attemptId,
            "Exam window:",
            sender.tab.windowId
        );

        /*
         * IMPORTANT:
         * Do not scan every open tab here.
         * Existing background tabs are not automatically
         * considered unauthorized activity.
         */

    }

    if (message?.type === "AINT_PROCTORING_STOP") {

        activeExams.delete(examTabId);

        console.log(
            "AINT monitoring stopped for tab:",
            examTabId
        );
    }
}


/* ==========================================
   CHECK WHETHER A WEBSITE IS APPROVED
========================================== */

function isApprovedUrl(url, allowedTabs, examOrigin) {

    try {

        const visited = new URL(url);

        // Always allow the AINT exam website itself.
        if (visited.origin === examOrigin) {
            return true;
        }

        return allowedTabs.some((approved) => {

            const approvedUrl = String(
                approved.allowed_url || ""
            ).trim();

            if (!approvedUrl) return false;

            let approvedParsed;

            try {
                approvedParsed = new URL(
                    approvedUrl.includes("://")
                        ? approvedUrl
                        : `https://${approvedUrl}`
                );
            } catch {
                return false;
            }

            const matchType = String(
                approved.match_type || "EXACT"
            ).toUpperCase();

            if (matchType === "DOMAIN") {

                return (
                    visited.hostname === approvedParsed.hostname ||
                    visited.hostname.endsWith(
                        "." + approvedParsed.hostname
                    )
                );
            }

            if (matchType === "PREFIX") {

                const normalizedPrefix = approvedUrl.includes("://")
                    ? approvedUrl
                    : `https://${approvedUrl}`;

                return url.startsWith(normalizedPrefix);
            }

            // Default: exact hostname, origin, and path.
            return (
                visited.origin === approvedParsed.origin &&
                visited.pathname.replace(/\/$/, "") ===
                approvedParsed.pathname.replace(/\/$/, "")
            );
        });

    } catch {
        return false;
    }
}


/* ==========================================
   RECORD AN UNAUTHORIZED WEBSITE
========================================== */

async function recordUnauthorized(exam, url, tabId) {

    const key = `${tabId}:${url}`;

    // Do not record the same URL repeatedly.
    if (exam.reportedUrls.has(key)) return;

    exam.reportedUrls.add(key);

    try {

        const response = await fetch(
            `${exam.backendUrl}/api/tests/${encodeURIComponent(exam.testCode)}/proctoring-events`,
            {
                method: "POST",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({
                    type: "UNAUTHORIZED_WEBSITE_ACTIVE",
                    details: `Unauthorized website accessed: ${url}`,
                    url: url,
                    timestamp: new Date().toISOString(),
                    attemptId: exam.attemptId,
                    attemptToken: exam.attemptToken
                })
            }
        );

        if (!response.ok) {

            exam.reportedUrls.delete(key);

            console.error(
                "AINT: Failed to record website.",
                response.status
            );

            return;
        }

        console.log(
            "AINT: Unauthorized website recorded:",
            url
        );

    } catch (error) {

        exam.reportedUrls.delete(key);

        console.error(
            "AINT: Could not contact the server.",
            error
        );
    }
}


/* ==========================================
   CHECK ONE ACTIVE TAB
========================================== */

function checkTab(tab) {

    if (!tab || !tab.url || tab.id === undefined) return;

    // Only inspect normal HTTP and HTTPS websites.
    if (
        !tab.url.startsWith("http://") &&
        !tab.url.startsWith("https://")
    ) {
        return;
    }

    // Only inspect the active tab in a focused window.
    if (!tab.active) return;

    for (const [examTabId, exam] of activeExams.entries()) {

        // Never flag the student's own AINT exam tab.
        if (tab.id === examTabId) continue;

        if (isApprovedUrl(tab.url, exam.allowedTabs, exam.backendUrl)) {
            continue;
        }

        recordUnauthorized(
            exam,
            tab.url,
            tab.id
        );
    }
}


/* ==========================================
   CHECK WHETHER A TAB'S WINDOW IS FOCUSED
========================================== */

function checkFocusedTab(tab) {

    if (!tab || tab.windowId === undefined) return;

    chrome.windows.get(tab.windowId, (browserWindow) => {

        if (chrome.runtime.lastError) {
            return;
        }

        // Ignore tabs in background Chrome windows.
        if (!browserWindow || !browserWindow.focused) {
            return;
        }

        checkTab(tab);
    });
}


/* ==========================================
   MONITOR WEBSITE NAVIGATION
========================================== */

// Check when a tab navigates or finishes loading.
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {

    if (changeInfo.url || changeInfo.status === "complete") {
        checkFocusedTab(tab);
    }

});


// Check when the active tab changes within a Chrome window.
chrome.tabs.onActivated.addListener(async (activeInfo) => {

    try {

        const tab = await chrome.tabs.get(activeInfo.tabId);

        checkFocusedTab(tab);

    } catch (error) {

        console.error(
            "AINT: Could not inspect tab.",
            error
        );
    }

});


/* ==========================================
   MONITOR CHROME WINDOW SWITCHING
========================================== */

// Detect when the student brings another Chrome window
// to the foreground.
chrome.windows.onFocusChanged.addListener((windowId) => {

    // Ignore when no Chrome window is focused.
    if (windowId === chrome.windows.WINDOW_ID_NONE) {
        return;
    }

    chrome.tabs.query(
        {
            active: true,
            windowId: windowId
        },
        (tabs) => {

            if (chrome.runtime.lastError) {
                return;
            }

            if (tabs.length > 0) {
                checkTab(tabs[0]);
            }

        }
    );

});


/* ==========================================
   REMOVE EXAM TRACKING WHEN AINT CLOSES
========================================== */

chrome.tabs.onRemoved.addListener((tabId) => {

    activeExams.delete(tabId);

    console.log(
        "AINT: Removed exam tracking for tab:",
        tabId
    );

});
