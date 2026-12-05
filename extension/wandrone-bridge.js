(() => {
  const meta = document.querySelector('meta[name="wandrone-app"]');
  if (!meta || meta.getAttribute("content") !== "erapor-wandrone") {
    return;
  }

  if (window.__WANDRONE_BRIDGE_LOADED__) {
    return;
  }
  window.__WANDRONE_BRIDGE_LOADED__ = true;

  const manifest = chrome.runtime.getManifest();

  function postReady() {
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

    chrome.runtime.sendMessage(
      {
        action: msg.action,
        payload: msg.payload || {},
      },
      (response) => {
        if (chrome.runtime.lastError) {
          window.postMessage(
            {
              source: "WANDRONE_EXT",
              requestId: msg.requestId,
              ok: false,
              error: chrome.runtime.lastError.message || "Ekstensi tidak merespons.",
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
  });

  postReady();
})();
