const WANDRONE_MARKER_SELECTOR = 'meta[name="wandrone-app"][content="erapor-wandrone"]';

function classifyHost(urlStr) {
  try {
    const u = new URL(urlStr);
    const h = u.hostname.toLowerCase();
    if (h === "localhost" || h === "127.0.0.1" || h === "::1") return "localhost";
    if (/^26\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)) return "radmin_vpn";
    if (
      /^192\.168\./.test(h) ||
      /^10\./.test(h) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(h)
    ) {
      return "lan";
    }
    return "other";
  } catch {
    return "other";
  }
}

function isInspectableHttpUrl(urlStr) {
  return typeof urlStr === "string" && (urlStr.startsWith("http://") || urlStr.startsWith("https://"));
}

function probeTabDomScript() {
  const isWandrone = Boolean(
    document.querySelector('meta[name="wandrone-app"][content="erapor-wandrone"]')
  );
  if (isWandrone) {
    return { isWandrone: true };
  }

  const bodyText = (document.body?.innerText || "").slice(0, 6000);
  const title = document.title || "";
  const url = window.location.href;
  const pathname = window.location.pathname.toLowerCase();

  const hasPasswordInput = Boolean(
    document.querySelector('input[type="password"]:not([disabled])')
  );
  const urlLooksLogin =
    pathname.includes("login") ||
    pathname.includes("auth") ||
    pathname.endsWith("/masuk");
  const loggedIn = !(hasPasswordInput && (urlLooksLogin || bodyText.toLowerCase().includes("login")));

  const looksLikeErapor =
    /e-?rapor|dapodik|tujuan pembelajaran|rombongan belajar|walas|capaian kompetensi/i.test(
      `${title} ${bodyText}`
    );

  // Extract teacher/user name from common navbar/sidebar user selectors
  const userSelectors = [
    ".user-panel .info a",
    ".user-panel .info p",
    ".navbar-nav .user-menu .hidden-xs",
    ".navbar-nav .user-menu span",
    ".dropdown-user .username",
    "[data-user-name]",
    ".sidebar-user",
    ".nav-profile-name",
    "header .user-name",
    ".main-header .dropdown-toggle span",
  ];
  let teacherName = "";
  for (const sel of userSelectors) {
    const el = document.querySelector(sel);
    const txt = (el?.textContent || "").replace(/\s+/g, " ").trim();
    if (txt && txt.length >= 3 && txt.length <= 80 && !/login|masuk|menu/i.test(txt)) {
      teacherName = txt;
      break;
    }
  }

  // Extract school name if present
  const schoolMatch = bodyText.match(/(SD\s*N(?:EGERI)?\s+[^\n\r|•]{2,60}|SD\s+[A-Z0-9][^\n\r|•]{2,60})/i);
  const schoolName = schoolMatch ? schoolMatch[1].replace(/\s+/g, " ").trim() : "";

  // Extract semester / academic year text
  let yearLabel = "";
  let semester = null;
  const semMatch = bodyText.match(
    /(20\d{2}\s*\/\s*20\d{2})\s*[-–|•,\s]*(Ganjil|Genap|Semester\s*[12]|Smt\s*[12])/i
  );
  if (semMatch) {
    yearLabel = semMatch[1].replace(/\s+/g, "");
    const sRaw = semMatch[2].toLowerCase();
    semester = sRaw.includes("genap") || sRaw.includes("2") ? 2 : 1;
  } else {
    const yrOnly = bodyText.match(/Tahun\s*(?:Ajaran|Pelajaran)\s*[:\-]?\s*(20\d{2}\s*\/\s*20\d{2})/i);
    if (yrOnly) yearLabel = yrOnly[1].replace(/\s+/g, "");
    const smOnly = bodyText.match(/Semester\s*[:\-]?\s*(Ganjil|Genap|1|2)\b/i);
    if (smOnly) {
      const sRaw = smOnly[1].toLowerCase();
      semester = sRaw === "genap" || sRaw === "2" ? 2 : 1;
    }
  }

  // Scan navigation links
  const links = Array.from(document.querySelectorAll("a[href]"))
    .map((a) => ({
      text: (a.textContent || "").replace(/\s+/g, " ").trim(),
      href: a.getAttribute("href") || "",
      absUrl: a.href || "",
    }))
    .filter((l) => l.absUrl && l.absUrl.startsWith("http") && !l.href.startsWith("#"));

  const pickRoute = (regex) => {
    const hit = links.find((l) => regex.test(`${l.text} ${l.href}`));
    return hit ? { label: hit.text || hit.href, url: hit.absUrl } : null;
  };

  const detectedRoutes = {
    siswa: pickRoute(/data_siswa|siswa_walas|peserta.?didik|data siswa/i),
    tp: pickRoute(/tujuan_pembelajaran|tujuan.?pembelajaran|\btp\b/i),
    nilai: pickRoute(/nilai_akhir|input_nilai|import_nilai|nilai.?rapor|penilaian/i),
    ekskul: pickRoute(/ekskul|ekstrakurikuler/i),
    absensi: pickRoute(/absen|kehadiran|catatan.?walas/i),
  };

  // Scan current page upload forms, Excel links, and tables
  const forms = Array.from(document.querySelectorAll("form")).map((f, idx) => {
    const fileInput = f.querySelector('input[type="file"]');
    const hiddenFields = {};
    f.querySelectorAll('input[type="hidden"]').forEach((inp) => {
      if (inp.name) hiddenFields[inp.name] = inp.value || "";
    });
    return {
      index: idx,
      action: f.action || url,
      method: (f.getAttribute("method") || "POST").toUpperCase(),
      hasFileInput: Boolean(fileInput),
      fileFieldName: fileInput?.getAttribute("name") || "file",
      hiddenFields,
    };
  });

  const excelLinks = links
    .filter((l) => /f_nilai|f_tp|f_ekskul|download|export|format|template|\.xlsx/i.test(`${l.text} ${l.href}`))
    .slice(0, 20);

  const tables = Array.from(document.querySelectorAll("table"));
  const primaryTableRows = tables.reduce((max, t) => Math.max(max, t.querySelectorAll("tbody tr").length), 0);

  // Detect active rombel/subject dropdowns or labels
  const activeSelectSummary = Array.from(document.querySelectorAll("select"))
    .slice(0, 8)
    .map((sel) => {
      const opt = sel.options[sel.selectedIndex];
      return {
        name: sel.name || sel.id || "",
        selectedText: (opt?.textContent || "").trim(),
        selectedValue: sel.value || "",
      };
    })
    .filter((s) => s.selectedText);

  return {
    isWandrone: false,
    url,
    origin: window.location.origin,
    pathname,
    title,
    loggedIn,
    looksLikeErapor,
    teacherName,
    schoolName,
    yearLabel,
    semester,
    detectedRoutes,
    forms,
    excelLinks,
    primaryTableRows,
    activeSelectSummary,
  };
}

