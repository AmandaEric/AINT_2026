// Lists the exam sites the student allowed or refused, with Remove buttons.
async function render() {
    const { approvedHosts = [], blockedHosts = [] } =
        await chrome.storage.local.get(["approvedHosts", "blockedHosts"]);

    for (const [id, key, hosts] of [["approved", "approvedHosts", approvedHosts], ["blocked", "blockedHosts", blockedHosts]]) {
        const list = document.getElementById(id);
        list.replaceChildren();
        if (!hosts.length) {
            const li = document.createElement("li");
            li.className = "none";
            li.textContent = "None";
            list.appendChild(li);
            continue;
        }
        for (const host of hosts) {
            const li = document.createElement("li");
            const name = document.createElement("span");
            name.textContent = host;
            const remove = document.createElement("button");
            remove.type = "button";
            remove.textContent = "Remove";
            remove.addEventListener("click", async () => {
                await chrome.storage.local.set({ [key]: hosts.filter((h) => h !== host) });
                render();
            });
            li.append(name, remove);
            list.appendChild(li);
        }
    }
}
render();
