const manifest = chrome.runtime.getManifest();
document.getElementById("ext-version").textContent = `Versi ${manifest.version} · Siap 2-Tab`;

function scan() {
  const summary = document.getElementById("tab-summary");
  const list = document.getElementById("tab-list");
  summary.textContent = "Memindai tab E-Raport Dapodik...";
  list.textContent = "";

  chrome.runtime.sendMessage({ action: "SCAN_ERAPOR_TABS" }, (res) => {
    if (chrome.runtime.lastError || !res || !res.ok) {
      summary.textContent = "Gagal memindai tab.";
      return;
    }
    const tabs = res.data || [];
    if (tabs.length === 0) {
      summary.textContent =
        "Belum ada tab E-Raport Dapodik (localhost / LAN / Radmin VPN / HTTPS) yang terbuka.";
      return;
    }
    summary.textContent = `Terdeteksi ${tabs.length} tab kandidat E-Raport Dapodik:`;
    for (const t of tabs) {
      const li = document.createElement("li");

      const titleDiv = document.createElement("div");
      titleDiv.style.fontWeight = "600";
      titleDiv.style.color = "#e8eef4";
      titleDiv.textContent = String(t.title || t.origin || "Tab E-Raport Dapodik");

      const metaDiv = document.createElement("div");
      metaDiv.style.color = "#9fb0c4";
      metaDiv.style.marginTop = "2px";
      metaDiv.appendChild(
        document.createTextNode(`${String(t.origin || "")} (${String(t.hostType || "other")}) · `)
      );

      const pill = document.createElement("span");
      pill.className = `pill ${t.loggedIn ? "ok" : "warn"}`;
      pill.textContent = t.loggedIn ? "Login Aktif" : "Belum Login";
      metaDiv.appendChild(pill);

      li.appendChild(titleDiv);
      li.appendChild(metaDiv);
      list.appendChild(li);
    }
  });
}

document.getElementById("btn-rescan").addEventListener("click", scan);
scan();