async function inspectTab(tab) {
  const started = Date.now();
  const res = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: probeTabDomScript,
  });
  const latencyMs = Date.now() - started;
  const info = res && res[0] ? res[0].result : null;
  if (!info || info.isWandrone) return null;

  return {
    tabId: tab.id,
    windowId: tab.windowId,
    favIconUrl: tab.favIconUrl || "",
    hostType: classifyHost(tab.url),
    latencyMs,
    ...info,
  };
}

async function scanEraporTabs() {
  const tabs = await chrome.tabs.query({});
  const candidates = tabs.filter((t) => t.id && isInspectableHttpUrl(t.url));
  const results = [];

  for (const tab of candidates) {
    try {
      const inspected = await inspectTab(tab);
      if (!inspected) continue;
      const isPrivateOrLocal =
        inspected.hostType === "localhost" ||
        inspected.hostType === "radmin_vpn" ||
        inspected.hostType === "lan";
      if (isPrivateOrLocal || inspected.looksLikeErapor) {
        results.push(inspected);
      }
    } catch {
      // Ignore tabs where scripting is disallowed
    }
  }

  results.sort((a, b) => {
    const score = (item) =>
      (item.looksLikeErapor ? 100 : 0) +
      (item.loggedIn ? 20 : 0) +
      (item.hostType === "localhost" || item.hostType === "radmin_vpn" ? 10 : 0);
    return score(b) - score(a);
  });

  return results;
}

