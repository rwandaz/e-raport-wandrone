const manifest = chrome.runtime.getManifest();
document.getElementById("ext-version").textContent = `Versi ${manifest.version} · Siap 2-Tab`;

function scan() {
  const summary = document.getElementById("tab-summary");
  const list = document.getElementById("tab-list");
  summary.textContent = "Memindai tab e-Rapor...";
  list.innerHTML = "";

  chrome.runtime.sendMessage({ action: "SCAN_ERAPOR_TABS" }, (res) => {
    if (!res || !res.ok) {
      summary.textContent = "Gagal memindai tab.";
      return;
    }
    const tabs = res.data || [];
    if (tabs.length === 0) {
      summary.textContent = "Belum ada tab e-Rapor Dapodik (localhost / Radmin VPN) yang terbuka.";
      return;
    }
    summary.textContent = `Terdeteksi ${tabs.length} tab kandidat e-Rapor:`;
    for (const t of tabs) {
      const li = document.createElement("li");
      const badge = t.loggedIn ? "Login Aktif" : "Belum Login";
      const badgeCls = t.loggedIn ? "ok" : "warn";
      li.innerHTML = `
        <div style="font-weight:600;color:#e8eef4;">${t.title || t.origin}</div>
        <div style="color:#9fb0c4;margin-top:2px;">${t.origin} (${t.hostType}) · <span class="pill ${badgeCls}">${badge}</span></div>
      `;
      list.appendChild(li);
    }
  });
}

document.getElementById("btn-rescan").addEventListener("click", scan);
scan();
