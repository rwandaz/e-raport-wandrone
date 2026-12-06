const IGNORED_INPUT_TYPES = new Set([
  "checkbox",
  "radio",
  "file",
  "hidden",
  "submit",
  "button",
  "reset",
  "image",
  "range",
  "color",
  "search",
]);

type FormControl = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

function isFormControl(node: unknown): node is FormControl {
  return (
    node instanceof HTMLInputElement ||
    node instanceof HTMLTextAreaElement ||
    node instanceof HTMLSelectElement
  );
}

function shouldHighlightControl(el: FormControl): boolean {
  if (el.disabled) return false;
  if (el.dataset.allowEmpty === "true") return false;
  if (el.closest(".no-empty-highlight")) return false;

  if (el instanceof HTMLInputElement) {
    const type = (el.type || "text").toLowerCase();
    if (IGNORED_INPUT_TYPES.has(type)) return false;
    if (el.readOnly) return false;
    if ((el.placeholder || "").trim().toLowerCase().startsWith("cari ")) return false;
  }

  if (el instanceof HTMLTextAreaElement) {
    if (el.readOnly) return false;
  }

  return true;
}

/**
 * Menyelaraskan atribut `data-empty="true"` pada elemen input/textarea/select
 * agar CSS global dapat menandai kolom kosong secara konsisten di seluruh halaman.
 */
export function syncEmptyControl(el: FormControl): void {
  if (!shouldHighlightControl(el)) {
    if ("empty" in el.dataset) {
      delete el.dataset.empty;
    }
    return;
  }

  const isEmpty = (el.value ?? "").trim() === "";
  if (isEmpty) {
    if (el.dataset.empty !== "true") {
      el.dataset.empty = "true";
    }
  } else if ("empty" in el.dataset) {
    delete el.dataset.empty;
  }
}

/**
 * Memindai seluruh elemen input, textarea, dan select aktif pada dokumen.
 */
export function syncAllEmptyFields(): void {
  if (typeof document === "undefined") return;
  const controls = document.querySelectorAll<FormControl>("input, textarea, select");
  controls.forEach((el) => syncEmptyControl(el));
}

let initialized = false;

/**
 * Mengaktifkan pelacak otomatis kolom kosong di seluruh aplikasi (1 kali saat mount).
 */
export function initEmptyFieldHighlighter(): () => void {
  if (typeof document === "undefined" || initialized) {
    return () => {};
  }
  initialized = true;

  let rafId = 0;
  const pendingControls = new Set<FormControl>();
  let fullScanQueued = false;

  const flushPending = () => {
    rafId = 0;
    if (fullScanQueued) {
      fullScanQueued = false;
      pendingControls.clear();
      syncAllEmptyFields();
      return;
    }
    pendingControls.forEach((el) => {
      if (el.isConnected) syncEmptyControl(el);
    });
    pendingControls.clear();
  };

  const scheduleFlush = () => {
    if (rafId) return;
    rafId = window.requestAnimationFrame(flushPending);
  };

  const queueSubtree = (node: Node) => {
    if (isFormControl(node)) {
      pendingControls.add(node);
      return;
    }
    if (node instanceof Element) {
      node.querySelectorAll<FormControl>("input, textarea, select").forEach((el) => {
        pendingControls.add(el);
      });
    }
  };

  const scheduleSyncAll = () => {
    fullScanQueued = true;
    scheduleFlush();
  };

  const onFieldEvent = (e: Event) => {
    if (isFormControl(e.target)) {
      syncEmptyControl(e.target);
    }
  };

  document.addEventListener("input", onFieldEvent, true);
  document.addEventListener("change", onFieldEvent, true);
  document.addEventListener("focusout", onFieldEvent, true);
  document.addEventListener("reset", scheduleSyncAll, true);

  const observer = new MutationObserver((mutations) => {
    let added = false;
    for (const m of mutations) {
      if (m.type === "attributes" && isFormControl(m.target)) {
        pendingControls.add(m.target);
        added = true;
      } else if (m.type === "childList" && m.addedNodes.length > 0) {
        m.addedNodes.forEach((node) => queueSubtree(node));
        added = true;
      }
    }
    if (added) scheduleFlush();
  });

  if (document.body) {
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["disabled", "readonly", "data-allow-empty", "value"],
    });
  }

  syncAllEmptyFields();

  return () => {
    initialized = false;
    if (rafId) window.cancelAnimationFrame(rafId);
    pendingControls.clear();
    document.removeEventListener("input", onFieldEvent, true);
    document.removeEventListener("change", onFieldEvent, true);
    document.removeEventListener("focusout", onFieldEvent, true);
    document.removeEventListener("reset", scheduleSyncAll, true);
    observer.disconnect();
  };
}