function readActiveTableScript() {
  const tables = Array.from(document.querySelectorAll("table"));
  if (tables.length === 0) {
    return { headers: [], rows: [], pageUrl: window.location.href, pageTitle: document.title };
  }

  // Pick table with the most body rows
  let best = tables[0];
  let bestCount = -1;
  for (const t of tables) {
    const cnt = t.querySelectorAll("tbody tr").length || t.querySelectorAll("tr").length;
    if (cnt > bestCount) {
      best = t;
      bestCount = cnt;
    }
  }

  const headerCells = Array.from(best.querySelectorAll("thead tr:last-child th, thead tr:last-child td"));
  const headers = headerCells.map((c) => (c.textContent || "").replace(/\s+/g, " ").trim());

  const trList = Array.from(best.querySelectorAll("tbody tr"));
  const fallbackRows = trList.length > 0 ? trList : Array.from(best.querySelectorAll("tr")).slice(1);

  const rows = fallbackRows
    .map((tr) => {
      const cells = Array.from(tr.querySelectorAll("td, th"));
      return cells.map((cell) => {
        const input = cell.querySelector("input, select, textarea");
        if (input) {
          if (input.tagName === "SELECT") {
            const sel = input;
            return (sel.options[sel.selectedIndex]?.textContent || sel.value || "").trim();
          }
          return (input.value || "").trim();
        }
        return (cell.textContent || "").replace(/\s+/g, " ").trim();
      });
    })
    .filter((r) => r.length > 0 && r.some((v) => v !== ""));

  return {
    headers,
    rows,
    pageUrl: window.location.href,
    pageTitle: document.title,
  };
}

function fetchResourceInTabScript(url, responseType) {
  return (async () => {
    const started = Date.now();
    const res = await fetch(url, { credentials: "include", redirect: "follow" });
    const latencyMs = Date.now() - started;
    const finalUrl = res.url || url;
    const contentType = res.headers.get("content-type") || "";

    if (!res.ok) {
      return { ok: false, status: res.status, finalUrl, contentType, latencyMs, error: `HTTP ${res.status}` };
    }

    if (finalUrl.toLowerCase().includes("/login") && !url.toLowerCase().includes("/login")) {
      return {
        ok: false,
        status: 401,
        finalUrl,
        contentType,
        latencyMs,
        sessionExpired: true,
        error: "Sesi login guru di tab e-Rapor sudah habis (dialihkan ke halaman login).",
      };
    }

    if (responseType === "base64") {
      const buf = await res.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = "";
      const chunkSize = 0x8000;
      for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
      }
      return {
        ok: true,
        status: res.status,
        finalUrl,
        contentType,
        latencyMs,
        base64: btoa(binary),
      };
    }

    const text = await res.text();
    return {
      ok: true,
      status: res.status,
      finalUrl,
      contentType,
      latencyMs,
      text,
    };
  })();
}

function submitFormUploadInTabScript(params) {
  return (async () => {
    const { formAction, method, fileFieldName, fileName, mimeType, fileBase64, extraFields } = params;
    const raw = atob(fileBase64);
    const arr = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) {
      arr[i] = raw.charCodeAt(i);
    }
    const blob = new Blob([arr], { type: mimeType || "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const fd = new FormData();

    // Collect fresh hidden CSRF inputs from matching form in DOM if available
    const domForms = Array.from(document.querySelectorAll("form"));
    const matchedForm =
      domForms.find((f) => (f.action || window.location.href) === formAction) ||
      domForms.find((f) => Boolean(f.querySelector('input[type="file"]')));
    if (matchedForm) {
      matchedForm.querySelectorAll('input[type="hidden"]').forEach((inp) => {
        if (inp.name) fd.set(inp.name, inp.value || "");
      });
    }

    if (extraFields && typeof extraFields === "object") {
      for (const [k, v] of Object.entries(extraFields)) {
        if (k) fd.set(k, String(v ?? ""));
      }
    }
    fd.set(fileFieldName || "file", blob, fileName || "upload.xlsx");

    const started = Date.now();
    const res = await fetch(formAction, {
      method: method || "POST",
      body: fd,
      credentials: "include",
      redirect: "follow",
    });
    const latencyMs = Date.now() - started;
    const finalUrl = res.url || formAction;
    const bodyText = await res.text();

    if (finalUrl.toLowerCase().includes("/login") && !formAction.toLowerCase().includes("/login")) {
      return {
        ok: false,
        status: 401,
        sessionExpired: true,
        latencyMs,
        error: "Sesi login guru di tab e-Rapor habis saat mengirim data.",
      };
    }

    return {
      ok: res.ok,
      status: res.status,
      finalUrl,
      latencyMs,
      bodySnippet: bodyText.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 400),
      error: res.ok ? undefined : `Server e-Rapor menolak permintaan (HTTP ${res.status}).`,
    };
  })();
}

