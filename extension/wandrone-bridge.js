(() => {
  const meta = document.querySelector('meta[name="wandrone-app"]');
  if (!meta || meta.getAttribute("content") !== "erapor-wandrone") {
    return;
  }

  if (window.__WANDRONE_BRIDGE_LOADED__) {
    return;
  }
  window.__WANDRONE_BRIDGE_LOADED__ = true;

  const targetOrigin = window.location.origin;
  const myBridgeToken = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  document.documentElement.dataset.wandroneBridgeToken = myBridgeToken;

  const ALLOWED_ACTIONS = new Set([
    "SCAN_ERAPOR_TABS",
    "INSPECT_TAB",
    "READ_ACTIVE_TABLE",
    "FETCH_TAB_RESOURCE",
    "SUBMIT_FORM_UPLOAD",
    "FILL_ATTENDANCE_PAGE",
    "SUBMIT_ATTENDANCE_FORM",
    "FOCUS_TAB",
    "DISCOVER_ERAPOR_MAP",
    "FETCH_TP_FOR_SUBJECT",
    "FILL_ACTIVE_PAGE_INPUTS",
    "SHADOW_SYNC_EXTRACT",
    "SHADOW_BATCH_EXTRACT_NILAI",
    "SHADOW_PULL_KOKURIKULER",
    "SHADOW_SUBMIT_KOKURIKULER",
    "SHADOW_SUBMIT_EKSKUL_WEB",
    "SHADOW_SUBMIT_KENAIKAN",
    "SHADOW_SUBMIT_ATTENDANCE",
    "SHADOW_SUBMIT_NILAI_WEB",
    "SHADOW_SUBMIT_FILE_UPLOAD",
    "SHADOW_EXTRACT_SISWA_KELENGKAPAN",
    "SHADOW_SUBMIT_SISWA_KELENGKAPAN",
    "SHADOW_SYNC_TP_WEB",
    "CHECK_ERAPOR_HEALTH",
    "DIAGNOSE_ERAPOR_STRUCTURE",
  ]);

  function getManifestSafe() {
    try {
      if (!chrome?.runtime?.id) return null;
      return chrome.runtime.getManifest();
    } catch {
      return null;
    }
  }

  function postToPage(payload) {
    window.postMessage(payload, targetOrigin);
  }

  function postReady() {
    const manifest = getManifestSafe();
    if (!manifest) return;
    postToPage({
      source: "WANDRONE_EXT",
      type: "EXT_READY",
      version: manifest.version,
      name: manifest.name,
    });
  }

  function onPageMessage(event) {
    if (event.source !== window || event.origin !== targetOrigin) return;
    const msg = event.data;
    if (!msg || msg.source !== "WANDRONE_APP") return;

    const manifest = getManifestSafe();
    if (!manifest) {
      window.removeEventListener("message", onPageMessage);
      // Jika bridge versi baru sudah terpasang di halaman ini, diam saja agar tidak membalas lebih dulu
      if (document.documentElement.dataset.wandroneBridgeToken !== myBridgeToken) {
        return;
      }
      postToPage({
        source: "WANDRONE_EXT",
        requestId: msg.requestId,
        ok: false,
        error:
          "Ekstensi baru saja diperbarui/dimuat ulang. Silakan muat ulang (Refresh) halaman ini untuk menyambungkan kembali.",
      });
      return;
    }

    if (msg.action === "EXT_PING") {
      postToPage({
        source: "WANDRONE_EXT",
        requestId: msg.requestId,
        ok: true,
        data: {
          installed: true,
          version: manifest.version,
          name: manifest.name,
        },
      });
      return;
    }

    if (!ALLOWED_ACTIONS.has(String(msg.action || ""))) {
      postToPage({
        source: "WANDRONE_EXT",
        requestId: msg.requestId,
        ok: false,
        error: `Aksi ekstensi "${String(msg.action || "-")}" tidak diizinkan.`,
      });
      return;
    }

    try {
      chrome.runtime.sendMessage(
        {
          action: msg.action,
          payload: msg.payload || {},
        },
        (response) => {
          if (chrome.runtime.lastError) {
            const errMsg = chrome.runtime.lastError.message || "Ekstensi tidak merespons.";
            const isInvalidated = errMsg.toLowerCase().includes("context invalidated");
            if (isInvalidated) {
              window.removeEventListener("message", onPageMessage);
              if (document.documentElement.dataset.wandroneBridgeToken !== myBridgeToken) return;
            }
            postToPage({
              source: "WANDRONE_EXT",
              requestId: msg.requestId,
              ok: false,
              error: isInvalidated
                ? "Ekstensi baru saja dimuat ulang. Silakan Refresh halaman ini lalu coba lagi."
                : errMsg,
            });
            return;
          }
          postToPage({
            source: "WANDRONE_EXT",
            requestId: msg.requestId,
            ok: Boolean(response && response.ok),
            data: response ? response.data : null,
            error: response && !response.ok ? response.error : undefined,
          });
        }
      );
    } catch (err) {
      const isInvalidated =
        err instanceof Error && err.message.toLowerCase().includes("context invalidated");
      if (isInvalidated) {
        window.removeEventListener("message", onPageMessage);
        if (document.documentElement.dataset.wandroneBridgeToken !== myBridgeToken) return;
      }
      postToPage({
        source: "WANDRONE_EXT",
        requestId: msg.requestId,
        ok: false,
        error: isInvalidated
          ? "Ekstensi baru saja dimuat ulang. Silakan Refresh halaman ini lalu coba lagi."
          : "Gagal mengirim pesan ke ekstensi WanDrone Bridge (E-Raport ↔ E-Raport Dapodik).",
      });
    }
  }

  window.addEventListener("message", onPageMessage);

  postReady();
})();
