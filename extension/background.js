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

  // Extract school name line-by-line (never cross newlines like "e-Rapor SD\nDashboard")
  const schoolName = (() => {
    const rawFooter = (document.querySelector("footer, .main-footer, .brand-text, .navbar-brand")?.innerText || "").slice(0, 1000);
    const candidateLines = `${title}\n${bodyText}\n${rawFooter}`
      .split(/[\r\n|•]+/)
      .map((line) =>
        line
          .replace(/[ \t]+/g, " ")
          .replace(/^(?:aplikasi[ \t]+)?e-?rapor[ \t]*(?:[-–:][ \t]*)?/i, "")
          .trim()
      )
      .filter((line) => line.length >= 5);

    const fakeTailRe =
      /^(?:dashboard|beranda|home|login|masuk|versi|terbaru|resmi|kurikulum|merdeka|dapodik|kemendikbud|kemdikbud|kemendikdasmen|semester|tahun|ajaran|pelajaran|ganjil|genap|nilai|ekskul|absensi|rapor|leger|cetak|pengaturan|profil|administrator|admin|operator|guru|wali|kelas|user|aplikasi|sistem|menu|berbasis|v?\d+(?:\.\d+)*)$/i;

    const cleanMatch = (raw) =>
      raw
        .replace(/^e-?rapor[ \t]+/i, "")
        .replace(/[ \t]+-[ \t]+(?:dashboard|beranda|e-?rapor.*|login.*)$/i, "")
        .replace(/[ \t]+/g, " ")
        .replace(/[-–:\s]+$/, "")
        .trim();

    const isValidSchoolCandidate = (cand) => {
      if (!cand || cand.length < 5 || /^e-?rapor\b/i.test(cand)) return false;
      const tail = cand
        .replace(/^(?:uptd[ \t]+)?(?:sd[ \t]*n(?:egeri)?|sdn|sd[ \t]+(?:negeri|swasta|it|inpres|katolik|kristen|muhammadiyah|ma['’]?arif|islam|plus|terpadu)|sds|sdit|min|mis|mi|sd)[ \t]+/i, "")
        .trim();
      if (!tail || tail.length < 2) return false;
      const tailWords = tail.split(/\s+/).filter(Boolean);
      if (tailWords.every((w) => fakeTailRe.test(w))) return false;
      return true;
    };

    const priorityPatterns = [
      /\b((?:UPTD[ \t]+)?(?:SD[ \t]*N(?:EGERI)?|SDN|SD[ \t]+(?:NEGERI|SWASTA|IT|INPRES|KATOLIK|KRISTEN|MUHAMMADIYAH|MA['’]?ARIF|ISLAM|PLUS|TERPADU)|SDS|SDIT|MIN|MIS|MI)[ \t]+[A-Z0-9][^\r\n|•;]{1,60})/gi,
      /\b(SD[ \t]+[A-Z0-9][A-Za-z0-9.''’\- \t]{2,55})/g,
    ];

    for (const re of priorityPatterns) {
      for (const line of candidateLines) {
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(line)) !== null) {
          const cand = cleanMatch(m[1]);
          if (isValidSchoolCandidate(cand)) return cand;
        }
      }
    }
    return "";
  })();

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

    // Collect fresh hidden CSRF inputs only when DOM form exactly matches target formAction
    const domForms = Array.from(document.querySelectorAll("form"));
    const matchedForm = domForms.find((f) => (f.action || window.location.href) === formAction);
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

function discoverEraporSiteMapScript() {
  return (async () => {
    const origin = window.location.origin;
    const activeUrl = window.location.href;

    function resolveAbs(raw, base) {
      try {
        if (!raw || raw.startsWith("#") || raw.startsWith("javascript:")) return "";
        return new URL(raw, base).href;
      } catch {
        return "";
      }
    }

    function extractPageArtifacts(doc, pageUrl) {
      const forms = Array.from(doc.querySelectorAll("form")).map((f, idx) => {
        const rawAction = f.getAttribute("action") || pageUrl;
        const absAction = resolveAbs(rawAction, pageUrl) || pageUrl;
        const fileInput = f.querySelector('input[type="file"]');
        const hiddenFields = {};
        f.querySelectorAll('input[type="hidden"]').forEach((inp) => {
          if (inp.name) hiddenFields[inp.name] = inp.value || "";
        });
        const formContext = (f.closest("tr, .card, .box, .panel, section")?.textContent || "")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 220);
        return {
          index: idx,
          action: absAction,
          method: (f.getAttribute("method") || "POST").toUpperCase(),
          hasFileInput: Boolean(fileInput),
          fileFieldName: fileInput?.getAttribute("name") || "file",
          hiddenFields,
          contextText: formContext,
        };
      });

      const anchors = Array.from(doc.querySelectorAll("a[href]"))
        .map((a) => {
          const href = a.getAttribute("href") || "";
          const absUrl = resolveAbs(href, pageUrl);
          const text = (a.textContent || "").replace(/\s+/g, " ").trim();
          const row = a.closest("tr, .card, .box, li");
          const contextText = (row?.textContent || text).replace(/\s+/g, " ").trim().slice(0, 240);
          return { text, href, absUrl, contextText };
        })
        .filter((l) => l.absUrl && l.absUrl.startsWith(origin));

      const excelLinks = anchors
        .filter((l) =>
          /f_nilai|f_tp|f_ekskul|download|export|format|template|\.xlsx/i.test(
            `${l.text} ${l.href}`
          )
        )
        .slice(0, 60);

      const subjectPageLinks = anchors
        .filter(
          (l) =>
            !excelLinks.some((ex) => ex.absUrl === l.absUrl) &&
            /nilai|tp|tujuan|ekskul|import|mapel|pembelajaran/i.test(`${l.text} ${l.href} ${l.contextText}`) &&
            !/logout|keluar|login/i.test(l.href)
        )
        .slice(0, 30);

      const tables = Array.from(doc.querySelectorAll("table"));
      let bestTable = null;
      let bestCount = -1;
      for (const t of tables) {
        const cnt = t.querySelectorAll("tbody tr").length || t.querySelectorAll("tr").length;
        if (cnt > bestCount) {
          bestTable = t;
          bestCount = cnt;
        }
      }

      let tableHeaders = [];
      let tableRows = [];
      if (bestTable) {
        tableHeaders = Array.from(
          bestTable.querySelectorAll("thead tr:last-child th, thead tr:last-child td")
        ).map((c) => (c.textContent || "").replace(/\s+/g, " ").trim());
        const trList = Array.from(bestTable.querySelectorAll("tbody tr"));
        const rowsSrc = trList.length > 0 ? trList : Array.from(bestTable.querySelectorAll("tr")).slice(1);
        tableRows = rowsSrc
          .slice(0, 120)
          .map((tr) =>
            Array.from(tr.querySelectorAll("td, th")).map((c) =>
              (c.textContent || "").replace(/\s+/g, " ").trim()
            )
          )
          .filter((r) => r.length > 0 && r.some((v) => v !== ""));
      }

      const selectControls = Array.from(doc.querySelectorAll("select"))
        .slice(0, 8)
        .map((sel) => {
          const selectedOpt = sel.options[sel.selectedIndex];
          return {
            name: sel.getAttribute("name") || sel.getAttribute("id") || "",
            selectedValue: sel.value || "",
            selectedText: (selectedOpt?.textContent || "").replace(/\s+/g, " ").trim(),
            options: Array.from(sel.options)
              .slice(0, 60)
              .map((o) => ({
                value: o.value || "",
                text: (o.textContent || "").replace(/\s+/g, " ").trim(),
              })),
          };
        });

      return {
        url: pageUrl,
        title: doc.title || "",
        forms,
        excelLinks,
        subjectPageLinks,
        selectControls,
        tableHeaders,
        tableRows,
      };
    }

    const activePage = extractPageArtifacts(document, activeUrl);

    const allNavLinks = Array.from(document.querySelectorAll("a[href]"))
      .map((a) => ({
        text: (a.textContent || "").replace(/\s+/g, " ").trim(),
        href: a.getAttribute("href") || "",
        absUrl: resolveAbs(a.getAttribute("href") || "", activeUrl),
      }))
      .filter((l) => l.absUrl && l.absUrl.startsWith(origin) && !/logout|keluar/i.test(l.href));

    const findMenuUrl = (regex) => {
      const hit = allNavLinks.find((l) => regex.test(`${l.text} ${l.href}`));
      return hit ? hit.absUrl : null;
    };

    const routeUrls = {
      siswa: findMenuUrl(/data_siswa|siswa_walas|peserta.?didik|data siswa/i),
      tp: findMenuUrl(/tujuan_pembelajaran|tujuan.?pembelajaran|\btp\b/i),
      nilai: findMenuUrl(/import_nilai|nilai_akhir|input_nilai|nilai.?rapor|penilaian/i),
      ekskul: findMenuUrl(/ekskul|ekstrakurikuler/i),
      absensi: findMenuUrl(/absen|kehadiran|catatan.?walas|catatan.?guru|kenaikan/i),
    };

    const pages = { active: activePage };
    const fetchedCache = new Map();
    fetchedCache.set(activeUrl, activePage);

    async function fetchAndParse(url) {
      if (!url) return null;
      if (fetchedCache.has(url)) return fetchedCache.get(url);
      try {
        const res = await fetch(url, { credentials: "include", redirect: "follow" });
        const finalUrl = res.url || url;
        if (!res.ok) return null;
        if (finalUrl.toLowerCase().includes("/login") && !url.toLowerCase().includes("/login")) {
          return { sessionExpired: true };
        }
        const html = await res.text();
        const doc = new DOMParser().parseFromString(html, "text/html");
        const parsed = extractPageArtifacts(doc, finalUrl);
        fetchedCache.set(url, parsed);
        fetchedCache.set(finalUrl, parsed);
        return parsed;
      } catch {
        return null;
      }
    }

    for (const [key, url] of Object.entries(routeUrls)) {
      if (!url) continue;
      const parsed = await fetchAndParse(url);
      if (parsed && parsed.sessionExpired) {
        return { ok: false, sessionExpired: true, error: "Sesi login guru habis saat memindai menu e-Rapor." };
      }
      if (parsed) {
        pages[key] = parsed;
      }
    }

    // Crawl sub-pages (per subject/class) for nilai & tp if excelLinks haven't been discovered directly (up to 30 links)
    for (const sectionKey of ["nilai", "tp"]) {
      const sec = pages[sectionKey];
      if (!sec || sec.excelLinks.length > 0 || sec.subjectPageLinks.length === 0) continue;
      const subLinks = sec.subjectPageLinks.slice(0, 30);
      for (const sub of subLinks) {
        const subParsed = await fetchAndParse(sub.absUrl);
        if (subParsed && !subParsed.sessionExpired) {
          if (subParsed.excelLinks.length > 0) {
            sec.excelLinks.push(
              ...subParsed.excelLinks.map((ex) => ({
                ...ex,
                contextText: `${sub.contextText} · ${ex.contextText}`.slice(0, 260),
              }))
            );
          }
          if (subParsed.forms.some((f) => f.hasFileInput)) {
            sec.forms.push(
              ...subParsed.forms
                .filter((f) => f.hasFileInput)
                .map((f) => ({
                  ...f,
                  contextText: `${sub.contextText} · ${f.contextText}`.slice(0, 260),
                }))
            );
          }
        }
      }
    }

    return {
      ok: true,
      origin,
      scannedAt: new Date().toISOString(),
      routeUrls,
      pages,
    };
  })();
}

function fetchTpForSubjectScript(params) {
  return (async () => {
    const { tpUrl, subjectName, subjectCode, dapodikCode, className } = params || {};
    const origin = window.location.origin;
    const baseUrl = tpUrl || window.location.href;

    const norm = (s) =>
      String(s || "")
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

    const targetAliases = [norm(subjectName), norm(subjectCode), norm(dapodikCode)].filter(
      (x) => x.length >= 2
    );
    const addAlias = (re, list) => {
      if (re.test(norm(subjectName) + " " + norm(subjectCode) + " " + norm(dapodikCode))) {
        list.forEach((a) => targetAliases.push(a));
      }
    };
    addAlias(/bahasa indonesia|\bbin\b|\bbind\b|\bind\b/, ["bahasa indonesia", "b indonesia", "b indo", "bin", "bind"]);
    addAlias(/pancasila|\bppkn\b|\bpkn\b/, ["pendidikan pancasila", "ppkn", "pkn", "kewarganegaraan"]);
    addAlias(/matematika|\bmtk\b|\bmat\b/, ["matematika", "mtk", "mat"]);
    addAlias(/ipas|ilmu pengetahuan alam|\bipa\b|\bips\b/, ["ipas", "ilmu pengetahuan alam dan sosial", "ipa", "ips"]);
    addAlias(/agama islam|\bpai\b|budi pekerti/, ["pendidikan agama islam", "agama islam", "pai"]);
    addAlias(/pjok|jasmani|olahraga/, ["pjok", "penjas", "pendidikan jasmani"]);
    addAlias(/seni|\bsbdp\b/, ["seni rupa", "seni musik", "seni tari", "seni teater", "seni budaya", "sbdp", "seni"]);
    addAlias(/inggris|\bbig\b|\bing\b/, ["bahasa inggris", "b inggris", "inggris"]);
    addAlias(/jawa/, ["bahasa jawa", "b jawa", "jawa"]);
    addAlias(/sunda/, ["bahasa sunda", "b sunda", "sunda"]);

    const scoreSubjectText = (rawText) => {
      const h = norm(rawText);
      if (!h) return 0;
      let sc = 0;
      for (const al of targetAliases) {
        if (h === al) sc += 100;
        else if (h.includes(al)) sc += al.length >= 5 ? 60 : 25;
      }
      if (className && h.includes(norm(className))) sc += 10;
      return sc;
    };

    const resolveAbs = (rawHref, currentUrl) => {
      try {
        return new URL(rawHref, currentUrl).href;
      } catch {
        return "";
      }
    };

    const fetchDoc = async (url, options = {}) => {
      const res = await fetch(url, { credentials: "include", redirect: "follow", ...options });
      const finalUrl = res.url || url;
      if (finalUrl.toLowerCase().includes("/login") && !url.toLowerCase().includes("/login")) {
        return { sessionExpired: true };
      }
      if (!res.ok) return { error: `HTTP ${res.status}`, finalUrl };
      const html = await res.text();
      return {
        finalUrl,
        doc: new DOMParser().parseFromString(html, "text/html"),
      };
    };

    const extractTpArtifacts = (doc, pageUrl) => {
      const forms = Array.from(doc.querySelectorAll("form")).map((f, idx) => {
        const absAction = resolveAbs(f.getAttribute("action") || pageUrl, pageUrl) || pageUrl;
        const fileInput = f.querySelector('input[type="file"]');
        const hiddenFields = {};
        f.querySelectorAll('input[type="hidden"]').forEach((inp) => {
          if (inp.name) hiddenFields[inp.name] = inp.value || "";
        });
        const contextText = (f.closest("tr, .card, .box, .panel, section")?.textContent || "")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 220);
        return {
          index: idx,
          action: absAction,
          method: (f.getAttribute("method") || "POST").toUpperCase(),
          hasFileInput: Boolean(fileInput),
          fileFieldName: fileInput?.getAttribute("name") || "file",
          hiddenFields,
          contextText,
        };
      });

      const anchors = Array.from(doc.querySelectorAll("a[href]"))
        .map((a) => {
          const href = a.getAttribute("href") || "";
          const absUrl = resolveAbs(href, pageUrl);
          const text = (a.textContent || "").replace(/\s+/g, " ").trim();
          const row = a.closest("tr, .card, .box, li");
          const contextText = (row?.textContent || text).replace(/\s+/g, " ").trim().slice(0, 240);
          return { text, href, absUrl, contextText };
        })
        .filter((l) => l.absUrl && l.absUrl.startsWith(origin) && !/logout|keluar|login/i.test(l.href));

      const excelLinks = anchors.filter((l) =>
        /f_tp|tujuan|download|export|format|template|\.xlsx/i.test(`${l.text} ${l.href}`)
      );

      const tables = Array.from(doc.querySelectorAll("table"));
      let bestTable = null;
      let bestCount = -1;
      for (const t of tables) {
        const cnt = t.querySelectorAll("tbody tr").length || t.querySelectorAll("tr").length;
        if (cnt > bestCount) {
          bestTable = t;
          bestCount = cnt;
        }
      }

      let tableHeaders = [];
      let tableRows = [];
      if (bestTable) {
        tableHeaders = Array.from(
          bestTable.querySelectorAll("thead tr:last-child th, thead tr:last-child td")
        ).map((c) => (c.textContent || "").replace(/\s+/g, " ").trim());
        const trList = Array.from(bestTable.querySelectorAll("tbody tr"));
        const rowsSrc = trList.length > 0 ? trList : Array.from(bestTable.querySelectorAll("tr")).slice(1);
        tableRows = rowsSrc
          .slice(0, 150)
          .map((tr) =>
            Array.from(tr.querySelectorAll("td, th")).map((c) =>
              (c.textContent || "").replace(/\s+/g, " ").trim()
            )
          )
          .filter((r) => r.length > 0 && r.some((v) => v !== ""));
      }

      const selectedSubjectTexts = Array.from(doc.querySelectorAll("select"))
        .map((sel) => {
          const opt = sel.options[sel.selectedIndex];
          return (opt?.textContent || "").replace(/\s+/g, " ").trim();
        })
        .filter(Boolean);
      const headingText = Array.from(doc.querySelectorAll("h1, h2, h3, h4, .card-title, .box-title"))
        .map((el) => (el.textContent || "").replace(/\s+/g, " ").trim())
        .filter(Boolean)
        .slice(0, 3)
        .join(" · ");

      return {
        finalUrl: pageUrl,
        title: doc.title || "",
        detectedSubjectLabel: [headingText, ...selectedSubjectTexts].filter(Boolean).join(" | ").slice(0, 200),
        excelLinks,
        forms,
        tableHeaders,
        tableRows,
      };
    };

    const firstRes = await fetchDoc(baseUrl);
    if (firstRes.sessionExpired) {
      return { ok: false, sessionExpired: true, error: "Sesi login guru di Tab e-Rapor sudah habis." };
    }
    if (firstRes.error || !firstRes.doc) {
      return { ok: false, error: firstRes.error || "Gagal membaca halaman Tujuan Pembelajaran di e-Rapor." };
    }

    let activeDoc = firstRes.doc;
    let activeUrl = firstRes.finalUrl;

    // 1. Cari sub-link <a href> yang cocok dengan mapel target
    const pageLinks = Array.from(activeDoc.querySelectorAll("a[href]"))
      .map((a) => {
        const href = a.getAttribute("href") || "";
        const absUrl = resolveAbs(href, activeUrl);
        const text = (a.textContent || "").replace(/\s+/g, " ").trim();
        const ctx = (a.closest("tr, .card, .box, li")?.textContent || text).replace(/\s+/g, " ").trim();
        return { href, absUrl, text, ctx, sc: scoreSubjectText(`${text} ${href} ${ctx}`) };
      })
      .filter(
        (l) =>
          l.absUrl &&
          l.absUrl.startsWith(origin) &&
          l.sc >= 45 &&
          !/logout|keluar|login/i.test(l.href) &&
          !/\.xlsx|download|export|format|template|f_tp/i.test(`${l.text} ${l.href}`)
      )
      .sort((a, b) => b.sc - a.sc);

    if (pageLinks[0] && pageLinks[0].absUrl !== activeUrl) {
      const subRes = await fetchDoc(pageLinks[0].absUrl);
      if (subRes.sessionExpired) {
        return { ok: false, sessionExpired: true, error: "Sesi login guru habis." };
      }
      if (subRes.doc) {
        activeDoc = subRes.doc;
        activeUrl = subRes.finalUrl;
      }
    } else {
      // 2. Cari <select> filter mapel & submit di latar belakang bila tersedia
      const selects = Array.from(activeDoc.querySelectorAll("select"));
      let bestSel = null;
      let bestOpt = null;
      let bestOptScore = 0;
      for (const sel of selects) {
        for (const opt of Array.from(sel.options)) {
          if (!opt.value) continue;
          const sc = scoreSubjectText(opt.textContent || "");
          if (sc > bestOptScore) {
            bestOptScore = sc;
            bestSel = sel;
            bestOpt = opt;
          }
        }
      }

      if (bestSel && bestOpt && bestOptScore >= 45 && bestSel.value !== bestOpt.value) {
        bestSel.value = bestOpt.value;
        bestOpt.selected = true;
        const form = bestSel.closest("form");
        const paramName = bestSel.getAttribute("name") || bestSel.getAttribute("id") || "mapel_id";
        if (form) {
          const method = (form.getAttribute("method") || "GET").toUpperCase();
          const actionUrl = resolveAbs(form.getAttribute("action") || activeUrl, activeUrl) || activeUrl;
          const fd = new FormData(form);
          fd.set(paramName, bestOpt.value);
          if (method === "POST") {
            const subRes = await fetchDoc(actionUrl, { method: "POST", body: fd });
            if (subRes.doc) {
              activeDoc = subRes.doc;
              activeUrl = subRes.finalUrl;
            }
          } else {
            const u = new URL(actionUrl);
            fd.forEach((v, k) => u.searchParams.set(k, String(v)));
            const subRes = await fetchDoc(u.href);
            if (subRes.doc) {
              activeDoc = subRes.doc;
              activeUrl = subRes.finalUrl;
            }
          }
        } else {
          const u = new URL(activeUrl);
          u.searchParams.set(paramName, bestOpt.value);
          const subRes = await fetchDoc(u.href);
          if (subRes.doc) {
            activeDoc = subRes.doc;
            activeUrl = subRes.finalUrl;
          }
        }
      }
    }

    const artifacts = extractTpArtifacts(activeDoc, activeUrl);
    return { ok: true, ...artifacts };
  })();
}

function fillAttendanceInDoc(doc, rows) {
  const tables = Array.from(doc.querySelectorAll("table"));
  let best = null;
  let bestScore = -1;
  for (const t of tables) {
    const trs = t.querySelectorAll("tbody tr");
    const inputs = t.querySelectorAll("input, textarea, select").length;
    const score = trs.length * 2 + inputs;
    if (score > bestScore && trs.length > 0) {
      best = t;
      bestScore = score;
    }
  }
  if (!best) return { matchedCount: 0, form: null };

  const normalize = (s) =>
    String(s || "")
      .toLowerCase()
      .replace(/[.,'`]/g, "")
      .replace(/\s+/g, " ")
      .trim();

  const trs = Array.from(best.querySelectorAll("tbody tr"));
  let matchedCount = 0;

  for (const item of rows) {
    const targetNisn = String(item.nisn || "").trim();
    const targetName = normalize(item.name);
    const tr = trs.find((r) => {
      const txt = r.textContent || "";
      if (targetNisn && txt.includes(targetNisn)) return true;
      if (targetName && normalize(txt).includes(targetName)) return true;
      return false;
    });
    if (!tr) continue;

    const numOrTextInputs = Array.from(
      tr.querySelectorAll('input[type="number"], input[type="text"]:not([readonly]):not([disabled])')
    );
    const sakitInp =
      tr.querySelector('input[name*="sakit" i]') || numOrTextInputs[0] || null;
    const izinInp =
      tr.querySelector('input[name*="izin" i]') || numOrTextInputs[1] || null;
    const alpaInp =
      tr.querySelector('input[name*="alpa" i], input[name*="tanpa" i]') ||
      numOrTextInputs[2] ||
      null;
    const noteEl =
      tr.querySelector('textarea, input[name*="catatan" i]') ||
      numOrTextInputs[3] ||
      null;
    const promoSel = tr.querySelector("select");

    const setVal = (el, val) => {
      if (!el || val === undefined || val === null) return;
      el.value = String(val);
      el.setAttribute("value", String(val));
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    };

    setVal(sakitInp, item.sick ?? 0);
    setVal(izinInp, item.permission ?? 0);
    setVal(alpaInp, item.absent ?? 0);
    if (noteEl && item.note !== undefined && item.note !== null) {
      setVal(noteEl, item.note);
    }
    if (promoSel && item.promotion) {
      const normPromo = normalize(item.promotion);
      const opt = Array.from(promoSel.options).find((o) =>
        normalize(o.textContent).includes(normPromo) || normalize(o.value).includes(normPromo)
      );
      if (opt) setVal(promoSel, opt.value);
    }
    matchedCount++;
  }

  return { matchedCount, form: best.closest("form") || doc.querySelector("form") };
}

function fillAttendancePageScript(rows) {
  const res = fillAttendanceInDoc(document, rows);
  return {
    ok: res.matchedCount > 0,
    filledCount: res.matchedCount,
    error:
      res.matchedCount === 0
        ? "Tidak ditemukan tabel input absensi/catatan yang cocok pada halaman Tab e-Rapor."
        : undefined,
  };
}

function submitAttendanceFormScript(params) {
  return (async () => {
    const { pageUrl, rows } = params;
    const started = Date.now();
    const res = await fetch(pageUrl, { credentials: "include", redirect: "follow" });
    const finalUrl = res.url || pageUrl;
    if (!res.ok) {
      return { ok: false, error: `Gagal membuka halaman absensi (${res.status}).` };
    }
    if (finalUrl.toLowerCase().includes("/login") && !pageUrl.toLowerCase().includes("/login")) {
      return { ok: false, sessionExpired: true, error: "Sesi login guru di Tab e-Rapor sudah habis." };
    }

    const html = await res.text();
    const doc = new DOMParser().parseFromString(html, "text/html");
    const { matchedCount, form } = fillAttendanceInDoc(doc, rows);
    if (!form || matchedCount === 0) {
      return {
        ok: false,
        needsActiveTabFill: true,
        error: "Halaman absensi memakai form dinamis; buka Tab e-Rapor menu Kehadiran lalu klik Isi Langsung.",
      };
    }

    const rawAction = form.getAttribute("action") || finalUrl;
    const absAction = new URL(rawAction, finalUrl).href;
    const method = (form.getAttribute("method") || "POST").toUpperCase();
    const fd = new FormData(form);

    const postRes = await fetch(absAction, {
      method,
      body: fd,
      credentials: "include",
      redirect: "follow",
    });
    const postUrl = postRes.url || absAction;
    if (postUrl.toLowerCase().includes("/login")) {
      return { ok: false, sessionExpired: true, error: "Sesi login guru habis saat menyimpan absensi." };
    }

    return {
      ok: postRes.ok,
      filledCount: matchedCount,
      latencyMs: Date.now() - started,
      error: postRes.ok ? undefined : `Server e-Rapor menolak simpan absensi (HTTP ${postRes.status}).`,
    };
  })();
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

    if (action === "DISCOVER_ERAPOR_MAP") {
      const res = await chrome.scripting.executeScript({
        target: { tabId: payload.tabId },
        func: discoverEraporSiteMapScript,
      });
      const out = res[0]?.result;
      return { ok: Boolean(out?.ok), data: out, error: out?.error };
    }

    if (action === "FETCH_TP_FOR_SUBJECT") {
      const res = await chrome.scripting.executeScript({
        target: { tabId: payload.tabId },
        func: fetchTpForSubjectScript,
        args: [payload],
      });
      const out = res[0]?.result;
      return { ok: Boolean(out?.ok), data: out, error: out?.error };
    }

    if (action === "FILL_ATTENDANCE_PAGE") {
      const res = await chrome.scripting.executeScript({
        target: { tabId: payload.tabId },
        func: fillAttendancePageScript,
        args: [payload.rows || []],
      });
      const out = res[0]?.result;
      return { ok: Boolean(out?.ok), data: out, error: out?.error };
    }

    if (action === "SUBMIT_ATTENDANCE_FORM") {
      const res = await chrome.scripting.executeScript({
        target: { tabId: payload.tabId },
        func: submitAttendanceFormScript,
        args: [payload],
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