function fillActivePageInputsScript(rowsToFill) {
  const tables = Array.from(document.querySelectorAll("table"));
  if (tables.length === 0) {
    return { ok: false, filledCount: 0, error: "Tidak ditemukan tabel input pada halaman tab e-Rapor yang terbuka." };
  }

  let best = tables[0];
  let bestCount = -1;
  for (const t of tables) {
    const cnt = t.querySelectorAll("tbody tr").length;
    if (cnt > bestCount) {
      best = t;
      bestCount = cnt;
    }
  }

  const normalize = (s) =>
    String(s || "")
      .toLowerCase()
      .replace(/[.,'`]/g, "")
      .replace(/\s+/g, " ")
      .trim();

  const trs = Array.from(best.querySelectorAll("tbody tr"));
  let filledCount = 0;
  const unmatched = [];

  for (const item of rowsToFill) {
    const targetNisn = String(item.nisn || "").trim();
    const targetName = normalize(item.name);

    const tr = trs.find((row) => {
      const txt = row.textContent || "";
      if (targetNisn && txt.includes(targetNisn)) return true;
      if (targetName && normalize(txt).includes(targetName)) return true;
      return false;
    });

    if (!tr) {
      unmatched.push(item.name || item.nisn || "Siswa");
      continue;
    }

    const inputs = Array.from(
      tr.querySelectorAll('input[type="number"], input[type="text"]:not([readonly]):not([disabled])')
    );
    const scoreInput = inputs[0];
    if (scoreInput && item.score !== null && item.score !== undefined) {
      scoreInput.value = String(item.score);
      scoreInput.dispatchEvent(new Event("input", { bubbles: true }));
      scoreInput.dispatchEvent(new Event("change", { bubbles: true }));
      filledCount++;
    }
  }

  return {
    ok: filledCount > 0,
    filledCount,
    unmatched,
    error: filledCount === 0 ? "Tidak ada baris input nilai yang berhasil dicocokkan pada halaman aktif." : undefined,
  };
}

chrome.runtime.onInstalled.addListener(async () => {
  try {
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      if (!tab.id || !isInspectableHttpUrl(tab.url)) continue;
      const u = tab.url;
      if (
        u.startsWith("https://eraport.wandrone.web.id/") ||
        u.includes(".github.io/") ||
        u.startsWith("http://localhost") ||
        u.startsWith("http://127.0.0.1")
      ) {
        try {
          await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: ["wandrone-bridge.js"],
          });
        } catch {
          // Ignore tabs where injection is not permitted
        }
      }
    }
  } catch {
    // Ignore onInstalled scan failure
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const { action, payload } = message || {};

  (async () => {
    if (action === "SCAN_ERAPOR_TABS") {
      const tabs = await scanEraporTabs();
      return { ok: true, data: tabs };
    }

    if (action === "INSPECT_TAB") {
      const tab = await chrome.tabs.get(payload.tabId);
      const data = await inspectTab(tab);
      return { ok: Boolean(data), data, error: data ? undefined : "Tab tidak dapat diinspeksi." };
    }

    if (action === "FOCUS_TAB") {
      await chrome.tabs.update(payload.tabId, { active: true });
      return { ok: true, data: { focused: true } };
    }

    if (action === "READ_ACTIVE_TABLE") {
      const res = await chrome.scripting.executeScript({
        target: { tabId: payload.tabId },
        func: readActiveTableScript,
      });
      return { ok: true, data: res[0]?.result };
    }

    if (action === "FETCH_TAB_RESOURCE") {
      const res = await chrome.scripting.executeScript({
        target: { tabId: payload.tabId },
        func: fetchResourceInTabScript,
        args: [payload.url, payload.responseType || "text"],
      });
      const out = res[0]?.result;
      return { ok: Boolean(out?.ok), data: out, error: out?.error };
    }

    if (action === "SUBMIT_FORM_UPLOAD") {
      const res = await chrome.scripting.executeScript({
        target: { tabId: payload.tabId },
        func: submitFormUploadInTabScript,
        args: [payload],
      });
      const out = res[0]?.result;
      return { ok: Boolean(out?.ok), data: out, error: out?.error };
    }

    if (action === "FILL_ACTIVE_PAGE_INPUTS") {
      const res = await chrome.scripting.executeScript({
        target: { tabId: payload.tabId },
        func: fillActivePageInputsScript,
        args: [payload.rows || []],
      });
      const out = res[0]?.result;
      return { ok: Boolean(out?.ok), data: out, error: out?.error };
    }

    return { ok: false, error: `Aksi tidak dikenal: ${action}` };
  })()
    .then((result) => sendResponse(result))
    .catch((err) => {
      sendResponse({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    });

  return true;
});
