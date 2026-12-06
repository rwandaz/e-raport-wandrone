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

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== targetOrigin) return;
    const msg = event.data;
    if (!msg || msg.source !== "WANDRONE_APP") return;

    const manifest = getManifestSafe();
    if (!manifest) {
      // Content script lama setelah ekstensi dimuat ulang: beri tahu halaman agar tidak menunggu timeout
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
      postToPage({
        source: "WANDRONE_EXT",
        requestId: msg.requestId,
        ok: false,
        error:
          err instanceof Error && err.message.toLowerCase().includes("context invalidated")
            ? "Ekstensi baru saja dimuat ulang. Silakan Refresh halaman ini lalu coba lagi."
            : "Gagal mengirim pesan ke ekstensi WanDrone Bridge (E-Raport ↔ E-Raport Dapodik).",
      });
    }
  });

  postReady();
})();
