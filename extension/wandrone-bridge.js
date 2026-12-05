(() => {
  const meta = document.querySelector('meta[name="wandrone-app"]');
  if (!meta || meta.getAttribute("content") !== "erapor-wandrone") {
    return;
  }

  if (window.__WANDRONE_BRIDGE_LOADED__) {
    return;
  }
  window.__WANDRONE_BRIDGE_LOADED__ = true;

  function getManifestSafe() {
    try {
      if (!chrome?.runtime?.id) return null;
      return chrome.runtime.getManifest();
    } catch {
      return null;
    }
  }

  function postReady() {
    const manifest = getManifestSafe();
    if (!manifest) return;
    window.postMessage(
      {
        source: "WANDRONE_EXT",
        type: "EXT_READY",
        version: manifest.version,
        name: manifest.name,
      },
      "*"
    );
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    const msg = event.data;
    if (!msg || msg.source !== "WANDRONE_APP") return;

    const manifest = getManifestSafe();
    if (!manifest) {
      // Old invalidated content script after extension reload/update: ignore silently so new script responds
      return;
    }

    if (msg.action === "EXT_PING") {
      window.postMessage(
        {
          source: "WANDRONE_EXT",
          requestId: msg.requestId,
          ok: true,
          data: {
            installed: true,
            version: manifest.version,
            name: manifest.name,
          },
        },
        "*"
      );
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
            if (errMsg.toLowerCase().includes("context invalidated")) return;
            window.postMessage(
              {
                source: "WANDRONE_EXT",
                requestId: msg.requestId,
                ok: false,
                error: errMsg,
              },
              "*"
            );
            return;
          }
          window.postMessage(
            {
              source: "WANDRONE_EXT",
              requestId: msg.requestId,
              ok: Boolean(response && response.ok),
              data: response ? response.data : null,
              error: response && !response.ok ? response.error : undefined,
            },
            "*"
          );
        }
      );
    } catch {
      // Ignore invalidated context errors
    }
  });

  postReady();
})();
