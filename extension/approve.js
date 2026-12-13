// The "Allow this exam site?" window opened by background.js.
const origin = new URLSearchParams(location.search).get("origin") || "";
let host = "";
try {
    host = new URL(origin).hostname;
} catch {
    window.close();
}
document.getElementById("site").textContent = host;

async function decide(allow) {
    document.querySelectorAll("button").forEach((b) => (b.disabled = true));
    await chrome.runtime.sendMessage({ type: "AINT_APPROVAL_DECISION", origin, allow });
    window.close();
}

document.getElementById("allow").addEventListener("click", () => decide(true));
document.getElementById("deny").addEventListener("click", () => decide(false));
