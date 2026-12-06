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
  const scheduleSyncAll = () => {
    if (rafId) return;
    rafId = window.requestAnimationFrame(() => {
      rafId = 0;
      syncAllEmptyFields();
    });
  };

  const onFieldEvent = (e: Event) => {
    if (isFormControl(e.target)) {
      syncEmptyControl(e.target);
    }
    scheduleSyncAll();
  };

  document.addEventListener("input", onFieldEvent, true);
  document.addEventListener("change", onFieldEvent, true);
  document.addEventListener("focusout", onFieldEvent, true);
  document.addEventListener("click", scheduleSyncAll, true);
  document.addEventListener("reset", scheduleSyncAll, true);

  const observer = new MutationObserver(() => {
    scheduleSyncAll();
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
    document.removeEventListener("input", onFieldEvent, true);
    document.removeEventListener("change", onFieldEvent, true);
    document.removeEventListener("focusout", onFieldEvent, true);
    document.removeEventListener("click", scheduleSyncAll, true);
    document.removeEventListener("reset", scheduleSyncAll, true);
    observer.disconnect();
  };
}
