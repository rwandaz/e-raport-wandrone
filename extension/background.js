const tabSchoolIdentityCache = new Map();
const originSchoolIdentityCache = new Map();

function normalizeIdentityText(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function getCachedSchoolIdentity(tabId, origin, teacherName) {
  const tabKey = `${tabId}|${origin}`;
  const entry = tabSchoolIdentityCache.get(tabKey) || originSchoolIdentityCache.get(origin);
  if (!entry) return null;
  const curT = normalizeIdentityText(teacherName);
  const cachedT = normalizeIdentityText(entry.teacherName);
  if (curT && cachedT && curT !== cachedT) return null;
  return entry;
}

function setCachedSchoolIdentity(tabId, origin, data) {
  if (!origin || (!data?.npsn && !data?.schoolName)) return;
  const prev = tabSchoolIdentityCache.get(`${tabId}|${origin}`) || originSchoolIdentityCache.get(origin);
  const next = {
    npsn: data.npsn || (prev && prev.npsn) || "",
    schoolName: data.schoolName || (prev && prev.schoolName) || "",
    teacherName: data.teacherName || (prev && prev.teacherName) || "",
    updatedAt: Date.now(),
  };
  tabSchoolIdentityCache.set(`${tabId}|${origin}`, next);
  originSchoolIdentityCache.set(origin, next);
}

function clearCachedSchoolIdentity(tabId, origin) {
  if (origin) {
    tabSchoolIdentityCache.delete(`${tabId}|${origin}`);
    originSchoolIdentityCache.delete(origin);
  }
}

function classifyHost(urlStr) {
  try {
    const u = new URL(urlStr);
    const h = u.hostname.toLowerCase();
    if (h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "[::1]") return "localhost";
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

function isAllowedWandroneUrl(urlStr) {
  try {
    const u = new URL(urlStr);
    const h = u.hostname.toLowerCase();
    if (u.protocol === "https:" && (h === "eraport.wandrone.web.id" || h === "rwandaz.github.io")) {
      return true;
    }
    if (
      (u.protocol === "http:" || u.protocol === "https:") &&
      (h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "[::1]")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function isSameOriginUrl(urlA, urlB) {
  try {
    return new URL(urlA).origin === new URL(urlB).origin;
  } catch {
    return false;
  }
}

function isAuthorizedSender(sender) {
  if (!sender || sender.id !== chrome.runtime.id) return false;
  // Popup / extension page sendiri
  if (!sender.tab) return true;
  // Hanya top-level frame (tolak iframe tersembunyi)
  if (typeof sender.frameId === "number" && sender.frameId !== 0) return false;
  // Content script di tab WanDrone resmi
  return isAllowedWandroneUrl(sender.url || sender.tab.url || "");
}

function shouldProbeCandidateTab(tab) {
  if (!tab?.id || !isInspectableHttpUrl(tab.url)) return false;
  if (isAllowedWandroneUrl(tab.url)) {
    // Jangan scan tab WanDrone (kecuali localhost yang mungkin juga host e-Rapor di port berbeda)
    try {
      const u = new URL(tab.url);
      const h = u.hostname.toLowerCase();
      if (h === "eraport.wandrone.web.id" || h === "rwandaz.github.io") return false;
    } catch {
      return false;
    }
  }
  const hostType = classifyHost(tab.url);
  if (hostType === "localhost" || hostType === "radmin_vpn" || hostType === "lan") {
    return true;
  }
  // Untuk host publik (termasuk HTTPS), hanya probe jika URL atau judul sudah mengindikasikan e-Rapor/Dapodik
  const hint = `${tab.url || ""} ${tab.title || ""}`;
  return /e-?rapor|dapodik|rapor.?sd|walas/i.test(hint);
}

function withTimeout(promise, ms, fallbackVal = null) {
  return new Promise((resolve) => {
    let done = false;
    const timer = setTimeout(() => {
      if (!done) {
        done = true;
        resolve(fallbackVal);
      }
    }, ms);
    promise
      .then((val) => {
        if (!done) {
          done = true;
          clearTimeout(timer);
          resolve(val);
        }
      })
      .catch(() => {
        if (!done) {
          done = true;
          clearTimeout(timer);
          resolve(fallbackVal);
        }
      });
  });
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
  const origin = window.location.origin;
  const pathname = window.location.pathname.toLowerCase();

  // Deteksi login yang lebih akurat (termasuk halaman login di root "/" dengan tombol "Masuk")
  const visiblePasswordInput = Array.from(
    document.querySelectorAll('input[type="password"]:not([disabled])')
  ).find((el) => {
    const style = window.getComputedStyle(el);
    return style.display !== "none" && style.visibility !== "hidden" && el.offsetParent !== null;
  });
  const hasLogoutOrSidebar = Boolean(
    document.querySelector(
      'a[href*="logout" i], a[href*="keluar" i], .main-sidebar, .sidebar-menu, nav.sidebar'
    )
  );
  const urlLooksLogin =
    pathname.includes("login") ||
    pathname.includes("auth") ||
    pathname.endsWith("/masuk") ||
    pathname === "/masuk";
  const isChangePasswordPage = /ubah.?password|ganti.?sandi|profil|pengaturan/i.test(
    `${pathname} ${title}`
  );
  const loggedIn = !(
    visiblePasswordInput &&
    !isChangePasswordPage &&
    (urlLooksLogin || !hasLogoutOrSidebar || /login|masuk|sign\s*in/i.test(bodyText))
  );

  const looksLikeErapor =
    /e-?rapor|dapodik|tujuan pembelajaran|rombongan belajar|walas|capaian kompetensi/i.test(
      `${title} ${url} ${bodyText}`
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

  // Extract NPSN (8 digit) jika tampil pada halaman (teks, input, atau sel tabel)
  const npsnMatch = bodyText.match(/NPSN\s*[:\-]?\s*(\d{8})\b/i);
  let npsn = npsnMatch ? npsnMatch[1] : "";
  if (!npsn) {
    const npsnInp = document.querySelector('input[name*="npsn" i], input[id*="npsn" i]');
    const val = (npsnInp?.value || "").replace(/[^0-9]/g, "");
    if (/^\d{8}$/.test(val)) npsn = val;
  }
  if (!npsn) {
    for (const tr of Array.from(document.querySelectorAll("tr"))) {
      const cells = Array.from(tr.querySelectorAll("th, td"));
      if (cells.length >= 2 && /\bnpsn\b/i.test(cells[0].textContent || "")) {
        const m = (cells[cells.length - 1].textContent || "").match(/\b(\d{8})\b/);
        if (m) {
          npsn = m[1];
          break;
        }
      }
    }
  }

  // Extract school name line-by-line (never cross newlines like "e-Rapor SD\nDashboard")
  const schoolName = (() => {
    const rawFooter = (
      document.querySelector("footer, .main-footer, .brand-text, .navbar-brand, header")?.innerText || ""
    ).slice(0, 1200);
    const candidateLines = `${title}\n${rawFooter}\n${bodyText}`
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
        .replace(
          /^(?:uptd?[ \t]+(?:satuan[ \t]+pendidikan[ \t]+)?)?(?:sd[ \t]*n(?:egeri)?|sdn|sdk|sd[ \t]+(?:negeri|swasta|it|inpres|katolik|kristen|muhammadiyah|ma['’]?arif|islam|plus|terpadu)|sds|sdit|min|mis|mi|sd)[ \t]+/i,
          ""
        )
        .trim();
      if (!tail || tail.length < 2) return false;
      const tailWords = tail.split(/\s+/).filter(Boolean);
      if (tailWords.every((w) => fakeTailRe.test(w))) return false;
      return true;
    };

    const schInp = document.querySelector(
      'input[name*="nama_sekolah" i], input[id*="nama_sekolah" i], input[name*="sekolah" i]'
    );
    if (schInp?.value) {
      const c = cleanMatch(schInp.value);
      if (isValidSchoolCandidate(c)) return c;
    }

    for (const tr of Array.from(document.querySelectorAll("tr"))) {
      const cells = Array.from(tr.querySelectorAll("th, td"));
      if (cells.length < 2) continue;
      const lbl = (cells[0].textContent || "").replace(/\s+/g, " ").trim().toLowerCase();
      const valText = (cells[cells.length - 1].textContent || "").replace(/^[:\s]+/, "").replace(/\s+/g, " ").trim();
      if (/(nama\s+sekolah|satuan\s+pendidikan|nama\s+lembaga)/i.test(lbl)) {
        const c = cleanMatch(valText);
        if (isValidSchoolCandidate(c)) return c;
      }
    }

    const priorityPatterns = [
      /\b((?:UPTD?[ \t]+(?:SATUAN[ \t]+PENDIDIKAN[ \t]+)?)?(?:SD[ \t]*N(?:EGERI)?|SDN|SDK|SD[ \t]+(?:NEGERI|SWASTA|IT|INPRES|KATOLIK|KRISTEN|MUHAMMADIYAH|MA['’]?ARIF|ISLAM|PLUS|TERPADU)|SDS|SDIT|MIN|MIS|MI)[ \t]+[A-Z0-9][^\r\n|•;]{1,60})/gi,
      /\b(SD[ \t]+[A-Za-z0-9][A-Za-z0-9.''’\- \t]{2,55})/gi,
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

  // Extract semester / academic year text — prioritaskan header/navbar/sidebar agar tidak tercemar isi tabel TP
  const chromeText = Array.from(
    document.querySelectorAll("header, .main-header, .navbar, aside, .main-sidebar, .content-header, h1, h2")
  )
    .map((el) => el.innerText || "")
    .join("\n")
    .slice(0, 3000);
  const scanSources = [chromeText, bodyText];

  let yearLabel = "";
  let semester = null;
  for (const src of scanSources) {
    if (!src) continue;
    const semMatch = src.match(
      /(20\d{2}\s*\/\s*20\d{2})\s*[-–|•,(\s]*(?:Semester\s*|Smt\.?\s*)?(Ganjil|Genap|[12])\b/i
    );
    if (semMatch) {
      yearLabel = semMatch[1].replace(/\s+/g, "");
      const sRaw = semMatch[2].toLowerCase();
      semester = sRaw.includes("genap") || sRaw === "2" ? 2 : 1;
      break;
    }
    if (!yearLabel) {
      const yrOnly = src.match(/(?:Tahun\s*(?:Ajaran|Pelajaran)|Tapel|TA)\s*[:\-]?\s*(20\d{2}\s*\/\s*20\d{2})/i);
      if (yrOnly) yearLabel = yrOnly[1].replace(/\s+/g, "");
    }
    if (semester === null && src === chromeText) {
      const smOnly = src.match(/Semester\s*[:\-]?\s*(Ganjil|Genap|1|2)\b/i);
      if (smOnly) {
        const sRaw = smOnly[1].toLowerCase();
        semester = sRaw === "genap" || sRaw === "2" ? 2 : 1;
      }
    }
    if (yearLabel && semester !== null) break;
  }

  // Scan navigation links (same-origin & non-logout)
  const links = Array.from(document.querySelectorAll("a[href]"))
    .map((a) => {
      const href = a.getAttribute("href") || "";
      let absUrl = "";
      let pathPart = "";
      try {
        if (href && !href.startsWith("#") && !href.startsWith("javascript:")) {
          const parsed = new URL(href, url);
          absUrl = parsed.href;
          pathPart = `${parsed.pathname}${parsed.search}`;
        }
      } catch {
        absUrl = "";
      }
      return {
        text: (a.textContent || "").replace(/\s+/g, " ").trim(),
        href,
        pathPart,
        absUrl,
      };
    })
    .filter(
      (l) => {
        if (!l.absUrl || /logout|keluar/i.test(l.pathPart)) return false;
        try {
          return new URL(l.absUrl).origin === origin;
        } catch {
          return false;
        }
      }
    );

  const collectCandidates = (regexList, excludeRegex) => {
    const out = [];
    const seen = new Set();
    for (const regex of regexList) {
      for (const l of links) {
        if (!l.absUrl || seen.has(l.absUrl)) continue;
        if (/\.(xlsx?|pdf|docx?|zip|rar)(\?|$)/i.test(l.pathPart)) continue;
        const hay = `${l.text} ${l.pathPart}`;
        if (!regex.test(hay)) continue;
        if (excludeRegex && excludeRegex.test(hay)) continue;
        seen.add(l.absUrl);
        out.push({ label: l.text || l.href, url: l.absUrl });
        if (out.length >= 6) return out;
      }
    }
    return out;
  };

  const routeSpecs = {
    siswa: {
      rules: [/data_siswa|siswa_walas|peserta.?didik|data.?siswa/i],
      exclude: /cetak|rekap|pdf|hapus|delete/i,
    },
    tp: {
      rules: [/import.?tp|impor.?tp|unggah.?tp/i, /tujuan_pembelajaran|tujuan.?pembelajaran|\btp\b/i],
      exclude: /cetak|rekap|pdf|hapus|delete/i,
    },
    nilai: {
      rules: [
        /input.?nil|input_nil_rapor|nilai_akhir|nilai.?sumatif|nilai.?rapor|\bpenilaian\b/i,
        /import.?nil|impor.?nil|import_nil_rapor|unggah.?nil/i,
        /download.?nil|format.?nil|template.?nil/i,
      ],
      exclude: /ekskul|ekstrakurikuler|cetak|rekap|leger|status.?nil|kirim.?nil|terkirim|perkembangan|grafik|statistik|pdf/i,
    },
    deskripsi: {
      rules: [
        /proses.?deskripsi|edit.?deskripsi|input.?deskripsi|lihat.?deskripsi|capaian.?kompetensi|deskripsi.?nilai|deskripsi.?rapor/i,
      ],
      exclude: /ekskul|kokurikuler|cetak|rekap|leger|pdf|hapus|delete/i,
    },
    ekskul: {
      rules: [/import.?ekskul|impor.?ekskul|unggah.?ekskul|import.?ekstra/i, /ekskul|ekstrakurikuler/i],
      exclude: /cetak|rekap|pdf|hapus|delete/i,
    },
    absensi: {
      rules: [
        /input.?absen|input.?kehadiran|input.?ketidakhadiran|absen.?walas|absensi.?walas|ketidakhadiran/i,
        /kehadiran|presensi|absensi|\babsen\b/i,
        /catatan.?walas|catatan.?wali|perkembangan.?siswa/i,
      ],
      exclude: /cetak|rekap|pdf|grafik|statistik/i,
    },
    catatan: {
      rules: [/catatan.?walas|catatan.?wali|catatan.?guru/i],
      exclude: /cetak|rekap|pdf/i,
    },
    kenaikan: {
      rules: [/kenaikan|kelulusan/i],
      exclude: /cetak|rekap|pdf/i,
    },
    kokurikuler: {
      rules: [/kokurikuler|\bp5\b|projek.?profil|profil.?lulusan|profil.?pelajar/i],
      exclude: /cetak|rekap|pdf/i,
    },
    profil: {
      rules: [
        /profil.?sekolah|data.?sekolah|identitas.?sekolah|ref.?sekolah|setting.?sekolah/i,
        /dashboard|beranda|\bhome\b/i,
        /\bsekolah\b|\bprofil\b/i,
      ],
      exclude: /ubah.?password|ganti.?password|cetak|rekap|pdf|siswa|guru|ekskul|nilai|absen|lulusan|kokurikuler|projek|\bp5\b/i,
    },
  };

  const detectedRoutes = {};
  const candidateRoutes = {};
  for (const [k, spec] of Object.entries(routeSpecs)) {
    const items = collectCandidates(spec.rules, spec.exclude);
    detectedRoutes[k] = items[0] || null;
    candidateRoutes[k] = items.map((x) => x.url);
  }

  // Sertakan link brand/logo (AdminLTE .brand-link / .navbar-brand) karena umumnya mengarah langsung ke Dashboard/root e-Rapor
  const brandUrls = Array.from(
    document.querySelectorAll("a.brand-link[href], a.navbar-brand[href], .logo a[href], .main-header a.logo[href]")
  )
    .map((a) => {
      try {
        const href = a.getAttribute("href") || "";
        if (!href || href.startsWith("#") || href.startsWith("javascript:")) return "";
        const u = new URL(href, url);
        return u.origin === origin && !/logout|keluar/i.test(u.pathname) ? u.href : "";
      } catch {
        return "";
      }
    })
    .filter(Boolean);
  for (const bu of brandUrls) {
    if (!candidateRoutes.profil.includes(bu)) {
      candidateRoutes.profil.push(bu);
    }
  }

  const hasEraporMenuSignal = Boolean(
    detectedRoutes.siswa ||
      detectedRoutes.tp ||
      detectedRoutes.nilai ||
      detectedRoutes.ekskul ||
      detectedRoutes.catatan ||
      detectedRoutes.kokurikuler
  );

  // Scan current page upload forms, Excel links, and tables
  const extractCleanFormContext = (f) => {
    const box = f.closest(".modal, .card, .box, .panel, section, tr") || f;
    const clone = box.cloneNode(true);
    clone.querySelectorAll("select, table").forEach((el) => el.remove());
    return (clone.textContent || "").replace(/\s+/g, " ").trim().slice(0, 220);
  };

  const pageMetaCsrf =
    document.querySelector('meta[name="csrf-token"], meta[name="X-CSRF-TOKEN"]')?.getAttribute("content") ||
    document.querySelector('input[type="hidden"][name="_token"]')?.value ||
    "";

  const forms = Array.from(document.querySelectorAll("form")).map((f, idx) => {
    const fileInput = f.querySelector('input[type="file"]');
    const hiddenFields = {};
    f.querySelectorAll('input[type="hidden"]').forEach((inp) => {
      if (inp.name) hiddenFields[inp.name] = inp.value || "";
    });
    f.querySelectorAll("select[name]").forEach((sel) => {
      if (sel.name && !hiddenFields[sel.name] && sel.value) {
        hiddenFields[sel.name] = sel.value;
      }
    });
    if (pageMetaCsrf && !hiddenFields._token) {
      hiddenFields._token = pageMetaCsrf;
    }
    const rawAction = (f.getAttribute("action") || "").trim();
    const resolvedAction = f.action || url;
    return {
      index: idx,
      action: resolvedAction,
      method: (f.getAttribute("method") || "POST").toUpperCase(),
      hasFileInput: Boolean(fileInput),
      fileFieldName: fileInput?.getAttribute("name") || fileInput?.getAttribute("id") || "file",
      hiddenFields,
      contextText: extractCleanFormContext(f),
      pageUrl: url,
      needsModalSubmit: Boolean(
        fileInput && (!rawAction || rawAction === "#" || /^javascript:/i.test(rawAction) || resolvedAction === url)
      ),
    };
  });

  if (!forms.some((f) => f.hasFileInput)) {
    const standaloneFile = document.querySelector('input[type="file"]');
    if (standaloneFile) {
      const hiddenFields = {};
      if (pageMetaCsrf) hiddenFields._token = pageMetaCsrf;
      forms.push({
        index: forms.length,
        action: url,
        method: "POST",
        hasFileInput: true,
        fileFieldName: standaloneFile.getAttribute("name") || standaloneFile.getAttribute("id") || "file",
        hiddenFields,
        contextText: extractCleanFormContext(standaloneFile),
        pageUrl: url,
        needsModalSubmit: true,
      });
    }
  }

  const excelLinks = links
    .filter(
      (l) =>
        !/cetak_rapor|\.pdf(?:\?|$)/i.test(l.pathPart) &&
        (/f_nilai|f_tp|f_ekskul|\.xlsx?(?:\?|$)/i.test(`${l.text} ${l.pathPart}`) ||
          (/download|export|format|template/i.test(`${l.text} ${l.pathPart}`) &&
            !/^\/?(dashboard|home|beranda|profil)\b/i.test(l.pathPart)))
    )
    .slice(0, 25)
    .map(({ text, href, absUrl }) => ({ text, href, absUrl }));

  const tables = Array.from(document.querySelectorAll("table"));
  const primaryTableRows = tables.reduce(
    (max, t) => Math.max(max, t.querySelectorAll("tbody tr").length),
    0
  );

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
    origin,
    pathname,
    title,
    loggedIn,
    looksLikeErapor: looksLikeErapor || hasEraporMenuSignal,
    teacherName,
    schoolName,
    npsn,
    yearLabel,
    semester,
    detectedRoutes,
    candidateRoutes,
    forms,
    excelLinks,
    primaryTableRows,
    activeSelectSummary,
  };
}

function fetchProfileIdentityScript(candidateUrls) {
  return (async () => {
    const fakeTailRe =
      /^(?:dashboard|beranda|home|login|masuk|versi|terbaru|resmi|kurikulum|merdeka|dapodik|kemendikbud|kemdikbud|kemendikdasmen|semester|tahun|ajaran|pelajaran|ganjil|genap|nilai|ekskul|absensi|rapor|leger|cetak|pengaturan|profil|administrator|admin|operator|guru|wali|kelas|user|aplikasi|sistem|menu|berbasis|v?\d+(?:\.\d+)*)$/i;

    const cleanMatch = (raw) =>
      String(raw || "")
        .replace(/^e-?rapor[ \t]+/i, "")
        .replace(/[ \t]+-[ \t]+(?:dashboard|beranda|e-?rapor.*|login.*)$/i, "")
        .replace(/[ \t]+/g, " ")
        .replace(/[-–:\s]+$/, "")
        .trim();

    const isValidSchoolCandidate = (cand) => {
      if (!cand || cand.length < 5 || /^e-?rapor\b/i.test(cand)) return false;
      const tail = cand
        .replace(
          /^(?:uptd?[ \t]+(?:satuan[ \t]+pendidikan[ \t]+)?)?(?:sd[ \t]*n(?:egeri)?|sdn|sdk|sd[ \t]+(?:negeri|swasta|it|inpres|katolik|kristen|muhammadiyah|ma['’]?arif|islam|plus|terpadu)|sds|sdit|min|mis|mi|sd)[ \t]+/i,
          ""
        )
        .trim();
      if (!tail || tail.length < 2) return false;
      const tailWords = tail.split(/\s+/).filter(Boolean);
      if (tailWords.every((w) => fakeTailRe.test(w))) return false;
      return true;
    };

    const extractCleanText = (doc) => {
      if (!doc?.body) return "";
      const clone = doc.body.cloneNode(true);
      clone.querySelectorAll("script, style, noscript, template, svg").forEach((el) => el.remove());
      clone
        .querySelectorAll("tr, td, th, li, p, div, br, h1, h2, h3, h4, h5, h6, dt, dd")
        .forEach((el) => el.appendChild(doc.createTextNode("\n")));
      return (clone.textContent || "").replace(/[ \t]+/g, " ").slice(0, 40000);
    };

    const extractFromDoc = (doc) => {
      const text = extractCleanText(doc);
      let npsn = "";
      let schoolName = "";

      const npsnInp = doc.querySelector('input[name*="npsn" i], input[id*="npsn" i]');
      const inpVal = (npsnInp?.value || "").replace(/[^0-9]/g, "");
      if (/^\d{8}$/.test(inpVal)) npsn = inpVal;

      if (!npsn) {
        const m = text.match(/NPSN\s*[:\-]?\s*(\d{8})\b/i);
        if (m) npsn = m[1];
      }

      const schInp = doc.querySelector(
        'input[name*="nama_sekolah" i], input[id*="nama_sekolah" i], input[name*="sekolah" i]'
      );
      if (schInp?.value) {
        const c = cleanMatch(schInp.value);
        if (isValidSchoolCandidate(c)) schoolName = c;
      }

      for (const tr of Array.from(doc.querySelectorAll("tr"))) {
        const cells = Array.from(tr.querySelectorAll("th, td"));
        if (cells.length < 2) continue;
        const lbl = (cells[0].textContent || "").replace(/\s+/g, " ").trim().toLowerCase();
        const valText = (cells[cells.length - 1].textContent || "").replace(/^[:\s]+/, "").replace(/\s+/g, " ").trim();
        if (!npsn && /\bnpsn\b/i.test(lbl)) {
          const m = valText.match(/\b(\d{8})\b/);
          if (m) npsn = m[1];
        }
        if (!schoolName && /(nama\s+sekolah|satuan\s+pendidikan|nama\s+lembaga)/i.test(lbl)) {
          const c = cleanMatch(valText);
          if (isValidSchoolCandidate(c)) schoolName = c;
        }
      }

      if (!schoolName) {
        const re =
          /\b((?:UPTD?[ \t]+(?:SATUAN[ \t]+PENDIDIKAN[ \t]+)?)?(?:SD[ \t]*N(?:EGERI)?|SDN|SDK|SD[ \t]+(?:NEGERI|SWASTA|IT|INPRES|KATOLIK|KRISTEN|MUHAMMADIYAH|MA['’]?ARIF|ISLAM|PLUS|TERPADU)|SDS|SDIT|MIN|MIS|MI)[ \t]+[A-Z0-9][^\r\n|•;]{1,60})/gi;
        for (const line of `${doc.title || ""}\n${text}`.split(/[\r\n|•]+/)) {
          re.lastIndex = 0;
          const m = re.exec(line.trim());
          if (m) {
            const c = cleanMatch(m[1]);
            if (isValidSchoolCandidate(c)) {
              schoolName = c;
              break;
            }
          }
        }
      }
      return { npsn, schoolName };
    };

    const urls = Array.isArray(candidateUrls) ? candidateUrls.slice(0, 6) : [];
    const results = await Promise.all(
      urls.map(async (u) => {
        try {
          const res = await fetch(u, { credentials: "include", redirect: "follow" });
          if (!res.ok) return null;
          const finalPath = new URL(res.url || u).pathname.toLowerCase();
          if ((finalPath.includes("/login") || finalPath.includes("/auth") || finalPath === "/masuk") && !u.toLowerCase().includes("/login")) {
            return null;
          }
          const html = await res.text();
          if (/<input[^>]+type=["']password["']/i.test(html.slice(0, 10000)) && !/logout|main-sidebar/i.test(html.slice(0, 10000))) {
            return null;
          }
          const doc = new DOMParser().parseFromString(html, "text/html");
          return extractFromDoc(doc);
        } catch {
          return null;
        }
      })
    );

    let foundNpsn = "";
    let foundSchool = "";
    for (const parsed of results) {
      if (!parsed) continue;
      if (!foundNpsn && parsed.npsn) foundNpsn = parsed.npsn;
      if (!foundSchool && parsed.schoolName) foundSchool = parsed.schoolName;
      if (foundNpsn && foundSchool) break;
    }
    return { npsn: foundNpsn, schoolName: foundSchool };
  })();
}

async function inspectTab(tab) {
  const started = Date.now();
  const res = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: probeTabDomScript,
  });
  let info = res && res[0] ? res[0].result : null;
  if (!info || info.isWandrone) return null;

  if (!info.loggedIn) {
    clearCachedSchoolIdentity(tab.id, info.origin);
  } else {
    // Jika login aktif di E-Raport Dapodik tetapi NPSN atau nama sekolah belum tampil di halaman aktif,
    // intip halaman Profil Sekolah / Dashboard untuk mengambil identitas sekolah asli secara paralel.
    if (info.looksLikeErapor && (!info.npsn || !info.schoolName)) {
      const profileUrls = [];
      const pushUrl = (u) => {
        if (u && !profileUrls.includes(u)) profileUrls.push(u);
      };
      for (const u of info.candidateRoutes?.profil || []) {
        pushUrl(u);
      }
      if (info.origin && info.pathname) {
        const segs = info.pathname.split("/").filter(Boolean);
        if (segs.length > 0 && !/^(login|auth|masuk)$/i.test(segs[0])) {
          pushUrl(`${info.origin}/${segs[0]}/`);
          pushUrl(`${info.origin}/${segs[0]}/dashboard`);
        }
      }
      if (info.origin) {
        pushUrl(info.origin + "/");
        pushUrl(info.origin + "/dashboard");
      }
      if (profileUrls.length > 0) {
        try {
          const profRes = await withTimeout(
            chrome.scripting.executeScript({
              target: { tabId: tab.id },
              func: fetchProfileIdentityScript,
              args: [profileUrls],
            }),
            4500,
            null
          );
          const prof = profRes?.[0]?.result;
          if (prof) {
            info = {
              ...info,
              npsn: info.npsn || prof.npsn || "",
              schoolName: info.schoolName || prof.schoolName || "",
            };
          }
        } catch {
          // Ignore profile peek failure
        }
      }
    }

    const cached = getCachedSchoolIdentity(tab.id, info.origin, info.teacherName);
    const npsnDiffersFromCache = Boolean(
      info.npsn && cached?.npsn && info.npsn !== cached.npsn
    );
    if (!npsnDiffersFromCache && cached) {
      info = {
        ...info,
        npsn: info.npsn || cached.npsn || "",
        schoolName: info.schoolName || cached.schoolName || "",
      };
    }
    if (info.npsn || info.schoolName) {
      setCachedSchoolIdentity(tab.id, info.origin, info);
    }
  }

  const latencyMs = Date.now() - started;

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
  const candidates = tabs.filter((t) => shouldProbeCandidateTab(t));
  const results = [];

  // Bounded concurrency (4 tab paralel) dengan batas 6 detik per tab (termasuk intip Profil Sekolah bila perlu)
  const poolSize = 4;
  for (let i = 0; i < candidates.length; i += poolSize) {
    const batch = candidates.slice(i, i + poolSize);
    const inspectedList = await Promise.all(
      batch.map((tab) => withTimeout(inspectTab(tab), 6000, null))
    );
    for (const inspected of inspectedList) {
      if (!inspected) continue;
      const isPrivateOrLocal =
        inspected.hostType === "localhost" ||
        inspected.hostType === "radmin_vpn" ||
        inspected.hostType === "lan";
      if (isPrivateOrLocal || inspected.looksLikeErapor) {
        results.push(inspected);
      }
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

function readActiveTableScript(preferredKind) {
  function extractFlatHeaders(table) {
    const theadRows = Array.from(table.querySelectorAll("thead tr"));
    if (theadRows.length === 0) {
      const firstTr = table.querySelector("tr");
      const thCells = firstTr ? Array.from(firstTr.querySelectorAll("th")) : [];
      if (thCells.length >= 2) {
        return thCells.map((c) => (c.textContent || "").replace(/\s+/g, " ").trim());
      }
      return [];
    }
    const grid = [];
    theadRows.forEach((tr, rIdx) => {
      if (!grid[rIdx]) grid[rIdx] = [];
      let cIdx = 0;
      Array.from(tr.querySelectorAll("th, td")).forEach((cell) => {
        while (grid[rIdx][cIdx] !== undefined) cIdx++;
        const txt = (cell.textContent || "").replace(/\s+/g, " ").trim();
        const rs = Math.max(1, Number(cell.getAttribute("rowspan")) || 1);
        const cs = Math.max(1, Number(cell.getAttribute("colspan")) || 1);
        for (let dr = 0; dr < rs; dr++) {
          if (!grid[rIdx + dr]) grid[rIdx + dr] = [];
          for (let dc = 0; dc < cs; dc++) {
            grid[rIdx + dr][cIdx + dc] = txt;
          }
        }
        cIdx += cs;
      });
    });
    const colCount = grid.reduce((m, r) => Math.max(m, r.length), 0);
    const out = [];
    for (let c = 0; c < colCount; c++) {
      const parts = [];
      for (let r = 0; r < grid.length; r++) {
        const v = (grid[r][c] || "").trim();
        if (v && parts[parts.length - 1] !== v) parts.push(v);
      }
      out.push(parts.join(" ").trim());
    }
    return out;
  }

  function scoreTable(table, headers, kind) {
    const cnt = table.querySelectorAll("tbody tr").length || table.querySelectorAll("tr").length;
    if (cnt === 0) return -999;
    const hdrText = headers.join(" ").toLowerCase();
    const colCount = Math.max(headers.length, table.rows?.[0]?.cells?.length || 0);
    let score = Math.min(cnt, 120) + (table.querySelectorAll("thead tr").length > 0 ? 20 : 0);
    if (headers.length === 0 && colCount <= 2) score -= 120;
    if (colCount >= 4) score += 10;

    if (kind === "siswa") {
      const hasStuKey = /(nisn|\bnis\b|\bnik\b|peserta.?didik|\bl\s*\/\s*p\b|\bjk\b|kelamin|tempat.*lahir)/.test(
        hdrText
      );
      const hasStuName = /(nama\s+(?:lengkap|siswa|peserta))/.test(hdrText);
      const looksNonStudent =
        /(mata\s*pelajaran|\bmapel\b|progres|status\s+nilai|tujuan\s+pembelajaran|sakit|izin|alpa|ekstrakurikuler)/.test(
          hdrText
        ) && !hasStuKey;
      if (hasStuKey) score += 300;
      if (hasStuName) score += 120;
      if (looksNonStudent || (!hasStuKey && !hasStuName)) score -= 350;
    } else if (kind === "tp") {
      const hasTp = /(tujuan|\bdeskripsi\b|\btp\b)/.test(hdrText);
      const looksOther = /(nisn|sakit|izin|alpa|ekstrakurikuler)/.test(hdrText) && !hasTp;
      if (hasTp) score += 300;
      if (!hasTp || looksOther) score -= 300;
    } else if (kind === "absensi") {
      const hasAtt =
        /(sakit|izin|alpa|alpha|tanpa\s+keterangan|kehadiran|catatan\s+wali|kenaikan|kelulusan)/.test(
          hdrText
        );
      const looksOther =
        /(mata\s*pelajaran|\bmapel\b|tujuan\s+pembelajaran|progres)/.test(hdrText) && !hasAtt;
      if (hasAtt) score += 300;
      if (!hasAtt || looksOther) score -= 300;
    } else if (kind === "nilai") {
      const hasNilai = /(\bnilai\b|\bskor\b|capaian|nisn)/.test(hdrText);
      if (hasNilai) score += 250;
      else score -= 250;
    } else if (kind === "ekskul") {
      const hasEks = /(ekskul|ekstrakurikuler|predikat)/.test(hdrText);
      if (hasEks) score += 250;
      else score -= 250;
    }
    return score;
  }

  const tables = Array.from(document.querySelectorAll("table"));
  if (tables.length === 0) {
    return { headers: [], rows: [], pageUrl: window.location.href, pageTitle: document.title };
  }

  let best = null;
  let bestHeaders = [];
  let bestScore = -9999;
  for (const t of tables) {
    const hdrs = extractFlatHeaders(t);
    const sc = scoreTable(t, hdrs, preferredKind || "");
    if (sc > bestScore) {
      best = t;
      bestHeaders = hdrs;
      bestScore = sc;
    }
  }

  if (!best || (preferredKind && bestScore < 0)) {
    return { headers: [], rows: [], pageUrl: window.location.href, pageTitle: document.title };
  }

  const headers = bestHeaders;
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
    const looksLikeLoginHtml = (htmlStr) => {
      const snippet = String(htmlStr || "").slice(0, 12000).toLowerCase();
      return (
        /<input[^>]+type=["']password["']/.test(snippet) &&
        !snippet.includes("main-sidebar") &&
        !snippet.includes("logout")
      );
    };

    const started = Date.now();
    const res = await fetch(url, { credentials: "include", redirect: "follow" });
    const latencyMs = Date.now() - started;
    const finalUrl = res.url || url;
    try {
      if (new URL(finalUrl).origin !== window.location.origin) {
        return {
          ok: false,
          status: res.status,
          finalUrl,
          contentType: "",
          latencyMs,
          error: "Diblokir: redirect keluar dari origin server E-Raport Dapodik.",
        };
      }
    } catch {
      return { ok: false, status: res.status, finalUrl, contentType: "", latencyMs, error: "URL tujuan tidak valid." };
    }
    const contentType = res.headers.get("content-type") || "";
    const finalPath = (() => {
      try {
        return new URL(finalUrl).pathname.toLowerCase();
      } catch {
        return finalUrl.toLowerCase();
      }
    })();

    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        finalUrl,
        contentType,
        latencyMs,
        error: `HTTP ${res.status}`,
      };
    }

    if (
      (finalPath.includes("/login") || finalPath.includes("/auth") || finalPath === "/masuk") &&
      !url.toLowerCase().includes("/login")
    ) {
      return {
        ok: false,
        status: 401,
        finalUrl,
        contentType,
        latencyMs,
        sessionExpired: true,
        error: "Sesi login guru di tab E-Raport Dapodik sudah habis (dialihkan ke halaman login).",
      };
    }

    if (responseType === "base64") {
      const buf = await res.arrayBuffer();
      const bytes = new Uint8Array(buf);

      // Verifikasi apakah respons sebenarnya HTML login/error bukan file ZIP/XLSX
      const isZipMagic =
        bytes.length >= 4 &&
        bytes[0] === 0x50 &&
        bytes[1] === 0x4b &&
        (bytes[2] === 0x03 || bytes[2] === 0x05) &&
        (bytes[3] === 0x04 || bytes[3] === 0x06);
      const isOleXlsMagic =
        bytes.length >= 4 &&
        bytes[0] === 0xd0 &&
        bytes[1] === 0xcf &&
        bytes[2] === 0x11 &&
        bytes[3] === 0xe0;

      if (!isZipMagic && !isOleXlsMagic && /text\/html/i.test(contentType)) {
        const htmlPreview = new TextDecoder("utf-8", { fatal: false }).decode(bytes.slice(0, 12000));
        if (looksLikeLoginHtml(htmlPreview)) {
          return {
            ok: false,
            status: 401,
            finalUrl,
            contentType,
            latencyMs,
            sessionExpired: true,
            error: "Sesi login guru di tab E-Raport Dapodik sudah habis saat mengunduh file Excel.",
          };
        }
        return {
          ok: false,
          status: res.status,
          finalUrl,
          contentType,
          latencyMs,
          error: "Server E-Raport Dapodik mengembalikan halaman HTML bukan file Excel (.xlsx).",
        };
      }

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
    if (looksLikeLoginHtml(text)) {
      return {
        ok: false,
        status: 401,
        finalUrl,
        contentType,
        latencyMs,
        sessionExpired: true,
        error: "Sesi login guru di tab E-Raport Dapodik sudah habis (halaman login terdeteksi).",
      };
    }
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
    const blob = new Blob([arr], {
      type: mimeType || "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const fd = new FormData();

    // 1. Terapkan extraFields terlebih dahulu (nilai cadangan)
    if (extraFields && typeof extraFields === "object") {
      for (const [k, v] of Object.entries(extraFields)) {
        if (k) fd.set(k, String(v ?? ""));
      }
    }

    // 2. TIMPA dengan hidden inputs / token CSRF SEGAR dari DOM aktif (urutan benar agar CSRF segar menang!)
    const domForms = Array.from(document.querySelectorAll("form"));
    const matchedForm = domForms.find((f) => {
      try {
        return new URL(f.getAttribute("action") || window.location.href, window.location.href).href === formAction;
      } catch {
        return (f.action || window.location.href) === formAction;
      }
    });
    if (matchedForm) {
      matchedForm.querySelectorAll('input[type="hidden"]').forEach((inp) => {
        if (inp.name) fd.set(inp.name, inp.value || "");
      });
      matchedForm.querySelectorAll("select[name]").forEach((sel) => {
        const sName = sel.getAttribute("name");
        if (sName && !fd.has(sName) && sel.value) {
          fd.set(sName, sel.value);
        }
      });
    } else {
      // Zero Tab-Switching: segarkan token CSRF dari meta tag atau dari form CSRF mana pun di halaman
      const metaCsrf = document.querySelector('meta[name="csrf-token"], meta[name="X-CSRF-TOKEN"]');
      const metaVal =
        metaCsrf?.getAttribute("content") ||
        document.querySelector('input[type="hidden"][name="_token"]')?.value ||
        "";
      if (metaVal) {
        fd.set("_token", metaVal);
        if (fd.has("csrf_token")) fd.set("csrf_token", metaVal);
      }
      // Jika extraFields mengandung field CSRF/token, coba refresh dari DOM form lain atau fetch halaman asal
      const csrfKeys = Object.keys(extraFields || {}).filter((k) => /csrf|_token/i.test(k));
      if (csrfKeys.length > 0) {
        for (const k of csrfKeys) {
          const domInp = document.querySelector(`input[type="hidden"][name="${CSS.escape(k)}"]`);
          if (domInp && domInp.value) {
            fd.set(k, domInp.value);
          }
        }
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
    const contentType = res.headers.get("content-type") || "";
    const bodyText = await res.text();
    const snippet = bodyText.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 400);

    const finalPath = (() => {
      try {
        return new URL(finalUrl).pathname.toLowerCase();
      } catch {
        return finalUrl.toLowerCase();
      }
    })();

    const looksLikeLoginBody =
      /<input[^>]+type=["']password["']/i.test(bodyText.slice(0, 12000)) &&
      !/main-sidebar|logout/i.test(bodyText.slice(0, 12000));

    if (
      ((finalPath.includes("/login") || finalPath.includes("/auth") || finalPath === "/masuk") &&
        !formAction.toLowerCase().includes("/login")) ||
      looksLikeLoginBody
    ) {
      return {
        ok: false,
        status: 401,
        sessionExpired: true,
        latencyMs,
        error: "Sesi login guru di tab E-Raport Dapodik habis saat mengirim data.",
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        finalUrl,
        latencyMs,
        bodySnippet: snippet,
        error: `Server E-Raport Dapodik menolak permintaan (HTTP ${res.status}).`,
      };
    }

    // Inspeksi respons JSON HTTP 200 yang menandakan kegagalan aplikasi PHP/Laravel/CI
    if (/application\/json/i.test(contentType) || bodyText.trim().startsWith("{")) {
      try {
        const parsed = JSON.parse(bodyText);
        if (
          parsed &&
          (parsed.status === false ||
            parsed.ok === false ||
            parsed.success === false ||
            parsed.status === "error" ||
            parsed.status === "failed" ||
            parsed.error === true)
        ) {
          const msg =
            parsed.message ||
            parsed.msg ||
            (typeof parsed.error === "string" ? parsed.error : "") ||
            "Server E-Raport Dapodik melaporkan gagal memproses file unggahan.";
          return {
            ok: false,
            status: res.status,
            finalUrl,
            latencyMs,
            bodySnippet: snippet,
            error: String(msg),
          };
        }
      } catch {
        // Bukan JSON valid, lanjut ke inspeksi HTML
      }
    }

    // Inspeksi halaman HTML HTTP 200 yang menampilkan alert-danger / SweetAlert error
    try {
      const doc = new DOMParser().parseFromString(bodyText, "text/html");
      const dangerEl = doc.querySelector(
        ".alert-danger, .alert.alert-error, .callout-danger, .text-danger.alert"
      );
      const dangerText = (dangerEl?.textContent || "").replace(/\s+/g, " ").trim();
      if (dangerText && dangerText.length >= 6) {
        return {
          ok: false,
          status: res.status,
          finalUrl,
          latencyMs,
          bodySnippet: snippet,
          error: `E-Raport Dapodik menolak unggahan: ${dangerText.slice(0, 220)}`,
        };
      }
    } catch {
      // Abaikan kegagalan parse HTML
    }

    if (
      /gagal\s+import|format\s+(?:file|excel)\s+tidak\s+(?:sesuai|valid)|kode\s+mapel\s+tidak\s+sesuai|csrf\s+(?:token|mismatch)|the\s+action\s+you\s+have\s+requested\s+is\s+not\s+allowed/i.test(
        snippet
      )
    ) {
      return {
        ok: false,
        status: res.status,
        finalUrl,
        latencyMs,
        bodySnippet: snippet,
        error: `E-Raport Dapodik melaporkan kendala unggahan: ${snippet.slice(0, 220)}`,
      };
    }

    return {
      ok: true,
      status: res.status,
      finalUrl,
      latencyMs,
      bodySnippet: snippet,
    };
  })();
}

function fillActivePageInputsScript(rowsToFill) {
  const tables = Array.from(document.querySelectorAll("table"));
  if (tables.length === 0) {
    return {
      ok: false,
      filledCount: 0,
      unmatched: [],
      error: "Tidak ditemukan tabel input pada halaman tab E-Raport Dapodik yang terbuka.",
    };
  }

  const normalizeName = (s) =>
    String(s || "")
      .toLowerCase()
      .replace(/[.,'`’‘-]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  let best = null;
  let bestScore = -9999;
  for (const t of tables) {
    const trs = t.querySelectorAll("tbody tr");
    if (trs.length === 0) continue;
    const hdrText = normalizeName(t.querySelector("thead")?.textContent || "");
    const inputs = t.querySelectorAll('input[type="number"], input[type="text"]:not([readonly]):not([disabled])').length;
    let sc = Math.min(trs.length, 100) + Math.min(inputs, 100) * 2;
    if (/(nilai|skor|nisn|nama siswa|peserta)/.test(hdrText)) sc += 300;
    if (inputs === 0) sc -= 200;
    if (sc > bestScore) {
      best = t;
      bestScore = sc;
    }
  }
  if (!best || bestScore < 0) {
    return {
      ok: false,
      filledCount: 0,
      unmatched: [],
      error: "Tidak ditemukan tabel input nilai pada halaman tab E-Raport Dapodik yang terbuka. Buka halaman Input Nilai terlebih dahulu.",
    };
  }

  const normalizeNisn = (s) => {
    const d = String(s || "").replace(/[^0-9]/g, "");
    if (!d || /^0+$/.test(d)) return "";
    return d.length <= 10 ? d.padStart(10, "0") : d;
  };

  const trs = Array.from(best.querySelectorAll("tbody tr"));
  const usedRows = new Set();
  let filledCount = 0;
  const unmatched = [];

  for (const item of rowsToFill) {
    const targetNisn = normalizeNisn(item.nisn);
    const targetName = normalizeName(item.name);

    const tr = trs.find((row) => {
      if (usedRows.has(row)) return false;
      const cellTexts = Array.from(row.querySelectorAll("td, th")).map((c) =>
        (c.textContent || "").replace(/\s+/g, " ").trim()
      );
      if (targetNisn) {
        const hitNisn = cellTexts.some((ct) => {
          const digits = ct.replace(/[^0-9]/g, "");
          return digits.length >= 7 && normalizeNisn(digits) === targetNisn;
        });
        if (hitNisn) return true;
      }
      if (targetName) {
        const hitName = cellTexts.some((ct) => normalizeName(ct) === targetName);
        if (hitName) return true;
      }
      return false;
    });

    if (!tr) {
      unmatched.push(item.name || item.nisn || "Siswa");
      continue;
    }
    usedRows.add(tr);

    const inputs = Array.from(
      tr.querySelectorAll('input[type="number"], input[type="text"]:not([readonly]):not([disabled])')
    );
    const scoreInput = inputs[0];
    let rowFilled = false;
    if (scoreInput && item.score !== null && item.score !== undefined) {
      scoreInput.value = String(item.score);
      scoreInput.dispatchEvent(new Event("input", { bubbles: true }));
      scoreInput.dispatchEvent(new Event("change", { bubbles: true }));
      rowFilled = true;
    }

    const tgBoxes = Array.from(tr.querySelectorAll('input[type="checkbox"][name*="_tg" i]'));
    const rdBoxes = Array.from(tr.querySelectorAll('input[type="checkbox"][name*="_rd" i]'));
    const optFlags = Array.isArray(item.tpOptimalFlags) ? item.tpOptimalFlags : [];
    const rdFlags = Array.isArray(item.tpNeedsHelpFlags) ? item.tpNeedsHelpFlags : [];
    tgBoxes.forEach((box, idx) => {
      if (idx < optFlags.length && box.checked !== Boolean(optFlags[idx])) {
        box.checked = Boolean(optFlags[idx]);
        box.dispatchEvent(new Event("change", { bubbles: true }));
        rowFilled = true;
      }
    });
    rdBoxes.forEach((box, idx) => {
      if (idx < rdFlags.length) {
        const want = Boolean(rdFlags[idx]) && !optFlags[idx];
        if (box.checked !== want) {
          box.checked = want;
          box.dispatchEvent(new Event("change", { bubbles: true }));
          rowFilled = true;
        }
      }
    });

    const descAreas = Array.from(
      tr.querySelectorAll("textarea:not([readonly]):not([disabled]), input[name*='deskripsi' i]:not([readonly]):not([disabled]), input[name*='capaian' i]:not([readonly]):not([disabled])")
    );
    if (descAreas.length > 0 && (item.highestDescription || item.lowestDescription || item.finalDescription)) {
      const setDesc = (el, val) => {
        if (!el || typeof val !== "string") return;
        el.value = val;
        if (el.tagName === "TEXTAREA") el.textContent = val;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        rowFilled = true;
      };
      if (descAreas.length >= 2) {
        const highArea = descAreas.find((el) => /tinggi|_tg|optimal|tercapai/i.test(`${el.name} ${el.id} ${el.placeholder}`)) || descAreas[0];
        const lowArea = descAreas.find((el) => el !== highArea && /rendah|_rd|peningkatan|bimbingan/i.test(`${el.name} ${el.id} ${el.placeholder}`)) || descAreas[1];
        setDesc(highArea, item.highestDescription || item.finalDescription || "");
        setDesc(lowArea, item.lowestDescription || "");
      } else {
        setDesc(descAreas[0], item.finalDescription || [item.highestDescription, item.lowestDescription].filter(Boolean).join(" "));
      }
    }

    if (rowFilled) filledCount++;
  }

  return {
    ok: filledCount > 0,
    filledCount,
    unmatched,
    error:
      filledCount === 0
        ? "Tidak ada baris input nilai yang berhasil dicocokkan pada halaman aktif."
        : undefined,
  };
}

function discoverEraporSiteMapScript() {
  return (async () => {
    const origin = window.location.origin;
    const activeUrl = window.location.href;
    const deadline = Date.now() + 20000;

    function resolveAbs(raw, base) {
      try {
        if (!raw || raw.startsWith("#") || raw.startsWith("javascript:")) return "";
        return new URL(raw, base).href;
      } catch {
        return "";
      }
    }

    function pathOf(absUrl) {
      try {
        const u = new URL(absUrl);
        return `${u.pathname}${u.search}`;
      } catch {
        return "";
      }
    }

    function extractFlatHeaders(table) {
      const theadRows = Array.from(table.querySelectorAll("thead tr"));
      if (theadRows.length === 0) {
        const firstTr = table.querySelector("tr");
        const thCells = firstTr ? Array.from(firstTr.querySelectorAll("th")) : [];
        if (thCells.length >= 2) {
          return thCells.map((c) => (c.textContent || "").replace(/\s+/g, " ").trim());
        }
        return [];
      }
      const grid = [];
      theadRows.forEach((tr, rIdx) => {
        if (!grid[rIdx]) grid[rIdx] = [];
        let cIdx = 0;
        Array.from(tr.querySelectorAll("th, td")).forEach((cell) => {
          while (grid[rIdx][cIdx] !== undefined) cIdx++;
          const txt = (cell.textContent || "").replace(/\s+/g, " ").trim();
          const rs = Math.max(1, Number(cell.getAttribute("rowspan")) || 1);
          const cs = Math.max(1, Number(cell.getAttribute("colspan")) || 1);
          for (let dr = 0; dr < rs; dr++) {
            if (!grid[rIdx + dr]) grid[rIdx + dr] = [];
            for (let dc = 0; dc < cs; dc++) {
              grid[rIdx + dr][cIdx + dc] = txt;
            }
          }
          cIdx += cs;
        });
      });
      const colCount = grid.reduce((m, r) => Math.max(m, r.length), 0);
      const out = [];
      for (let c = 0; c < colCount; c++) {
        const parts = [];
        for (let r = 0; r < grid.length; r++) {
          const v = (grid[r][c] || "").trim();
          if (v && parts[parts.length - 1] !== v) parts.push(v);
        }
        out.push(parts.join(" ").trim());
      }
      return out;
    }

    function scorePageTable(table, headers, pageKey) {
      const cnt = table.querySelectorAll("tbody tr").length || table.querySelectorAll("tr").length;
      if (cnt === 0) return -999;
      const hdrText = headers.join(" ").toLowerCase();
      const colCount = Math.max(headers.length, table.rows?.[0]?.cells?.length || 0);
      let score = Math.min(cnt, 120) + (table.querySelectorAll("thead tr").length > 0 ? 20 : 0);
      if (headers.length === 0 && colCount <= 2) score -= 120;
      if (colCount >= 4) score += 10;

      if (pageKey === "siswa") {
        const hasStuKey = /(nisn|\bnis\b|\bnik\b|peserta.?didik|\bl\s*\/\s*p\b|\bjk\b|kelamin|tempat.*lahir)/.test(
          hdrText
        );
        const hasStuName = /(nama\s+(?:lengkap|siswa|peserta))/.test(hdrText);
        if (hasStuKey) score += 300;
        if (hasStuName) score += 120;
        if (!hasStuKey && !hasStuName) score -= 350;
      } else if (pageKey === "tp") {
        const hasTp = /(tujuan|\bdeskripsi\b|\btp\b)/.test(hdrText);
        if (hasTp) score += 300;
        else score -= 300;
      } else if (pageKey === "absensi" || pageKey === "catatan" || pageKey === "kenaikan") {
        const hasAtt =
          /(sakit|izin|alpa|alpha|tanpa\s+keterangan|kehadiran|catatan\s+wali|kenaikan|kelulusan)/.test(
            hdrText
          );
        if (hasAtt) score += 300;
        else score -= 300;
      }
      return score;
    }

    function extractCleanFormContext(f) {
      const box = f.closest("tr, .card, .box, .panel, section") || f;
      const clone = box.cloneNode(true);
      clone.querySelectorAll("select, table").forEach((el) => el.remove());
      return (clone.textContent || "").replace(/\s+/g, " ").trim().slice(0, 220);
    }

    function extractPageArtifacts(doc, pageUrl, pageKey = "active") {
      const forms = Array.from(doc.querySelectorAll("form")).map((f, idx) => {
        const rawAction = f.getAttribute("action") || pageUrl;
        const absAction = resolveAbs(rawAction, pageUrl) || pageUrl;
        const fileInput = f.querySelector('input[type="file"]');
        const hiddenFields = {};
        f.querySelectorAll('input[type="hidden"]').forEach((inp) => {
          if (inp.name) hiddenFields[inp.name] = inp.value || "";
        });
        return {
          index: idx,
          action: absAction,
          method: (f.getAttribute("method") || "POST").toUpperCase(),
          hasFileInput: Boolean(fileInput),
          fileFieldName: fileInput?.getAttribute("name") || "file",
          hiddenFields,
          contextText: extractCleanFormContext(f),
        };
      });

      const anchors = Array.from(doc.querySelectorAll("a[href]"))
        .map((a) => {
          const href = a.getAttribute("href") || "";
          const absUrl = resolveAbs(href, pageUrl);
          const pathPart = pathOf(absUrl);
          const text = (a.textContent || "").replace(/\s+/g, " ").trim();
          const row = a.closest("tr, .card, .box, li");
          const contextText = (row?.textContent || text).replace(/\s+/g, " ").trim().slice(0, 240);
          return { text, href, pathPart, absUrl, contextText };
        })
        .filter((l) => {
          if (!l.absUrl) return false;
          try {
            return new URL(l.absUrl).origin === origin;
          } catch {
            return false;
          }
        });

      const excelLinks = anchors
        .filter(
          (l) =>
            !/cetak_rapor|\.pdf(?:\?|$)/i.test(l.pathPart) &&
            (/f_nilai|f_tp|f_ekskul|\.xlsx?(?:\?|$)/i.test(`${l.text} ${l.pathPart}`) ||
              (/download|export|format|template/i.test(`${l.text} ${l.pathPart}`) &&
                !/^\/?(dashboard|home|beranda|profil)\b/i.test(l.pathPart)))
        )
        .slice(0, 60)
        .map(({ text, href, absUrl, contextText }) => ({ text, href, absUrl, contextText }));

      const subjectPageLinks = anchors
        .filter(
          (l) =>
            !excelLinks.some((ex) => ex.absUrl === l.absUrl) &&
            /nilai|\btp\b|tujuan|ekskul|import|mapel|pembelajaran/i.test(
              `${l.text} ${l.pathPart} ${l.contextText}`
            ) &&
            !/logout|keluar|login|cetak|profil|pengaturan/i.test(l.pathPart)
        )
        .slice(0, 14)
        .map(({ text, href, absUrl, contextText }) => ({ text, href, absUrl, contextText }));

      const tables = Array.from(doc.querySelectorAll("table"));
      let bestTable = null;
      let bestHeaders = [];
      let bestScore = -9999;
      for (const t of tables) {
        const hdrs = extractFlatHeaders(t);
        const sc = scorePageTable(t, hdrs, pageKey);
        if (sc > bestScore) {
          bestTable = t;
          bestHeaders = hdrs;
          bestScore = sc;
        }
      }

      const strictPageKey =
        pageKey === "siswa" ||
        pageKey === "tp" ||
        pageKey === "absensi" ||
        pageKey === "catatan" ||
        pageKey === "kenaikan";

      let tableHeaders = [];
      let tableRows = [];
      if (bestTable && (!strictPageKey || bestScore >= 0)) {
        tableHeaders = bestHeaders;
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

    const activePage = extractPageArtifacts(document, activeUrl, "active");

    const allNavLinks = Array.from(document.querySelectorAll("a[href]"))
      .map((a) => {
        const href = a.getAttribute("href") || "";
        const absUrl = resolveAbs(href, activeUrl);
        return {
          text: (a.textContent || "").replace(/\s+/g, " ").trim(),
          href,
          pathPart: pathOf(absUrl),
          absUrl,
        };
      })
      .filter((l) => {
        if (!l.absUrl || /logout|keluar/i.test(l.pathPart)) return false;
        try {
          return new URL(l.absUrl).origin === origin;
        } catch {
          return false;
        }
      });

    const collectMenuUrls = (regexList, excludeRegex) => {
      const out = [];
      const seen = new Set();
      for (const regex of regexList) {
        for (const l of allNavLinks) {
          if (!l.absUrl || seen.has(l.absUrl)) continue;
          if (/\.(xlsx?|pdf|docx?|zip|rar)(\?|$)/i.test(l.pathPart)) continue;
          const hay = `${l.text} ${l.pathPart}`;
          if (!regex.test(hay)) continue;
          if (excludeRegex && excludeRegex.test(hay)) continue;
          seen.add(l.absUrl);
          out.push(l.absUrl);
          if (out.length >= 6) return out;
        }
      }
      return out;
    };

    const routeSpecs = {
      siswa: {
        rules: [/data_siswa|siswa_walas|peserta.?didik|data.?siswa/i],
        exclude: /cetak|rekap|pdf|hapus|delete/i,
      },
      tp: {
        rules: [/import.?tp|impor.?tp|unggah.?tp/i, /tujuan_pembelajaran|tujuan.?pembelajaran|\btp\b/i],
        exclude: /cetak|rekap|pdf|hapus|delete/i,
      },
      nilai: {
        rules: [
          /input.?nil|input_nil_rapor|nilai_akhir|nilai.?sumatif|nilai.?rapor|\bpenilaian\b/i,
          /import.?nil|impor.?nil|import_nil_rapor|unggah.?nil/i,
          /download.?nil|format.?nil|template.?nil/i,
        ],
        exclude: /ekskul|ekstrakurikuler|cetak|rekap|leger|status.?nil|kirim.?nil|terkirim|perkembangan|grafik|statistik|pdf/i,
      },
      deskripsi: {
        rules: [
          /proses.?deskripsi|edit.?deskripsi|input.?deskripsi|lihat.?deskripsi|capaian.?kompetensi|deskripsi.?nilai|deskripsi.?rapor/i,
        ],
        exclude: /ekskul|kokurikuler|cetak|rekap|leger|pdf|hapus|delete/i,
      },
      ekskul: {
        rules: [/import.?ekskul|impor.?ekskul|unggah.?ekskul|import.?ekstra/i, /ekskul|ekstrakurikuler/i],
        exclude: /cetak|rekap|pdf|hapus|delete/i,
      },
      absensi: {
        rules: [
          /input.?absen|input.?kehadiran|input.?ketidakhadiran|absen.?walas|absensi.?walas|ketidakhadiran/i,
          /kehadiran|presensi|absensi|\babsen\b/i,
          /catatan.?walas|catatan.?wali|perkembangan.?siswa/i,
        ],
        exclude: /cetak|rekap|pdf|grafik|statistik/i,
      },
      catatan: {
        rules: [/catatan.?walas|catatan.?wali|catatan.?guru/i],
        exclude: /cetak|rekap|pdf/i,
      },
      kenaikan: {
        rules: [/kenaikan|kelulusan/i],
        exclude: /cetak|rekap|pdf/i,
      },
      kokurikuler: {
        rules: [/kokurikuler|\bp5\b|projek.?profil|profil.?lulusan|profil.?pelajar/i],
        exclude: /cetak|rekap|pdf/i,
      },
      profil: {
        rules: [
          /profil.?sekolah|data.?sekolah|identitas.?sekolah|ref.?sekolah|setting.?sekolah/i,
          /dashboard|beranda|\bhome\b/i,
          /\bsekolah\b|\bprofil\b/i,
        ],
        exclude: /ubah.?password|ganti.?password|cetak|rekap|pdf|siswa|guru|ekskul|nilai|absen|lulusan|kokurikuler|projek|\bp5\b/i,
      },
    };

    const routeUrls = {};
    const candidateRoutes = {};
    for (const [k, spec] of Object.entries(routeSpecs)) {
      const urls = collectMenuUrls(spec.rules, spec.exclude);
      routeUrls[k] = urls[0] || null;
      candidateRoutes[k] = urls;
    }

    for (const el of Array.from(
      document.querySelectorAll("a.brand-link[href], a.navbar-brand[href], .logo a[href], .main-header a.logo[href]")
    )) {
      const bu = resolveAbs(el.getAttribute("href") || "", activeUrl);
      if (bu && !/logout|keluar/i.test(pathOf(bu)) && !candidateRoutes.profil.includes(bu)) {
        candidateRoutes.profil.push(bu);
      }
    }

    const pages = { active: activePage };
    let detectedNpsn = "";
    let detectedSchoolName = "";
    const fetchedCache = new Map();
    fetchedCache.set(`${activeUrl}|active`, activePage);

    const fakeTailRe =
      /^(?:dashboard|beranda|home|login|masuk|versi|terbaru|resmi|kurikulum|merdeka|dapodik|kemendikbud|kemdikbud|kemendikdasmen|semester|tahun|ajaran|pelajaran|ganjil|genap|nilai|ekskul|absensi|rapor|leger|cetak|pengaturan|profil|administrator|admin|operator|guru|wali|kelas|user|aplikasi|sistem|menu|berbasis|v?\d+(?:\.\d+)*)$/i;

    const cleanSchoolMatch = (raw) =>
      String(raw || "")
        .replace(/^e-?rapor[ \t]+/i, "")
        .replace(/[ \t]+-[ \t]+(?:dashboard|beranda|e-?rapor.*|login.*)$/i, "")
        .replace(/[ \t]+/g, " ")
        .replace(/[-–:\s]+$/, "")
        .trim();

    const isValidSchoolCandidate = (cand) => {
      if (!cand || cand.length < 5 || /^e-?rapor\b/i.test(cand)) return false;
      const tail = cand
        .replace(
          /^(?:uptd?[ \t]+(?:satuan[ \t]+pendidikan[ \t]+)?)?(?:sd[ \t]*n(?:egeri)?|sdn|sdk|sd[ \t]+(?:negeri|swasta|it|inpres|katolik|kristen|muhammadiyah|ma['’]?arif|islam|plus|terpadu)|sds|sdit|min|mis|mi|sd)[ \t]+/i,
          ""
        )
        .trim();
      if (!tail || tail.length < 2) return false;
      const tailWords = tail.split(/\s+/).filter(Boolean);
      if (tailWords.every((w) => fakeTailRe.test(w))) return false;
      return true;
    };

    const extractIdentityFromDoc = (doc) => {
      if (!doc?.body) return;
      const clone = doc.body.cloneNode(true);
      clone.querySelectorAll("script, style, noscript, template, svg").forEach((el) => el.remove());
      clone
        .querySelectorAll("tr, td, th, li, p, div, br, h1, h2, h3, h4, h5, h6, dt, dd")
        .forEach((el) => el.appendChild(doc.createTextNode("\n")));
      const pText = (clone.textContent || "").replace(/[ \t]+/g, " ").slice(0, 40000);

      const npsnInp = doc.querySelector('input[name*="npsn" i], input[id*="npsn" i]');
      const valN = (npsnInp?.value || "").replace(/[^0-9]/g, "");
      if (!detectedNpsn && /^\d{8}$/.test(valN)) detectedNpsn = valN;
      if (!detectedNpsn) {
        const mN = pText.match(/NPSN\s*[:\-]?\s*(\d{8})\b/i);
        if (mN) detectedNpsn = mN[1];
      }
      if (!detectedSchoolName) {
        const sInp = doc.querySelector(
          'input[name*="nama_sekolah" i], input[id*="nama_sekolah" i], input[name*="sekolah" i]'
        );
        const rawS = cleanSchoolMatch(sInp?.value || "");
        if (isValidSchoolCandidate(rawS)) detectedSchoolName = rawS;
      }
      for (const tr of Array.from(doc.querySelectorAll("tr"))) {
        const cells = Array.from(tr.querySelectorAll("th, td"));
        if (cells.length < 2) continue;
        const lbl = (cells[0].textContent || "").replace(/\s+/g, " ").trim().toLowerCase();
        const val = (cells[cells.length - 1].textContent || "").replace(/^[:\s]+/, "").replace(/\s+/g, " ").trim();
        if (!detectedNpsn && /\bnpsn\b/i.test(lbl)) {
          const m = val.match(/\b(\d{8})\b/);
          if (m) detectedNpsn = m[1];
        }
        if (!detectedSchoolName && /(nama\s+sekolah|satuan\s+pendidikan|nama\s+lembaga)/i.test(lbl)) {
          const c = cleanSchoolMatch(val);
          if (isValidSchoolCandidate(c)) detectedSchoolName = c;
        }
      }
      if (!detectedSchoolName) {
        const re =
          /\b((?:UPTD?[ \t]+(?:SATUAN[ \t]+PENDIDIKAN[ \t]+)?)?(?:SD[ \t]*N(?:EGERI)?|SDN|SDK|SD[ \t]+(?:NEGERI|SWASTA|IT|INPRES|KATOLIK|KRISTEN|MUHAMMADIYAH|MA['’]?ARIF|ISLAM|PLUS|TERPADU)|SDS|SDIT|MIN|MIS|MI)[ \t]+[A-Z0-9][^\r\n|•;]{1,60})/gi;
        for (const line of `${doc.title || ""}\n${pText}`.split(/[\r\n|•]+/)) {
          re.lastIndex = 0;
          const m = re.exec(line.trim());
          if (m) {
            const c = cleanSchoolMatch(m[1]);
            if (isValidSchoolCandidate(c)) {
              detectedSchoolName = c;
              break;
            }
          }
        }
      }
    };

    extractIdentityFromDoc(document);

    async function fetchAndParse(url, pageKey = "active") {
      if (!url || Date.now() > deadline) return null;
      const cacheKey = `${url}|${pageKey}`;
      if (fetchedCache.has(cacheKey)) return fetchedCache.get(cacheKey);
      try {
        const res = await fetch(url, { credentials: "include", redirect: "follow" });
        const finalUrl = res.url || url;
        if (!res.ok) return null;
        const fp = pathOf(finalUrl).toLowerCase();
        if ((fp.includes("/login") || fp.includes("/auth") || fp === "/masuk") && !url.toLowerCase().includes("/login")) {
          return { sessionExpired: true };
        }
        const html = await res.text();
        if (
          /<input[^>]+type=["']password["']/i.test(html.slice(0, 12000)) &&
          !/main-sidebar|logout/i.test(html.slice(0, 12000))
        ) {
          return { sessionExpired: true };
        }
        const doc = new DOMParser().parseFromString(html, "text/html");
        const parsed = extractPageArtifacts(doc, finalUrl, pageKey);
        if (pageKey === "profil" || !detectedNpsn || !detectedSchoolName) {
          extractIdentityFromDoc(doc);
        }
        fetchedCache.set(cacheKey, parsed);
        fetchedCache.set(`${finalUrl}|${pageKey}`, parsed);
        return parsed;
      } catch {
        return null;
      }
    }

    // Fetch menu utama paralel (pool 4)
    const routeEntries = Object.entries(routeUrls).filter(([, u]) => Boolean(u));
    for (let i = 0; i < routeEntries.length; i += 4) {
      const chunk = routeEntries.slice(i, i + 4);
      const results = await Promise.all(chunk.map(([key, u]) => fetchAndParse(u, key)));
      for (let j = 0; j < chunk.length; j++) {
        const [key] = chunk[j];
        const parsed = results[j];
        if (parsed && parsed.sessionExpired) {
          return {
            ok: false,
            sessionExpired: true,
            error: "Sesi login guru habis saat memindai menu E-Raport Dapodik.",
          };
        }
        if (parsed) {
          pages[key] = parsed;
        }
      }
    }

    // Jika identitas sekolah/NPSN belum ditemukan dari route utama, cek kandidat profil/dashboard lainnya
    if ((!detectedNpsn || !detectedSchoolName) && Date.now() < deadline) {
      const extraProfileUrls = [...(candidateRoutes.profil || []).slice(1, 5)];
      if (origin && !extraProfileUrls.includes(origin + "/") && routeUrls.profil !== origin + "/") {
        extraProfileUrls.push(origin + "/");
      }
      if (extraProfileUrls.length > 0) {
        await Promise.all(extraProfileUrls.map((u) => fetchAndParse(u, "profil")));
      }
    }

    // Jika halaman utama tp/nilai/ekskul belum punya form upload, cek kandidat route lainnya
    for (const sectionKey of ["tp", "nilai", "ekskul"]) {
      if (Date.now() >= deadline) break;
      const sec = pages[sectionKey];
      const hasUploadForm = Boolean(sec?.forms?.some((f) => f.hasFileInput));
      if (hasUploadForm) continue;
      const extraUrls = (candidateRoutes[sectionKey] || []).slice(1, 5);
      for (const extraUrl of extraUrls) {
        if (Date.now() >= deadline) break;
        const extraParsed = await fetchAndParse(extraUrl, sectionKey);
        if (extraParsed && extraParsed.sessionExpired) {
          return {
            ok: false,
            sessionExpired: true,
            error: "Sesi login guru habis saat memindai menu E-Raport Dapodik.",
          };
        }
        if (!extraParsed) continue;
        if (!pages[sectionKey]) {
          pages[sectionKey] = extraParsed;
        } else {
          const targetSec = pages[sectionKey];
          const seenExcel = new Set(targetSec.excelLinks.map((e) => e.absUrl));
          for (const ex of extraParsed.excelLinks) {
            if (!seenExcel.has(ex.absUrl)) {
              seenExcel.add(ex.absUrl);
              targetSec.excelLinks.push(ex);
            }
          }
          const seenForms = new Set(targetSec.forms.map((f) => `${f.action}|${f.fileFieldName}`));
          for (const f of extraParsed.forms.filter((item) => item.hasFileInput)) {
            const key = `${f.action}|${f.fileFieldName}`;
            if (!seenForms.has(key)) {
              seenForms.add(key);
              targetSec.forms.push(f);
            }
          }
        }
        if (pages[sectionKey]?.forms?.some((f) => f.hasFileInput)) break;
      }
    }

    // Crawl sub-pages (per mapel/kelas) untuk nilai & tp dengan concurrency 4 & batas waktu aman
    for (const sectionKey of ["nilai", "tp"]) {
      const sec = pages[sectionKey];
      if (!sec || sec.subjectPageLinks.length === 0) continue;
      if (sec.excelLinks.length >= sec.subjectPageLinks.length && sec.forms.some((f) => f.hasFileInput)) {
        continue;
      }
      const seenExcelUrls = new Set(sec.excelLinks.map((e) => e.absUrl));
      const seenFormKeys = new Set(sec.forms.map((f) => `${f.action}|${f.fileFieldName}`));
      const subLinks = sec.subjectPageLinks.slice(0, 14);
      for (let i = 0; i < subLinks.length && Date.now() < deadline; i += 4) {
        const batch = subLinks.slice(i, i + 4);
        const batchRes = await Promise.all(batch.map((sub) => fetchAndParse(sub.absUrl)));
        for (let j = 0; j < batch.length; j++) {
          const sub = batch[j];
          const subParsed = batchRes[j];
          if (subParsed && !subParsed.sessionExpired) {
            if (subParsed.excelLinks.length > 0) {
              for (const ex of subParsed.excelLinks) {
                if (seenExcelUrls.has(ex.absUrl)) continue;
                seenExcelUrls.add(ex.absUrl);
                sec.excelLinks.push({
                  ...ex,
                  contextText: `${sub.contextText} · ${ex.contextText}`.slice(0, 260),
                });
              }
            }
            if (subParsed.forms.some((f) => f.hasFileInput)) {
              for (const f of subParsed.forms.filter((item) => item.hasFileInput)) {
                const key = `${f.action}|${f.fileFieldName}`;
                if (seenFormKeys.has(key)) continue;
                seenFormKeys.add(key);
                sec.forms.push({
                  ...f,
                  contextText: `${sub.contextText} · ${f.contextText}`.slice(0, 260),
                });
              }
            }
          }
        }
      }
    }

    return {
      ok: true,
      origin,
      scannedAt: new Date().toISOString(),
      routeUrls,
      candidateRoutes,
      detectedSchoolName: detectedSchoolName || undefined,
      detectedNpsn: detectedNpsn || undefined,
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

    const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const hasWordPhrase = (hay, phrase) => {
      if (!phrase) return false;
      const re = new RegExp(`(?:^|\\s)${escapeRe(phrase)}(?:$|\\s)`, "i");
      return re.test(hay);
    };

    const seed = `${norm(subjectName)} ${norm(subjectCode)} ${norm(dapodikCode)}`;
    const targetAliases = [norm(subjectName), norm(subjectCode), norm(dapodikCode)].filter(
      (x) => x.length >= 2
    );
    const addAlias = (re, list) => {
      if (re.test(seed)) {
        list.forEach((a) => {
          if (!targetAliases.includes(a)) targetAliases.push(a);
        });
      }
    };

    // Pisahkan 6 agama agar tidak saling bertabrakan (jangan cocokkan "budi pekerti" ke Islam!)
    addAlias(/agama\s+islam|\bpai\b|100011070/, ["pendidikan agama islam", "agama islam", "pai"]);
    addAlias(/agama\s+kristen|\bpak\b|100021070/, ["pendidikan agama kristen", "agama kristen", "pak"]);
    addAlias(/agama\s+katolik|\bpakat\b|100031070/, ["pendidikan agama katolik", "agama katolik", "pakat"]);
    addAlias(/agama\s+hindu|\bpah\b|100041070/, ["pendidikan agama hindu", "agama hindu", "pah"]);
    addAlias(/agama\s+buddha|\bpab\b|100051070/, ["pendidikan agama buddha", "agama buddha", "pab"]);
    addAlias(/agama\s+khonghucu|konghucu|\bpakh\b|100061070/, [
      "pendidikan agama khonghucu",
      "agama khonghucu",
      "pakh",
    ]);

    addAlias(/bahasa\s+indonesia|\bbin\b|\bbind\b|300110000/, [
      "bahasa indonesia",
      "b indonesia",
      "b indo",
      "bind",
    ]);
    addAlias(/pancasila|\bppkn\b|\bpkn\b|200010000/, [
      "pendidikan pancasila",
      "ppkn",
      "pkn",
      "kewarganegaraan",
    ]);
    addAlias(/matematika|\bmtk\b|\bmat\b|401000000/, ["matematika", "mtk"]);
    addAlias(/\bipas\b|ilmu\s+pengetahuan\s+alam\s+dan\s+sosial|401900000/, [
      "ipas",
      "ilmu pengetahuan alam dan sosial",
    ]);
    addAlias(/\bpjok\b|\bpenjas\w*\b|jasmani|olahraga|500010000/, [
      "pjok",
      "penjas",
      "penjasorkes",
      "penjasorket",
      "pendidikan jasmani",
      "pendidikan jasmani olahraga dan kesehatan",
    ]);

    // Pisahkan cabang seni bila spesifik; hanya gabung bila mapel memang generik "Seni dan Budaya"
    if (/seni\s+rupa|sbd_rupa/.test(seed)) {
      targetAliases.push("seni rupa");
    } else if (/seni\s+musik|sbd_musik/.test(seed)) {
      targetAliases.push("seni musik");
    } else if (/seni\s+tari|sbd_tari/.test(seed)) {
      targetAliases.push("seni tari");
    } else if (/seni\s+teater|sbd_teater/.test(seed)) {
      targetAliases.push("seni teater");
    } else if (/\bseni\b|\bsbd\b|\bsbdp\b|843020100/.test(seed)) {
      targetAliases.push("seni dan budaya", "seni budaya", "seni rupa", "seni musik", "seni tari", "seni teater", "sbdp", "sbd");
    }

    addAlias(/inggris|\bbing\b|\bbig\b/, ["bahasa inggris", "b inggris", "bing"]);
    addAlias(/koding|kecerdasan\s+artifisial|\bkka\b/, [
      "koding dan kecerdasan artifisial",
      "koding dan ka",
      "kka",
    ]);
    addAlias(/jawa/, ["bahasa jawa", "b jawa"]);
    addAlias(/sunda/, ["bahasa sunda", "b sunda"]);
    addAlias(/muatan\s+lokal|\bmulok\b/, ["muatan lokal", "mulok"]);

    // Normalisasi nama kelas (mis. "Kelas 4A" -> ["kelas 4a", "4a", "4 a", "iv a"])
    const romMap = { 1: "i", 2: "ii", 3: "iii", 4: "iv", 5: "v", 6: "vi" };
    const classTokens = (() => {
      const cNorm = norm(className);
      if (!cNorm) return [];
      const stripped = cNorm.replace(/^kelas\s+/, "").trim();
      const out = [cNorm, stripped];
      const m = stripped.match(/^([1-6])\s*([a-z]?)$/);
      if (m) {
        out.push(`${m[1]}${m[2]}`, `${m[1]} ${m[2]}`.trim());
        const rom = romMap[Number(m[1])];
        if (rom) out.push(`${rom}${m[2]}`, `${rom} ${m[2]}`.trim());
      }
      return Array.from(new Set(out.filter(Boolean)));
    })();

    const scoreSubjectText = (rawText) => {
      const h = norm(rawText);
      if (!h) return 0;
      let sc = 0;
      for (const al of targetAliases) {
        if (h === al) sc += 100;
        else if (hasWordPhrase(h, al)) sc += al.length >= 5 ? 60 : 30;
      }
      if (classTokens.some((ct) => hasWordPhrase(h, ct))) sc += 15;
      return sc;
    };

    const resolveAbs = (rawHref, currentUrl) => {
      try {
        return new URL(rawHref, currentUrl).href;
      } catch {
        return "";
      }
    };

    const pathOf = (absUrl) => {
      try {
        const u = new URL(absUrl);
        return `${u.pathname}${u.search}`;
      } catch {
        return "";
      }
    };

    const extractFlatHeaders = (table) => {
      const theadRows = Array.from(table.querySelectorAll("thead tr"));
      if (theadRows.length === 0) return [];
      const grid = [];
      theadRows.forEach((tr, rIdx) => {
        if (!grid[rIdx]) grid[rIdx] = [];
        let cIdx = 0;
        Array.from(tr.querySelectorAll("th, td")).forEach((cell) => {
          while (grid[rIdx][cIdx] !== undefined) cIdx++;
          const txt = (cell.textContent || "").replace(/\s+/g, " ").trim();
          const rs = Math.max(1, Number(cell.getAttribute("rowspan")) || 1);
          const cs = Math.max(1, Number(cell.getAttribute("colspan")) || 1);
          for (let dr = 0; dr < rs; dr++) {
            if (!grid[rIdx + dr]) grid[rIdx + dr] = [];
            for (let dc = 0; dc < cs; dc++) {
              grid[rIdx + dr][cIdx + dc] = txt;
            }
          }
          cIdx += cs;
        });
      });
      const colCount = grid.reduce((m, r) => Math.max(m, r.length), 0);
      const out = [];
      for (let c = 0; c < colCount; c++) {
        const parts = [];
        for (let r = 0; r < grid.length; r++) {
          const v = (grid[r][c] || "").trim();
          if (v && parts[parts.length - 1] !== v) parts.push(v);
        }
        out.push(parts.join(" ").trim());
      }
      return out;
    };

    const fetchDoc = async (url, options = {}) => {
      const res = await fetch(url, { credentials: "include", redirect: "follow", ...options });
      const finalUrl = res.url || url;
      try {
        if (new URL(finalUrl).origin !== origin) {
          return { error: "Diblokir: redirect keluar dari origin E-Raport Dapodik.", finalUrl };
        }
      } catch {
        return { error: "URL tidak valid.", finalUrl };
      }
      const fp = pathOf(finalUrl).toLowerCase();
      if ((fp.includes("/login") || fp.includes("/auth") || fp === "/masuk") && !url.toLowerCase().includes("/login")) {
        return { sessionExpired: true };
      }
      if (!res.ok) return { error: `HTTP ${res.status}`, finalUrl };
      const html = await res.text();
      if (
        /<input[^>]+type=["']password["']/i.test(html.slice(0, 12000)) &&
        !/main-sidebar|logout/i.test(html.slice(0, 12000))
      ) {
        return { sessionExpired: true };
      }
      return {
        finalUrl,
        doc: new DOMParser().parseFromString(html, "text/html"),
      };
    };

    const extractTpArtifacts = (doc, pageUrl) => {
      const extractCleanFormContext = (f) => {
        const box = f.closest("tr, .card, .box, .panel, section") || f;
        const clone = box.cloneNode(true);
        clone.querySelectorAll("select, table").forEach((el) => el.remove());
        return (clone.textContent || "").replace(/\s+/g, " ").trim().slice(0, 220);
      };

      const forms = Array.from(doc.querySelectorAll("form")).map((f, idx) => {
        const absAction = resolveAbs(f.getAttribute("action") || pageUrl, pageUrl) || pageUrl;
        const fileInput = f.querySelector('input[type="file"]');
        const hiddenFields = {};
        f.querySelectorAll('input[type="hidden"]').forEach((inp) => {
          if (inp.name) hiddenFields[inp.name] = inp.value || "";
        });
        return {
          index: idx,
          action: absAction,
          method: (f.getAttribute("method") || "POST").toUpperCase(),
          hasFileInput: Boolean(fileInput),
          fileFieldName: fileInput?.getAttribute("name") || "file",
          hiddenFields,
          contextText: extractCleanFormContext(f),
        };
      });

      const anchors = Array.from(doc.querySelectorAll("a[href]"))
        .map((a) => {
          const href = a.getAttribute("href") || "";
          const absUrl = resolveAbs(href, pageUrl);
          const pathPart = pathOf(absUrl);
          const text = (a.textContent || "").replace(/\s+/g, " ").trim();
          const row = a.closest("tr, .card, .box, li");
          const contextText = (row?.textContent || text).replace(/\s+/g, " ").trim().slice(0, 240);
          return { text, href, pathPart, absUrl, contextText };
        })
        .filter((l) => {
          if (!l.absUrl || /logout|keluar|login/i.test(l.pathPart)) return false;
          try {
            return new URL(l.absUrl).origin === origin;
          } catch {
            return false;
          }
        });

      const excelLinks = anchors
        .filter((l) =>
          /f_tp|tujuan|download|export|format|template|\.xlsx/i.test(`${l.text} ${l.pathPart}`)
        )
        .map(({ text, href, absUrl, contextText }) => ({ text, href, absUrl, contextText }));

      const tables = Array.from(doc.querySelectorAll("table"));
      let bestTable = null;
      let bestHeaders = [];
      let bestScore = -9999;
      for (const t of tables) {
        const cnt = t.querySelectorAll("tbody tr").length || t.querySelectorAll("tr").length;
        if (cnt === 0) continue;
        const hdrs = extractFlatHeaders(t);
        const hdrText = hdrs.join(" ").toLowerCase();
        const hasTp = /(tujuan|\bdeskripsi\b|\btp\b)/.test(hdrText);
        const looksOther = /(nisn|sakit|izin|alpa|ekstrakurikuler)/.test(hdrText) && !hasTp;
        const sc = Math.min(cnt, 150) + (hasTp ? 300 : -300) - (looksOther ? 200 : 0);
        if (sc > bestScore) {
          bestTable = t;
          bestHeaders = hdrs;
          bestScore = sc;
        }
      }

      let tableHeaders = [];
      let tableRows = [];
      if (bestTable && bestScore >= 0) {
        tableHeaders = bestHeaders;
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
      return { ok: false, sessionExpired: true, error: "Sesi login guru di Tab E-Raport Dapodik sudah habis." };
    }
    if (firstRes.error || !firstRes.doc) {
      return {
        ok: false,
        error: firstRes.error || "Gagal membaca halaman Tujuan Pembelajaran di E-Raport Dapodik.",
      };
    }

    let activeDoc = firstRes.doc;
    let activeUrl = firstRes.finalUrl;

    // 1. Cari sub-link <a href> yang cocok dengan mapel target
    const pageLinks = Array.from(activeDoc.querySelectorAll("a[href]"))
      .map((a) => {
        const href = a.getAttribute("href") || "";
        const absUrl = resolveAbs(href, activeUrl);
        const pathPart = pathOf(absUrl);
        const text = (a.textContent || "").replace(/\s+/g, " ").trim();
        const ctx = (a.closest("tr, .card, .box, li")?.textContent || text).replace(/\s+/g, " ").trim();
        return { href, pathPart, absUrl, text, ctx, sc: scoreSubjectText(`${text} ${pathPart} ${ctx}`) };
      })
      .filter(
        (l) => {
          if (
            !l.absUrl ||
            l.sc < 45 ||
            /logout|keluar|login/i.test(l.pathPart) ||
            /\.xlsx|download|export|format|template|f_tp/i.test(`${l.text} ${l.pathPart}`)
          ) {
            return false;
          }
          try {
            return new URL(l.absUrl).origin === origin;
          } catch {
            return false;
          }
        }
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
          const sc = scoreSubjectText(`${opt.textContent || ""} ${opt.value || ""}`);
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

// SELF-CONTAINED: chrome.scripting.executeScript hanya menserialisasi tubuh fungsi ini saja!
function fillAttendancePageScript(rows) {
  const tables = Array.from(document.querySelectorAll("table"));
  let best = null;
  let bestScore = -9999;
  for (const t of tables) {
    const trs = t.querySelectorAll("tbody tr");
    if (trs.length === 0) continue;
    const inputs = t.querySelectorAll("input, textarea, select").length;
    const hdrText = (t.querySelector("thead")?.textContent || "").toLowerCase();
    const hasAttHdr = /(sakit|izin|ijin|alpa|alpha|tanpa\s+keterangan|kehadiran|catatan\s+wali|kenaikan|kelulusan)/.test(
      hdrText
    );
    let score = Math.min(trs.length, 100) * 2 + inputs;
    if (hasAttHdr) score += 300;
    if (inputs === 0) score -= 250;
    if (!hasAttHdr && inputs === 0) score -= 200;
    if (score > bestScore) {
      best = t;
      bestScore = score;
    }
  }
  if (!best || bestScore < 0) {
    return {
      ok: false,
      filledCount: 0,
      error: "Tidak ditemukan tabel input absensi/catatan pada halaman Tab E-Raport Dapodik.",
    };
  }

  const normalize = (s) =>
    String(s || "")
      .toLowerCase()
      .replace(/[_.,'`’‘-]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  const normalizeNisn = (s) => {
    const d = String(s || "").replace(/[^0-9]/g, "");
    if (!d || /^0+$/.test(d)) return "";
    return d.length <= 10 ? d.padStart(10, "0") : d;
  };

  const matchPromotionOption = (options, rawPromo) => {
    const code = String(rawPromo || "").trim().toUpperCase();
    const normPromo = normalize(rawPromo);
    return Array.from(options).find((o) => {
      const txt = normalize(o.textContent);
      const val = normalize(o.value);
      if (code === "NAIK_KELAS") {
        return (txt.includes("naik") && !txt.includes("tidak naik")) || val === "naik";
      }
      if (code === "TINGGAL_KELAS") {
        return txt.includes("tinggal") || txt.includes("tidak naik");
      }
      if (code === "TIDAK_LULUS") {
        return txt.includes("tidak lulus") || txt.includes("belum lulus");
      }
      if (code === "LULUS") {
        return txt.includes("lulus") && !txt.includes("tidak") && !txt.includes("belum");
      }
      return Boolean(normPromo) && (txt.includes(normPromo) || val.includes(normPromo));
    });
  };

  const tableHeaderText = normalize(best.querySelector("thead")?.textContent || "");
  const pageLooksAttendance = /sakit|izin|ijin|alpa|alpha|tanpa keterangan|absen|kehadiran/.test(
    tableHeaderText
  );

  const trs = Array.from(best.querySelectorAll("tbody tr"));
  const usedRows = new Set();
  let matchedCount = 0;

  for (const item of rows) {
    const targetNisn = normalizeNisn(item.nisn);
    const targetName = normalize(item.name);
    const tr = trs.find((r) => {
      if (usedRows.has(r)) return false;
      const cellTexts = Array.from(r.querySelectorAll("td, th")).map((c) =>
        (c.textContent || "").replace(/\s+/g, " ").trim()
      );
      if (targetNisn) {
        const hitNisn = cellTexts.some((ct) => {
          const digits = ct.replace(/[^0-9]/g, "");
          return digits.length >= 7 && normalizeNisn(digits) === targetNisn;
        });
        if (hitNisn) return true;
      }
      if (targetName) {
        const hitName = cellTexts.some((ct) => normalize(ct) === targetName);
        if (hitName) return true;
      }
      return false;
    });
    if (!tr) continue;
    usedRows.add(tr);

    const numInputs = Array.from(tr.querySelectorAll('input[type="number"]:not([readonly]):not([disabled])'));
    const textInputs = Array.from(tr.querySelectorAll('input[type="text"]:not([readonly]):not([disabled])'));
    const fallbackNumList = numInputs.length >= 3 ? numInputs : pageLooksAttendance ? [...numInputs, ...textInputs] : [];

    const sakitInp = tr.querySelector('input[name*="sakit" i]') || fallbackNumList[0] || null;
    const izinInp = tr.querySelector('input[name*="izin" i], input[name*="ijin" i]') || fallbackNumList[1] || null;
    const alpaInp =
      tr.querySelector('input[name*="alpa" i], input[name*="alpha" i], input[name*="tanpa" i]') ||
      fallbackNumList[2] ||
      null;
    const noteEl =
      tr.querySelector('textarea:not([readonly]):not([disabled]), input[name*="catatan" i]') ||
      (!pageLooksAttendance ? textInputs[0] : fallbackNumList[3]) ||
      null;
    const promoSel = tr.querySelector("select:not([disabled])");

    const setVal = (el, val) => {
      if (!el || val === undefined || val === null) return;
      el.value = String(val);
      if (el.tagName === "INPUT") el.setAttribute("value", String(val));
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    };

    if (sakitInp) setVal(sakitInp, item.sick ?? 0);
    if (izinInp) setVal(izinInp, item.permission ?? 0);
    if (alpaInp) setVal(alpaInp, item.absent ?? 0);
    if (noteEl && item.note !== undefined && item.note !== null) {
      setVal(noteEl, item.note);
    }
    if (promoSel && item.promotion) {
      const opt = matchPromotionOption(promoSel.options, item.promotion);
      if (opt) {
        opt.selected = true;
        setVal(promoSel, opt.value);
      }
    }
    matchedCount++;
  }

  return {
    ok: matchedCount > 0,
    filledCount: matchedCount,
    error:
      matchedCount === 0
        ? "Tidak ditemukan baris siswa yang cocok pada tabel absensi/catatan di Tab E-Raport Dapodik."
        : undefined,
  };
}

// SELF-CONTAINED: chrome.scripting.executeScript hanya menserialisasi tubuh fungsi ini saja!
function submitAttendanceFormScript(params) {
  return (async () => {
    const { pageUrl, rows } = params;
    const started = Date.now();
    const res = await fetch(pageUrl, { credentials: "include", redirect: "follow" });
    const finalUrl = res.url || pageUrl;
    if (!res.ok) {
      return { ok: false, error: `Gagal membuka halaman absensi (HTTP ${res.status}).` };
    }
    const finalPath = (() => {
      try {
        return new URL(finalUrl).pathname.toLowerCase();
      } catch {
        return finalUrl.toLowerCase();
      }
    })();
    if (
      (finalPath.includes("/login") || finalPath.includes("/auth") || finalPath === "/masuk") &&
      !pageUrl.toLowerCase().includes("/login")
    ) {
      return {
        ok: false,
        sessionExpired: true,
        error: "Sesi login guru di Tab E-Raport Dapodik sudah habis.",
      };
    }

    const html = await res.text();
    if (
      /<input[^>]+type=["']password["']/i.test(html.slice(0, 12000)) &&
      !/main-sidebar|logout/i.test(html.slice(0, 12000))
    ) {
      return {
        ok: false,
        sessionExpired: true,
        error: "Sesi login guru di Tab E-Raport Dapodik sudah habis.",
      };
    }

    const doc = new DOMParser().parseFromString(html, "text/html");
    const tables = Array.from(doc.querySelectorAll("table"));
    let best = null;
    let bestScore = -9999;
    for (const t of tables) {
      const trs = t.querySelectorAll("tbody tr");
      if (trs.length === 0) continue;
      const inputs = t.querySelectorAll("input, textarea, select").length;
      const hdrText = (t.querySelector("thead")?.textContent || "").toLowerCase();
      const hasAttHdr = /(sakit|izin|alpa|alpha|tanpa\s+keterangan|kehadiran|catatan\s+wali|kenaikan|kelulusan)/.test(
        hdrText
      );
      let score = Math.min(trs.length, 100) * 2 + inputs;
      if (hasAttHdr) score += 300;
      if (inputs === 0) score -= 250;
      if (score > bestScore) {
        best = t;
        bestScore = score;
      }
    }
    if (bestScore < 0) best = null;

    const normalize = (s) =>
      String(s || "")
        .toLowerCase()
        .replace(/[_.,'`’‘-]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

    const normalizeNisn = (s) => {
      const d = String(s || "").replace(/[^0-9]/g, "");
      if (!d || /^0+$/.test(d)) return "";
      return d.length <= 10 ? d.padStart(10, "0") : d;
    };

    const matchPromotionOption = (options, rawPromo) => {
      const code = String(rawPromo || "").trim().toUpperCase();
      const normPromo = normalize(rawPromo);
      return Array.from(options).find((o) => {
        const txt = normalize(o.textContent);
        const val = normalize(o.value);
        if (code === "NAIK_KELAS") {
          return (txt.includes("naik") && !txt.includes("tidak naik")) || val === "naik";
        }
        if (code === "TINGGAL_KELAS") {
          return txt.includes("tinggal") || txt.includes("tidak naik");
        }
        if (code === "TIDAK_LULUS") {
          return txt.includes("tidak lulus") || txt.includes("belum lulus");
        }
        if (code === "LULUS") {
          return txt.includes("lulus") && !txt.includes("tidak") && !txt.includes("belum");
        }
        return Boolean(normPromo) && (txt.includes(normPromo) || val.includes(normPromo));
      });
    };

    let matchedCount = 0;
    const form = best ? best.closest("form") || doc.querySelector("form") : null;

    if (best && form) {
      const tableHeaderText = normalize(best.querySelector("thead")?.textContent || "");
      const pageLooksAttendance = /sakit|izin|alpa|alpha|tanpa keterangan|absen|kehadiran/.test(
        tableHeaderText
      );
      const trs = Array.from(best.querySelectorAll("tbody tr"));
      const usedRows = new Set();

      for (const item of rows) {
        const targetNisn = normalizeNisn(item.nisn);
        const targetName = normalize(item.name);
        const tr = trs.find((r) => {
          if (usedRows.has(r)) return false;
          const cellTexts = Array.from(r.querySelectorAll("td, th")).map((c) =>
            (c.textContent || "").replace(/\s+/g, " ").trim()
          );
          if (targetNisn) {
            const hitNisn = cellTexts.some((ct) => {
              const digits = ct.replace(/[^0-9]/g, "");
              return digits.length >= 8 && normalizeNisn(digits) === targetNisn;
            });
            if (hitNisn) return true;
          }
          if (targetName) {
            const hitName = cellTexts.some((ct) => normalize(ct) === targetName);
            if (hitName) return true;
          }
          return false;
        });
        if (!tr) continue;
        usedRows.add(tr);

        const numInputs = Array.from(
          tr.querySelectorAll('input[type="number"]:not([readonly]):not([disabled])')
        );
        const textInputs = Array.from(
          tr.querySelectorAll('input[type="text"]:not([readonly]):not([disabled])')
        );
        const fallbackNumList =
          numInputs.length >= 3 ? numInputs : pageLooksAttendance ? [...numInputs, ...textInputs] : [];

        const sakitInp = tr.querySelector('input[name*="sakit" i]') || fallbackNumList[0] || null;
        const izinInp = tr.querySelector('input[name*="izin" i]') || fallbackNumList[1] || null;
        const alpaInp =
          tr.querySelector('input[name*="alpa" i], input[name*="alpha" i], input[name*="tanpa" i]') ||
          fallbackNumList[2] ||
          null;
        const noteEl =
          tr.querySelector('textarea:not([readonly]):not([disabled]), input[name*="catatan" i]') ||
          (!pageLooksAttendance ? textInputs[0] : fallbackNumList[3]) ||
          null;
        const promoSel = tr.querySelector("select:not([disabled])");

        const setFormVal = (el, val) => {
          if (!el || val === undefined || val === null) return;
          el.value = String(val);
          if (el.tagName === "INPUT") el.setAttribute("value", String(val));
          if (el.tagName === "TEXTAREA") el.textContent = String(val);
        };

        if (sakitInp) setFormVal(sakitInp, item.sick ?? 0);
        if (izinInp) setFormVal(izinInp, item.permission ?? 0);
        if (alpaInp) setFormVal(alpaInp, item.absent ?? 0);
        if (noteEl && item.note !== undefined && item.note !== null) {
          setFormVal(noteEl, item.note);
        }
        if (promoSel && item.promotion) {
          const opt = matchPromotionOption(promoSel.options, item.promotion);
          if (opt) {
            Array.from(promoSel.options).forEach((o) => {
              o.selected = o === opt;
            });
            promoSel.value = opt.value;
          }
        }
        matchedCount++;
      }
    }

    if (!form || matchedCount === 0) {
      return {
        ok: false,
        needsActiveTabFill: true,
        error:
          "Halaman absensi memakai form dinamis/AJAX; buka Tab E-Raport Dapodik menu Kehadiran lalu klik Isi Langsung.",
      };
    }

    const rawAction = form.getAttribute("action") || finalUrl;
    const absAction = new URL(rawAction, finalUrl).href;
    const method = (form.getAttribute("method") || "POST").toUpperCase();
    const fd = new FormData(form);

    // Sertakan tombol submit bernama jika ada (beberapa handler PHP mengecek $_POST['simpan'])
    const submitBtn = form.querySelector('button[type="submit"][name], input[type="submit"][name]');
    if (submitBtn && submitBtn.getAttribute("name")) {
      fd.append(submitBtn.getAttribute("name"), submitBtn.getAttribute("value") || "1");
    }

    let postRes;
    if (method === "GET") {
      const u = new URL(absAction);
      fd.forEach((v, k) => u.searchParams.set(k, String(v)));
      postRes = await fetch(u.href, {
        method: "GET",
        credentials: "include",
        redirect: "follow",
      });
    } else {
      postRes = await fetch(absAction, {
        method,
        body: fd,
        credentials: "include",
        redirect: "follow",
      });
    }

    const postUrl = postRes.url || absAction;
    const postText = await postRes.text();
    const postPath = (() => {
      try {
        return new URL(postUrl).pathname.toLowerCase();
      } catch {
        return postUrl.toLowerCase();
      }
    })();

    if (
      postPath.includes("/login") ||
      postPath.includes("/auth") ||
      (/<input[^>]+type=["']password["']/i.test(postText.slice(0, 12000)) &&
        !/main-sidebar|logout/i.test(postText.slice(0, 12000)))
    ) {
      return {
        ok: false,
        sessionExpired: true,
        error: "Sesi login guru habis saat menyimpan absensi.",
      };
    }

    if (!postRes.ok) {
      return {
        ok: false,
        filledCount: matchedCount,
        latencyMs: Date.now() - started,
        error: `Server E-Raport Dapodik menolak simpan absensi (HTTP ${postRes.status}).`,
      };
    }

    return {
      ok: true,
      filledCount: matchedCount,
      latencyMs: Date.now() - started,
    };
  })();
}

chrome.runtime.onInstalled.addListener(async () => {
  try {
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      if (!tab.id || !isAllowedWandroneUrl(tab.url || "")) continue;
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ["wandrone-bridge.js"],
        });
      } catch {
        // Ignore tabs where injection is not permitted
      }
    }
  } catch {
    // Ignore onInstalled scan failure
  }
});

// SELF-CONTAINED (dijalankan di Tab Bayangan world: MAIN agar jQuery/Select2/DataTables aktif penuh!)
function shadowExtractPageScript(params) {
  return (async () => {
    const {
      preferredKind = null,
      stopCriteria = "any",
      className = "",
      subjectName = "",
      subjectCode = "",
      dapodikCode = "",
      allowSubPageRedirect = true,
    } = params || {};

    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const origin = window.location.origin;

    const norm = (s) =>
      String(s || "")
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

    const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    const checkSessionExpired = () => {
      const p = window.location.pathname.toLowerCase();
      const visiblePwd = Array.from(
        document.querySelectorAll('input[type="password"]:not([disabled])')
      ).find((el) => {
        const st = window.getComputedStyle(el);
        return st.display !== "none" && st.visibility !== "hidden" && el.offsetParent !== null;
      });
      const hasShell = Boolean(
        document.querySelector('a[href*="logout" i], a[href*="keluar" i], .main-sidebar, .sidebar-menu')
      );
      return Boolean(visiblePwd && (p.includes("login") || p.includes("auth") || !hasShell));
    };

    if (checkSessionExpired()) {
      return {
        ok: false,
        sessionExpired: true,
        error: "Sesi login guru di E-Raport Dapodik telah habis.",
      };
    }

    const triggerSelect = (sel, opt, force = false) => {
      if (!sel || !opt) return false;
      const wasSame = sel.value === opt.value;
      if (wasSame && !force) return false;
      Array.from(sel.options).forEach((o) => {
        o.selected = o === opt;
      });
      sel.value = opt.value;
      sel.dispatchEvent(new Event("input", { bubbles: true }));
      sel.dispatchEvent(new Event("change", { bubbles: true }));
      try {
        const jq = window.jQuery || window.$;
        if (typeof jq === "function") {
          jq(sel).val(opt.value).trigger("change");
          jq(sel).trigger("select2:select");
        }
      } catch {
        // Ignore jQuery trigger error
      }
      return true;
    };

    const stripClassPrefix = (s) =>
      norm(s)
        .replace(/\b(kelas|kls|rombel|rombongan|belajar|tingkat)\b/g, " ")
        .replace(/\s+/g, " ")
        .trim();

    const scoreClassOption = (optText) => {
      const normClass = norm(className);
      if (!normClass) return 0;
      const candRaw = norm(optText);
      if (!candRaw || /pilih|semua|--/.test(candRaw)) return 0;
      if (candRaw === normClass) return 100;
      const baseClass = stripClassPrefix(className) || normClass;
      const candBase = stripClassPrefix(optText) || candRaw;
      if (candBase === baseClass) return 96;
      const romanMap = { "1": "i", "2": "ii", "3": "iii", "4": "iv", "5": "v", "6": "vi" };
      if (romanMap[baseClass] && candBase === romanMap[baseClass]) return 92;
      if (baseClass.length >= 2 && (candBase.includes(baseClass) || baseClass.includes(candBase))) {
        return 85;
      }
      if (
        baseClass.length === 1 &&
        (new RegExp(`(^|\\s)${escapeRe(baseClass)}([a-z]|\\s|$)`).test(candBase) ||
          (romanMap[baseClass] &&
            new RegExp(`(^|\\s)${escapeRe(romanMap[baseClass])}([a-z]|\\s|$)`).test(candBase)))
      ) {
        return 82;
      }
      const clsTokens = baseClass.split(" ").filter((t) => t.length >= 1);
      let hits = 0;
      for (const tok of clsTokens) {
        const roman = romanMap[tok];
        if (
          new RegExp(`(^|\\s)${escapeRe(tok)}([a-z]|\\s|$)`).test(candBase) ||
          (roman && new RegExp(`(^|\\s)${escapeRe(roman)}([a-z]|\\s|$)`).test(candBase))
        ) {
          hits++;
        }
      }
      return clsTokens.length > 0 ? Math.round((hits / clsTokens.length) * 80) : 0;
    };

    const SUBJECT_GROUPS = [
      ["pak", /\bkristen\b|\bprotestan\b|\bpak\b|\b100021070\b/],
      ["pakat", /\bkatolik\b|\bpakat\b|\b100031070\b/],
      ["pah", /\bhindu\b|\bpah\b|\b100041070\b/],
      ["pab", /\bbuddha?\b|\bpab\b|\b100051070\b/],
      ["pakh", /\bkh?onghucu\b|\bpakh\b|\b100061070\b/],
      ["pai", /agama\s+islam|\bislam\b|\bpai\b|\bpabp\b|\bpendidikan\s+agama\b|\b100011070\b/],
      ["ppkn", /\bpancasila\b|\bppkn\b|\bpkn\b|\bkewarganegaraan\b|\b200010000\b/],
      ["bind", /\bbahasa\s+indonesia\b|\bb\s*indo(?:nesia)?\b|\bbind\b|\b300110000\b/],
      ["bing", /\bbahasa\s+inggris\b|\bb\s*ing(?:gris)?\b|\bbing\b|\b300210000\b/],
      ["mtk", /\bmatematika\b|\bmtk\b|\b401000000\b/],
      ["ipas", /\bipas\b|alam\s+dan\s+sosial|\b401900000\b/],
      ["pjok", /\bpjok\b|\bpenjas\w*\b|jasmani|olahraga|\b500010000\b/],
      ["sbd_musik", /\bseni\s+musik\b|\bsbd[\s_]*musik\b|\b843020200\b/],
      ["sbd_rupa", /\bseni\s+rupa\b|\bsbd[\s_]*rupa\b|\b843020100\b/],
      ["sbd_tari", /\bseni\s+tari\b|\bsbd[\s_]*tari\b|\b843020300\b/],
      ["sbd_teater", /\bseni\s+teater\b|\bsbd[\s_]*teater\b|\b843020400\b/],
      ["sbd", /\bseni\b|\bsbdp\b|\bsbd\b/],
      ["kka", /\bkoding\b|kecerdasan\s+artifisial|\bkka\b/],
      ["mulok", /\bmuatan\s+lokal\b|\bmulok\b|\bbahasa\s+(?:jawa|sunda|bali|daerah|madura|minang|batak|bugis|banjar)\b/],
      ["pbp", /berbasis\s+projek|\bpbp\b|\b200040000\b/],
    ];
    const detectGroupKey = (raw) => {
      const h = norm(raw);
      if (!h) return null;
      const hit = SUBJECT_GROUPS.find(([, re]) => re.test(h));
      return hit ? hit[0] : null;
    };
    const isCompatGroup = (a, b) => {
      if (!a || !b) return false;
      if (a === b) return true;
      if (a === "sbd" && b.startsWith("sbd_")) return true;
      if (b === "sbd" && a.startsWith("sbd_")) return true;
      return false;
    };

    const normSubj = norm(subjectName);
    const normCode = norm(subjectCode);
    const normDap = norm(dapodikCode);
    const targetGroup = detectGroupKey(`${normSubj} ${normCode}`) || detectGroupKey(normDap);
    const subjTokens = normSubj
      .split(" ")
      .filter((t) => t.length >= 3 && !["dan", "budi", "pekerti", "mata", "pelajaran", "pendidikan", "umum"].includes(t));

    const scoreSubjectText = (text) => {
      const c = norm(text);
      if (!c || /^(?:pilih|semua)/i.test(c) || /^--/.test(String(text || "").trim())) return 0;
      const candGroup = detectGroupKey(c);
      if (targetGroup && candGroup && !isCompatGroup(targetGroup, candGroup)) return 0;
      if (normDap && normDap.length >= 7) {
        const codesInText = c.match(/\b\d{7,10}\b/g) || [];
        if (codesInText.length > 0 && !codesInText.includes(normDap)) {
          const isCompatSbdCode =
            (targetGroup === "sbd" || (targetGroup || "").startsWith("sbd_")) &&
            normDap.startsWith("843020") &&
            codesInText.some((cd) => cd.startsWith("843020"));
          if (!isCompatSbdCode) return 0;
        }
      }
      let sc = 0;
      if (normDap && normDap.length >= 3 && c.includes(normDap)) sc += 120;
      if (normSubj && c.includes(normSubj)) sc += 100;
      if (normCode && normCode.length >= 2 && new RegExp(`\\b${escapeRe(normCode)}\\b`).test(c)) {
        sc += 65;
      }
      if (targetGroup && candGroup) {
        sc += targetGroup === candGroup ? 80 : 65;
      }
      if (subjTokens.length > 0) {
        const hits = subjTokens.filter((t) => c.includes(t)).length;
        sc += Math.round((hits / subjTokens.length) * 60);
      }
      return sc;
    };

    const isVisibleEl = (el) => {
      if (!el) return false;
      const st = window.getComputedStyle(el);
      if (st.display === "none" || st.visibility === "hidden" || st.opacity === "0") return false;
      if (el.offsetParent !== null || st.position === "fixed") return true;
      const modal = el.closest(".modal.show, .modal.in");
      return Boolean(modal && window.getComputedStyle(modal).display !== "none");
    };

    const waitForDomSettle = async (maxWaitMs = 2600) => {
      const started = Date.now();
      let lastSig = "";
      let stableTicks = 0;
      while (Date.now() - started < maxWaitMs) {
        const processing = Array.from(
          document.querySelectorAll(".dataTables_processing, .loading, .spinner-border")
        ).some((el) => {
          const st = window.getComputedStyle(el);
          return st.display !== "none" && st.visibility !== "hidden" && el.offsetParent !== null;
        });
        const tableRows = document.querySelectorAll("table tbody tr").length;
        const optCount = document.querySelectorAll("select option").length;
        const linkCount = document.querySelectorAll("a[href]").length;
        const sig = `${tableRows}:${optCount}:${linkCount}:${processing ? 1 : 0}`;
        if (!processing && sig === lastSig && (tableRows > 0 || optCount > 2)) {
          stableTicks++;
          if (stableTicks >= 2) break;
        } else {
          stableTicks = 0;
          lastSig = sig;
        }
        await sleep(260);
      }
    };

    // 1. Tunggu render awal DataTables / AJAX
    await waitForDomSettle(2400);

    // 2. Pilih dropdown Kelas/Rombel bila ada & cocok
    let classSelected = false;
    let selectedClassSel = null;
    if (className) {
      const selects = Array.from(document.querySelectorAll("select:not([disabled])"));
      let bestSel = null;
      let bestOpt = null;
      let bestSc = 0;
      for (const sel of selects) {
        const selHint = `${sel.name || ""} ${sel.id || ""} ${sel.className || ""} ${
          sel.closest("div, td, label, .form-group")?.textContent || ""
        }`.toLowerCase();
        const looksClassSel = /kelas|rombel|rombongan|tingkat/.test(selHint);
        for (const opt of Array.from(sel.options)) {
          if (!opt.value) continue;
          const sc = scoreClassOption(opt.textContent || "") + (looksClassSel ? 20 : 0);
          if (sc > bestSc) {
            bestSc = sc;
            bestSel = sel;
            bestOpt = opt;
          }
        }
      }
      if (bestSel && bestOpt && bestSc >= 65) {
        selectedClassSel = bestSel;
        const changed = triggerSelect(bestSel, bestOpt, true);
        classSelected = true;
        if (changed) {
          await sleep(500);
          if (normSubj || normCode || normDap) {
            const depStart = Date.now();
            while (Date.now() - depStart < 3200) {
              const hasPopulatedMapel = Array.from(document.querySelectorAll("select:not([disabled])")).some((s) => {
                if (s === bestSel) return false;
                const h = `${s.name || ""} ${s.id || ""}`.toLowerCase();
                return !/length|entries|per_page|datatable/.test(h) && s.options.length > 1;
              });
              if (hasPopulatedMapel) break;
              await sleep(220);
            }
          }
          await waitForDomSettle(2600);
        }
      }
    }

    // 3. Pilih dropdown Mata Pelajaran bila dibutuhkan (tp / nilai / ekskul)
    let subjectSelected = false;
    if (normSubj || normCode || normDap) {
      const selects = Array.from(document.querySelectorAll("select:not([disabled])"));
      let bestSel = null;
      let bestOpt = null;
      let bestSc = 0;
      for (const sel of selects) {
        if (sel === selectedClassSel) continue;
        const selHint = `${sel.name || ""} ${sel.id || ""} ${sel.className || ""}`.toLowerCase();
        if (/length|entries|per_page|datatable/i.test(selHint)) continue;
        for (const opt of Array.from(sel.options)) {
          if (!opt.value) continue;
          const sc = scoreSubjectText(`${opt.textContent || ""} ${opt.value || ""}`);
          if (sc > bestSc) {
            bestSc = sc;
            bestSel = sel;
            bestOpt = opt;
          }
        }
      }
      if (bestSel && bestOpt && bestSc >= 45) {
        const changed = triggerSelect(bestSel, bestOpt, true);
        subjectSelected = true;
        if (changed) {
          await sleep(550);
          await waitForDomSettle(3200);
        }
      }
    }

    // Jika tabel memakai DataTables length selector (10/25/50/100/All), pilih opsi terbesar agar semua siswa/TP terbaca!
    for (const sel of Array.from(document.querySelectorAll('select[name$="_length"], .dataTables_length select'))) {
      let pick = null;
      let maxNum = 0;
      for (const opt of Array.from(sel.options)) {
        const num = Number(opt.value);
        if (num === -1 || /semua|all/i.test(opt.textContent || "")) {
          pick = opt;
          break;
        }
        if (Number.isFinite(num) && num > maxNum) {
          maxNum = num;
          pick = opt;
        }
      }
      if (pick && sel.value !== pick.value) {
        triggerSelect(sel, pick);
        await sleep(350);
        await waitForDomSettle(1800);
      }
    }

    // 3b. Klik tombol Tampilkan/Filter jika ada di form <select> (bukan form upload file!)
    const allSelects = Array.from(document.querySelectorAll("select:not([disabled])"));
    for (const sel of allSelects) {
      const f = sel.closest("form");
      if (!f || f.querySelector('input[type="file"]') || /multipart/i.test(f.enctype || "")) continue;
      const filterBtn = Array.from(f.querySelectorAll('button, input[type="submit"]')).find((b) => {
        const lbl = (b.textContent || b.value || "").replace(/\s+/g, " ").trim();
        return (
          /^(tampilkan|cari|filter|lihat|pilih|proses|muat|load|cek|ok)$/i.test(lbl) &&
          !/simpan|save|upload|unggah|import|impor|hapus|delete|reset|kembali/i.test(lbl)
        );
      });
      if (filterBtn) {
        const beforeRows = document.querySelectorAll("table tbody tr").length;
        const beforeLinks = document.querySelectorAll("a[href]").length;
        filterBtn.click();
        await sleep(400);
        await waitForDomSettle(2400);
        const afterRows = document.querySelectorAll("table tbody tr").length;
        const afterLinks = document.querySelectorAll("a[href]").length;
        if (afterRows !== beforeRows || afterLinks !== beforeLinks) break;
      }
    }

    // Cek ulang kalau navigasi memicu login
    if (checkSessionExpired()) {
      return {
        ok: false,
        sessionExpired: true,
        error: "Sesi login guru di E-Raport Dapodik habis saat memilih filter.",
      };
    }

    // 4. Cari sub-page link mapel jika tidak ada dropdown mapel yang cocok
    let nextSubPageUrl = "";
    if (allowSubPageRedirect && !subjectSelected && (normSubj || normCode || normDap)) {
      const pageLinks = Array.from(document.querySelectorAll("a[href]"))
        .map((a) => {
          const href = a.getAttribute("href") || "";
          let absUrl = "";
          try {
            const u = new URL(href, window.location.href);
            if (u.origin === origin) absUrl = u.href;
          } catch {
            // ignore
          }
          const ctx = (
            a.closest("tr, .card, .box, li")?.textContent ||
            a.textContent ||
            ""
          )
            .replace(/\s+/g, " ")
            .trim();
          return {
            absUrl,
            href,
            text: (a.textContent || "").replace(/\s+/g, " ").trim(),
            sc: scoreSubjectText(`${ctx} ${href}`),
          };
        })
        .filter(
          (l) =>
            l.absUrl &&
            l.absUrl !== window.location.href &&
            l.sc >= 45 &&
            !/logout|keluar|login|hapus|delete/i.test(`${l.text} ${l.href}`) &&
            !/\.xlsx|download|export|format|template|f_tp|f_nilai/i.test(`${l.text} ${l.href}`)
        )
        .sort((a, b) => b.sc - a.sc);
      if (pageLinks[0]) {
        nextSubPageUrl = pageLinks[0].absUrl;
      }
    }

    const extractFlatHeaders = (t) => {
      const theadRows = Array.from(t.querySelectorAll("thead tr"));
      const firstTr = theadRows.length === 0 ? t.querySelector("tr") : null;
      const rowsToRead = theadRows.length > 0 ? theadRows : firstTr ? [firstTr] : [];
      if (rowsToRead.length === 0) return [];
      const grid = [];
      for (let r = 0; r < rowsToRead.length; r++) {
        grid[r] = grid[r] || [];
        let col = 0;
        for (const cell of Array.from(rowsToRead[r].querySelectorAll("th, td"))) {
          while (grid[r][col] !== undefined) col++;
          const rs = Math.max(1, parseInt(cell.getAttribute("rowspan") || "1", 10) || 1);
          const cs = Math.max(1, parseInt(cell.getAttribute("colspan") || "1", 10) || 1);
          const txt = (cell.textContent || "").replace(/\s+/g, " ").trim();
          for (let dr = 0; dr < rs; dr++) {
            grid[r + dr] = grid[r + dr] || [];
            for (let dc = 0; dc < cs; dc++) {
              if (dr === 0 || !grid[r + dr][col + dc]) {
                grid[r + dr][col + dc] = txt;
              }
            }
          }
          col += cs;
        }
      }
      const totalCols = Math.max(...grid.map((row) => row.length), 0);
      const out = [];
      for (let c = 0; c < totalCols; c++) {
        let leaf = "";
        for (let r = grid.length - 1; r >= 0; r--) {
          const val = (grid[r]?.[c] || "").trim();
          if (val) {
            leaf = val;
            break;
          }
        }
        out.push(leaf);
      }
      return out;
    };

    const scoreTable = (t) => {
      const hdrs = extractFlatHeaders(t).map((h) => h.toLowerCase());
      const hJoined = hdrs.join(" | ");
      const tbodyRows = Array.from(t.querySelectorAll("tbody tr")).filter((tr) => {
        const txt = (tr.textContent || "").trim().toLowerCase();
        const hasInputs = tr.querySelectorAll("input:not([type='hidden']), textarea, select").length > 0;
        return (txt.length > 0 || hasInputs) && !/tidak ada data|no data available|empty|belum ada/i.test(txt);
      });
      const fallbackRows =
        tbodyRows.length === 0 && t.querySelectorAll("tbody tr").length === 0
          ? Array.from(t.querySelectorAll("tr"))
              .slice(1)
              .filter((tr) => {
                const txt = (tr.textContent || "").trim().toLowerCase();
                const hasInputs =
                  tr.querySelectorAll("input:not([type='hidden']), textarea, select").length > 0;
                return (txt.length > 0 || hasInputs) && !/tidak ada data|no data available|empty|belum ada/i.test(txt);
              })
          : [];
      const rowCount = tbodyRows.length > 0 ? tbodyRows.length : fallbackRows.length;
      if (rowCount === 0) return -10000;
      const sampleRow = tbodyRows[0] || fallbackRows[0];
      const firstRowCells = sampleRow?.querySelectorAll("td, th").length || 0;
      const isSummaryTable =
        hdrs.length > 0 &&
        /(jumlah\s+siswa|jumlah\s+guru|jumlah\s+rombel|progres|status\s+kirim|statistik|rekap\s+dashboard|info\s+sekolah)/i.test(
          hJoined
        );
      let score = Math.min(rowCount, 120) * 2 + Math.min(firstRowCells, 10) * 3;
      if (isSummaryTable) score -= 350;
      if (preferredKind === "siswa") {
        const hasNisn = /\b(nisn|nis|nipd)\b/.test(hJoined);
        const hasNama = /\b(nama|peserta\s+didik|siswa)\b/.test(hJoined);
        if (hasNisn && hasNama) score += 500;
        else if (hasNisn || hasNama) score += 160;
        else score -= 450;
      } else if (preferredKind === "tp") {
        const hasTp = /(tujuan\s+pembelajaran|deskripsi\s+tp|kode\s+tp|rumusan|kompetensi|\btp\b)/.test(hJoined);
        if (hasTp) score += 500;
        else score -= 450;
      } else if (preferredKind === "nilai") {
        const hasNilai = /(nilai|skor|angka|sumatif|capaian|kompetensi|nisn|nama)/.test(hJoined);
        if (hasNilai) score += 400;
        else score -= 350;
      } else if (preferredKind === "ekskul") {
        const hasEks = /(ekskul|ekstrakurikuler|kegiatan|predikat|keterangan|pembina)/.test(hJoined);
        if (hasEks) score += 450;
        else score -= 450;
      } else if (preferredKind === "absensi") {
        const hasAtt = /(sakit|izin|ijin|alpa|alpha|tanpa\s+keterangan|kehadiran|catatan\s+wali|kenaikan|kelulusan)/.test(
          hJoined
        );
        if (hasAtt) score += 500;
        else score -= 450;
      }
      return score;
    };

    const collectPageData = () => {
      const tableList = Array.from(document.querySelectorAll("table"));
      let bestTable = null;
      let bestTableScore = -9999;
      for (const t of tableList) {
        const sc = scoreTable(t);
        if (sc > bestTableScore) {
          bestTableScore = sc;
          bestTable = t;
        }
      }

      let headers = [];
      let rows = [];
      const nilaiWebRows = [];
      const tpWebRows = [];
      let nilaiWebTpHeaders = [];
      if (bestTable && (!preferredKind || bestTableScore >= 0)) {
        headers = extractFlatHeaders(bestTable);
        const bodyRows = Array.from(bestTable.querySelectorAll("tbody tr"));
        const theadCnt = bestTable.querySelectorAll("thead tr").length;
        const srcRows =
          bodyRows.length > 0 ? bodyRows : Array.from(bestTable.querySelectorAll("tr")).slice(Math.max(1, theadCnt));
        rows = srcRows
          .map((tr) =>
            Array.from(tr.querySelectorAll("td, th")).map((cell) => {
              const inp = cell.querySelector("input:not([type='hidden']), textarea, select");
              if (inp) {
                if (inp.tagName === "SELECT") {
                  const s = inp;
                  return (s.options[s.selectedIndex]?.text || s.value || "").trim();
                }
                return (inp.value || "").trim();
              }
              return (cell.textContent || "").replace(/\s+/g, " ").trim();
            })
          )
          .filter((r) => r.some((c) => c.length > 0));

        // Deteksi tabel Input Nilai Web langsung (/input_nil_rapor: nilai1, tp1_tg[], tp1_rd[])
        const lowerHdrs = headers.map((h) => h.toLowerCase());
        const nameColIdx = lowerHdrs.findIndex(
          (h) => h.includes("nama") && !/(sekolah|guru|mapel|kelas|rombel)/.test(h)
        );
        const nisnColIdx = lowerHdrs.findIndex((h) => h.includes("nisn") || /\bnis\b/.test(h));
        const descColIdx = lowerHdrs.findIndex(
          (h) =>
            (h.includes("deskripsi") || h.includes("capaian") || h.includes("keterangan")) &&
            !/tanpa\s+keterangan/.test(h)
        );
        const readInputTextVal = (el) => {
          if (!el) return "";
          if (el.tagName === "SELECT") {
            return (el.options[el.selectedIndex]?.text || el.value || "").trim();
          }
          return (el.value || el.textContent || "").replace(/\s+/g, " ").trim();
        };
        const extractCheckboxTpLabel = (box, tdEl) => {
          const cand =
            box.getAttribute("data-original-title") ||
            box.getAttribute("data-bs-original-title") ||
            box.getAttribute("title") ||
            box.getAttribute("aria-label") ||
            box.getAttribute("data-tp") ||
            box.closest("label, span, div")?.getAttribute("title") ||
            box.closest("label, span, div")?.getAttribute("data-original-title") ||
            "";
          const cleaned = String(cand).replace(/\s+/g, " ").trim();
          if (cleaned && !/^(t|r|pilih|centang)$/i.test(cleaned)) return cleaned;
          if (tdEl) {
            const cellIdx = Array.from(tdEl.parentElement?.children || []).indexOf(tdEl);
            const hdr = cellIdx >= 0 ? (headers[cellIdx] || "").trim() : "";
            if (hdr && !/^(t|r|tp|no|nis|nisn|nama|nilai)$/i.test(hdr)) return hdr;
          }
          return "";
        };
        let nilaiWebTpHeadersLocal = [];
        for (let rIdx = 0; rIdx < srcRows.length; rIdx++) {
          const tr = srcRows[rIdx];
          const scoreInp = tr.querySelector(
            'input[name^="nilai" i]:not([type="hidden"]), input[id^="nilai" i]:not([type="hidden"])'
          );
          const tgBoxes = Array.from(tr.querySelectorAll('input[type="checkbox"][name*="_tg" i]'));
          const rdBoxes = Array.from(tr.querySelectorAll('input[type="checkbox"][name*="_rd" i]'));
          if (!scoreInp && tgBoxes.length === 0 && rdBoxes.length === 0) continue;

          if (nilaiWebTpHeadersLocal.length === 0 && (tgBoxes.length > 0 || rdBoxes.length > 0)) {
            const refBoxes = tgBoxes.length >= rdBoxes.length ? tgBoxes : rdBoxes;
            nilaiWebTpHeadersLocal = refBoxes.map((box) =>
              extractCheckboxTpLabel(box, box.closest("td, th"))
            );
          }

          const cells = Array.from(tr.querySelectorAll("td, th")).map((c) =>
            (c.textContent || "").replace(/\s+/g, " ").trim()
          );
          const studentName = (nameColIdx >= 0 ? cells[nameColIdx] : cells[1] || cells[0] || "").trim();
          const nisnSource = nisnColIdx >= 0 ? cells[nisnColIdx] || "" : cells.join(" ");
          const nisnDigits = (nisnSource.match(/\d{8,12}/g) || [])[0] || "";
          const rawScore = (scoreInp?.value || "").trim().replace(",", ".");
          const numScore = rawScore === "" ? null : Number(rawScore);

          const textControls = Array.from(
            tr.querySelectorAll(
              'textarea, input[type="text"]:not([name^="nilai" i]):not([id^="nilai" i]):not([type="hidden"])'
            )
          );
          const highCtrl = textControls.find((el) =>
            /tinggi|_tg|desk_tg|optimal|tercapai|capaian_1|desk_1/i.test(
              `${el.name || ""} ${el.id || ""} ${el.placeholder || ""} ${el.className || ""}`
            )
          );
          const lowCtrl = textControls.find(
            (el) =>
              el !== highCtrl &&
              /rendah|_rd|desk_rd|peningkatan|bimbingan|capaian_2|desk_2/i.test(
                `${el.name || ""} ${el.id || ""} ${el.placeholder || ""} ${el.className || ""}`
              )
          );
          const singleDescCtrl = textControls.find(
            (el) =>
              el !== highCtrl &&
              el !== lowCtrl &&
              /deskripsi|capaian|kompetensi|keterangan/i.test(
                `${el.name || ""} ${el.id || ""} ${el.placeholder || ""} ${el.className || ""}`
              )
          );
          const highestDescription = readInputTextVal(highCtrl);
          const lowestDescription = readInputTextVal(lowCtrl);
          const cellDesc =
            descColIdx >= 0 && !tr.querySelectorAll("td, th")[descColIdx]?.querySelector("input, textarea")
              ? cells[descColIdx] || ""
              : "";
          const description =
            readInputTextVal(singleDescCtrl) ||
            [highestDescription, lowestDescription].filter(Boolean).join(" ").trim() ||
            cellDesc;

          nilaiWebRows.push({
            rowIndex: rIdx + 1,
            name: studentName,
            nisnRaw: nisnDigits,
            score: numScore !== null && Number.isFinite(numScore) ? numScore : null,
            tpOptimalChecked: tgBoxes.map((b) => Boolean(b.checked)),
            tpNeedsHelpChecked: rdBoxes.map((b) => Boolean(b.checked)),
            highestDescription: highestDescription || undefined,
            lowestDescription: lowestDescription || undefined,
            description: description || undefined,
          });
        }
        nilaiWebTpHeaders = nilaiWebTpHeadersLocal;

        // Deteksi tabel Tujuan Pembelajaran (/tujuan_pembelajaran -> /buka_tujuan & mode tambah_tujuan)
        const isTpLikeTable =
          preferredKind === "tp" ||
          lowerHdrs.some((h) => h.includes("tujuan pembelajaran")) ||
          Boolean(
            bestTable.querySelector(
              'button[onclick*="hapus_tujuan" i], a[onclick*="hapus_tujuan" i], input[name^="id_komp" i], textarea[name^="ringkasan_kompetensi" i]'
            )
          );
        if (isTpLikeTable) {
          const tingkatColIdx = lowerHdrs.findIndex((h) => /\btingkat\b|\bkelas\b/.test(h));
          const faseColIdx = lowerHdrs.findIndex((h) => /\bfase\b/.test(h));
          const semColIdx = lowerHdrs.findIndex((h) => /\bsem/.test(h));
          const tpColIdx = lowerHdrs.findIndex((h) => h.includes("tujuan") || h.includes("deskripsi"));
          const statusColIdx = lowerHdrs.findIndex((h) => h.includes("status"));
          const readCellVal = (trEl, colIdx, namePrefix) => {
            const ctrl = namePrefix
              ? trEl.querySelector(`[name^="${namePrefix}" i]:not([type="hidden"])`)
              : null;
            if (ctrl) {
              if (ctrl.tagName === "SELECT") {
                return (ctrl.options[ctrl.selectedIndex]?.text || ctrl.value || "").trim();
              }
              return (ctrl.value || "").trim();
            }
            if (colIdx >= 0) {
              const td = trEl.querySelectorAll("td, th")[colIdx];
              return td ? (td.textContent || "").replace(/\s+/g, " ").trim() : "";
            }
            return "";
          };
          for (let rIdx = 0; rIdx < srcRows.length; rIdx++) {
            const tr = srcRows[rIdx];
            const idInp = tr.querySelector('input[name^="id_komp" i]');
            const delBtn = tr.querySelector('[onclick*="hapus_tujuan" i]');
            const ocMatch = (delBtn?.getAttribute("onclick") || "").match(
              /hapus_tujuan\s*\(\s*['"]([^'"]+)['"]/i
            );
            const idKomp = (idInp?.value || ocMatch?.[1] || "").trim();
            const tpText = readCellVal(tr, tpColIdx >= 0 ? tpColIdx : 4, "ringkasan_kompetensi");
            if (!idKomp && !tpText) continue;
            const tingkatRaw = readCellVal(tr, tingkatColIdx >= 0 ? tingkatColIdx : 1, "tingkat");
            const faseRaw = readCellVal(tr, faseColIdx >= 0 ? faseColIdx : 2, "jenis");
            const semRaw = readCellVal(tr, semColIdx >= 0 ? semColIdx : 3, "semester");
            const statusRaw = readCellVal(tr, statusColIdx >= 0 ? statusColIdx : 5, "status");
            const semNum = parseInt(String(semRaw).replace(/[^0-9]/g, ""), 10);
            tpWebRows.push({
              rowIndex: rIdx + 1,
              idKomp,
              tingkat: /^pilih/i.test(tingkatRaw) ? "" : tingkatRaw,
              fase: /^pilih/i.test(faseRaw) ? "" : faseRaw,
              semester: Number.isFinite(semNum) && (semNum === 1 || semNum === 2) ? semNum : undefined,
              text: tpText,
              status: statusRaw || "Aktif",
            });
          }
        }
      }

      const seenExcel = new Set();
      const excelLinks = [];
      const pushExcelUrl = (rawUrl, text, ctx) => {
        if (!rawUrl || rawUrl === "#" || /^javascript:/i.test(rawUrl)) return;
        try {
          const u = new URL(rawUrl, window.location.href);
          if (u.origin !== origin || seenExcel.has(u.href)) return;
          seenExcel.add(u.href);
          excelLinks.push({ text, href: rawUrl, absUrl: u.href, contextText: ctx });
        } catch {
          // ignore
        }
      };

      const excelMatcher =
        /(\.xlsx|\.xls|\bexcel\b|\bxls\b|download|unduh|export|ekspor|format|template|f_nilai|f_tp|f_ekskul|f_nilai_ekskul|formatekskul|format_import)/i;

      for (const el of Array.from(
        document.querySelectorAll("a[href], button, [data-href], [data-url], [data-download], [onclick]")
      )) {
        const href =
          el.getAttribute("href") ||
          el.getAttribute("data-href") ||
          el.getAttribute("data-url") ||
          el.getAttribute("data-download") ||
          "";
        const onclickAttr = el.getAttribute("onclick") || "";
        const label = (
          el.textContent ||
          el.getAttribute("title") ||
          el.getAttribute("aria-label") ||
          ""
        )
          .replace(/\s+/g, " ")
          .trim();
        const ctx = (el.closest("tr, .card, .box, li, .panel, div")?.textContent || label)
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 220);
        const combined = `${label} ${href} ${onclickAttr}`;
        if (!excelMatcher.test(combined)) continue;
        if (/logout|keluar|hapus|delete/i.test(`${label} ${href}`)) continue;

        if (href && href !== "#" && !/^javascript:/i.test(href)) {
          pushExcelUrl(href, label, ctx);
        } else if (onclickAttr) {
          const m = onclickAttr.match(/['"]([^'"]*(?:\.xlsx?|[a-z0-9/_-]+(?:download|export|format|template|f_nilai|f_tp|f_ekskul)[^'"]*))['"]/i);
          if (m && m[1]) pushExcelUrl(m[1], label, ctx);
        }
      }

      // Tangkap GET <form> tombol Download/Format/Export
      for (const f of Array.from(document.querySelectorAll("form"))) {
        if (f.querySelector('input[type="file"]')) continue;
        const method = (f.getAttribute("method") || "GET").toUpperCase();
        if (method !== "GET") continue;
        const action = f.getAttribute("action") || window.location.href;
        const btnText = Array.from(f.querySelectorAll('button, input[type="submit"]'))
          .map((b) => (b.textContent || b.value || "").replace(/\s+/g, " ").trim())
          .join(" ");
        if (!excelMatcher.test(`${action} ${btnText}`)) continue;
        try {
          const u = new URL(action, window.location.href);
          for (const inp of Array.from(f.querySelectorAll("input[name], select[name]"))) {
            const name = inp.getAttribute("name");
            if (!name) continue;
            if (inp.type === "checkbox" || inp.type === "radio") {
              if (!inp.checked) continue;
            }
            u.searchParams.set(name, inp.value || "");
          }
          pushExcelUrl(u.href, btnText || "Download Format", btnText);
        } catch {
          // ignore
        }
      }

      const extractCleanFormContext = (f) => {
        const box = f.closest(".modal, .card, .box, .panel, section, tr") || f;
        const clone = box.cloneNode(true);
        clone.querySelectorAll("select, table").forEach((el) => el.remove());
        return (clone.textContent || f.textContent || "").replace(/\s+/g, " ").trim().slice(0, 220);
      };

      const pageMetaCsrf =
        document.querySelector('meta[name="csrf-token"], meta[name="X-CSRF-TOKEN"]')?.getAttribute("content") ||
        document.querySelector('input[type="hidden"][name="_token"]')?.value ||
        "";

      const collectFormsOnPage = (triggerOnclick = "") => {
        const openModalForms = Array.from(document.querySelectorAll(".modal.show form, .modal.in form")).filter(
          (f) => {
            const modal = f.closest(".modal");
            return Boolean(
              modal &&
                window.getComputedStyle(modal).display !== "none" &&
                f.querySelector('input[type="file"]')
            );
          }
        );
        const rawForms = openModalForms.length > 0 ? openModalForms : Array.from(document.querySelectorAll("form"));
        const found = rawForms
          .map((f, idx) => {
            const fileInp = f.querySelector('input[type="file"]');
            const hiddenFields = {};
            f.querySelectorAll('input[type="hidden"]').forEach((h) => {
              if (h.name) hiddenFields[h.name] = h.value;
            });
            f.querySelectorAll("select[name]").forEach((sel) => {
              if (sel.name && !hiddenFields[sel.name] && sel.value) {
                hiddenFields[sel.name] = sel.value;
              }
            });
            if (pageMetaCsrf && !hiddenFields._token) {
              hiddenFields._token = pageMetaCsrf;
            }
            const rawAction = (f.getAttribute("action") || "").trim();
            let actionUrl = window.location.href;
            try {
              actionUrl = new URL(rawAction || window.location.href, window.location.href).href;
            } catch {
              // keep current href
            }
            const needsModalSubmit =
              !rawAction ||
              rawAction === "#" ||
              /^javascript:/i.test(rawAction) ||
              actionUrl === window.location.href;
            return {
              index: idx,
              action: actionUrl,
              method: (f.getAttribute("method") || "POST").toUpperCase(),
              hasFileInput: Boolean(fileInp),
              fileFieldName: fileInp?.getAttribute("name") || fileInp?.getAttribute("id") || "file",
              hiddenFields,
              contextText: extractCleanFormContext(f),
              pageUrl: window.location.href,
              needsModalSubmit,
              triggerOnclick: triggerOnclick || undefined,
            };
          })
          .filter((f) => f.hasFileInput);

        if (found.length === 0) {
          const standaloneFile = document.querySelector('input[type="file"]');
          if (standaloneFile) {
            const hiddenFields = {};
            if (pageMetaCsrf) hiddenFields._token = pageMetaCsrf;
            found.push({
              index: 0,
              action: window.location.href,
              method: "POST",
              hasFileInput: true,
              fileFieldName: standaloneFile.getAttribute("name") || standaloneFile.getAttribute("id") || "file",
              hiddenFields,
              contextText: extractCleanFormContext(standaloneFile),
              pageUrl: window.location.href,
              needsModalSubmit: true,
              triggerOnclick: triggerOnclick || undefined,
            });
          }
        }
        return found;
      };

      return { bestTableScore, headers, rows, excelLinks, nilaiWebRows, nilaiWebTpHeaders, tpWebRows, forms: collectFormsOnPage() };
    };

    let extracted = collectPageData();
    let mergedForms = [...(extracted.forms || [])];
    const mergeForms = (incomingForms, triggerOnclick = "") => {
      const seen = new Set(mergedForms.map((f) => `${f.action}|${f.fileFieldName}`));
      for (const f of incomingForms || []) {
        const enriched = triggerOnclick && !f.triggerOnclick ? { ...f, triggerOnclick } : f;
        const key = `${enriched.action}|${enriched.fileFieldName}`;
        if (!seen.has(key)) {
          seen.add(key);
          mergedForms.push(enriched);
        }
      }
    };
    const mergeExcelLinks = (incomingLinks) => {
      const seen = new Set((extracted.excelLinks || []).map((l) => l.absUrl));
      for (const l of incomingLinks || []) {
        if (l.absUrl && !seen.has(l.absUrl)) {
          seen.add(l.absUrl);
          extracted.excelLinks.push(l);
        }
      }
    };

    // 5b. Jika tabel absensi, link Excel, atau form upload belum ditemukan, cek nav-tabs pada halaman yang sama
    const needsTabProbe =
      (preferredKind === "absensi" && (extracted.bestTableScore < 0 || extracted.rows.length === 0)) ||
      ((preferredKind === "nilai" || preferredKind === "ekskul") &&
        extracted.excelLinks.length === 0 &&
        extracted.nilaiWebRows.length === 0) ||
      ((stopCriteria === "form" ||
        stopCriteria === "excel_or_form" ||
        preferredKind === "tp" ||
        preferredKind === "nilai" ||
        preferredKind === "ekskul") &&
        mergedForms.length === 0);
    if (needsTabProbe) {
      const tabRegex =
        preferredKind === "absensi"
          ? /absen|kehadiran|ketidakhadiran|presensi|catatan/i
          : /import|impor|unggah|upload|format|download|excel/i;
      const tabLinks = Array.from(
        document.querySelectorAll('.nav-tabs a, .nav-pills a, [role="tab"], [data-toggle="tab"], [data-bs-toggle="tab"]')
      ).filter((t) => tabRegex.test((t.textContent || "").trim()));
      for (const tl of tabLinks.slice(0, 4)) {
        tl.click();
        await sleep(350);
        await waitForDomSettle(1800);
        const cand = collectPageData();
        mergeForms(cand.forms);
        mergeExcelLinks(cand.excelLinks);
        const betterAbsensi = preferredKind === "absensi" && cand.bestTableScore > extracted.bestTableScore;
        const betterExcel =
          (preferredKind === "nilai" || preferredKind === "ekskul") &&
          cand.excelLinks.length > extracted.excelLinks.length;
        const betterTpExcel =
          preferredKind === "tp" && cand.excelLinks.length > extracted.excelLinks.length;
        if (betterAbsensi || betterExcel || betterTpExcel) {
          extracted = cand;
        }
        const formSatisfied =
          (stopCriteria !== "form" && stopCriteria !== "excel_or_form") || mergedForms.length > 0;
        if (
          formSatisfied &&
          ((preferredKind === "absensi" && extracted.rows.length > 0 && extracted.bestTableScore >= 200) ||
            ((preferredKind === "nilai" || preferredKind === "ekskul") && extracted.excelLinks.length > 0) ||
            (stopCriteria === "form" && mergedForms.length > 0))
        ) {
          break;
        }
      }
    }

    // 5c. Probe tombol/link pemicu Modal AJAX Import (mis. onclick="import_tujuan('200010000','SD')")
    const needsModalImportProbe =
      mergedForms.length === 0 &&
      (stopCriteria === "form" ||
        stopCriteria === "excel_or_form" ||
        preferredKind === "tp" ||
        preferredKind === "nilai" ||
        preferredKind === "ekskul");
    if (needsModalImportProbe) {
      const isInNavChrome = (el) =>
        Boolean(el.closest(".sidebar-menu, .main-sidebar, .sidebar-wrapper, .metismenu, nav, header, .topbar"));
      const matchesImportTrigger = (el) => {
        if (isInNavChrome(el)) return false;
        const txt = (el.textContent || el.value || "").replace(/\s+/g, " ").trim();
        const oc = (el.getAttribute("onclick") || "").trim();
        const href = (el.getAttribute("href") || "").trim();
        if (
          /hapus|delete|logout|keluar|download|unduh|format_import|cetak|pdf|tambah_tujuan|ubah_thema/i.test(
            `${txt} ${oc} ${href}`
          )
        ) {
          return false;
        }
        if (preferredKind === "tp") {
          return (
            /import_tujuan|import_tp|impor_tp/i.test(oc) ||
            /^(?:import|impor|unggah|upload)\s*(?:tp|tujuan)/i.test(txt)
          );
        }
        if (preferredKind === "nilai") {
          return (
            /import_nil|buka_format_import|impor_nil/i.test(oc) ||
            /^(?:import|impor|unggah|upload)\s*(?:nilai|rapor)/i.test(txt)
          );
        }
        if (preferredKind === "ekskul") {
          return (
            /import_ekskul|impor_ekskul|buka_import_ekskul/i.test(oc) ||
            /^(?:import|impor|unggah|upload)\s*(?:ekskul|ekstra)/i.test(txt)
          );
        }
        return false;
      };

      const triggers = Array.from(document.querySelectorAll('a, button, input[type="button"]'))
        .filter(matchesImportTrigger)
        .map((el) => {
          const txt = (el.textContent || el.value || "").replace(/\s+/g, " ").trim();
          const oc = (el.getAttribute("onclick") || "").trim();
          const rowCtx = (el.closest("tr, .card, .box, li, .panel")?.textContent || txt)
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 300);
          let sc = scoreSubjectText(`${oc} ${txt} ${rowCtx}`);
          if (normDap && normDap.length >= 5 && oc.includes(normDap)) sc += 150;
          return { el, oc, rowCtx, sc };
        })
        .sort((a, b) => b.sc - a.sc);

      const hasSubjFilter = Boolean((preferredKind === "tp" || preferredKind === "nilai") && (normSubj || normCode || normDap));
      let triggersToProbe = triggers;
      if (hasSubjFilter) {
        if (triggers.length > 1) {
          triggersToProbe = triggers.filter((t) => t.sc >= 45).slice(0, 2);
        } else if (triggers.length === 1) {
          const single = triggers[0];
          const candGrp = detectGroupKey(`${single.oc} ${single.rowCtx}`);
          const conflictsGrp = Boolean(targetGroup && candGrp && !isCompatGroup(targetGroup, candGrp));
          const codes = norm(`${single.oc} ${single.rowCtx}`).match(/\b\d{7,10}\b/g) || [];
          const conflictsCode = Boolean(normDap && normDap.length >= 7 && codes.length > 0 && !codes.includes(normDap));
          triggersToProbe = single.sc > 0 || (!conflictsGrp && !conflictsCode) ? [single] : [];
        }
      } else {
        triggersToProbe = triggers.slice(0, 2);
      }

      for (const item of triggersToProbe) {
        const trig = item.el;
        const oc = item.oc;
        trig.click();
        const waitStart = Date.now();
        while (Date.now() - waitStart < 4200) {
          const hasVisibleFile = Array.from(document.querySelectorAll('input[type="file"]')).some(isVisibleEl);
          if (hasVisibleFile) break;
          await sleep(220);
        }
        await sleep(300);
        await waitForDomSettle(1600);
        const cand = collectPageData();
        mergeForms(cand.forms, oc);
        mergeExcelLinks(cand.excelLinks);
        if (mergedForms.length > 0) {
          if (hasSubjFilter && item.sc >= 45) subjectSelected = true;
          break;
        }
      }
    }

    const { headers, rows, excelLinks, nilaiWebRows = [], nilaiWebTpHeaders = [], tpWebRows = [] } = extracted;
    const forms = mergedForms;

    const activeSelectSummary = Array.from(document.querySelectorAll("select"))
      .slice(0, 8)
      .map((s) => ({
        name: s.getAttribute("name") || s.getAttribute("id") || "",
        selectedText: (s.options[s.selectedIndex]?.text || "").trim(),
        selectedValue: s.value || "",
      }))
      .filter((s) => s.selectedText);

    return {
      ok: true,
      pageUrl: window.location.href,
      pageTitle: document.title || "",
      classSelected,
      subjectSelected,
      nextSubPageUrl,
      headers,
      rows,
      nilaiWebRows,
      nilaiWebTpHeaders,
      tpWebRows,
      excelLinks,
      forms,
      activeSelectSummary,
    };
  })();
}

// SELF-CONTAINED: Isi dan simpan form Absensi/Catatan/Kenaikan di Tab Bayangan (world: MAIN)
function shadowSubmitAttendanceScript(params) {
  return (async () => {
    const { rows = [], className = "" } = params || {};
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    const norm = (s) =>
      String(s || "")
        .toLowerCase()
        .replace(/[_.,'`’‘-]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

    const normNisn = (s) => {
      const d = String(s || "").replace(/[^0-9]/g, "");
      if (!d || /^0+$/.test(d)) return "";
      return d.length <= 10 ? d.padStart(10, "0") : d;
    };

    const p = window.location.pathname.toLowerCase();
    const visiblePwd = Array.from(
      document.querySelectorAll('input[type="password"]:not([disabled])')
    ).find((el) => {
      const st = window.getComputedStyle(el);
      return st.display !== "none" && st.visibility !== "hidden" && el.offsetParent !== null;
    });
    const hasShell = Boolean(
      document.querySelector('a[href*="logout" i], a[href*="keluar" i], .main-sidebar, .sidebar-menu')
    );
    if (visiblePwd && (p.includes("login") || p.includes("auth") || !hasShell)) {
      return { ok: false, sessionExpired: true, error: "Sesi login guru di E-Raport Dapodik habis." };
    }

    // Pilih dropdown kelas jika tersedia (cocokkan "Kelas 6B" <-> "6B" & paksa trigger change untuk AJAX)
    if (className) {
      const stripCls = (s) =>
        norm(s)
          .replace(/\b(kelas|kls|rombel|rombongan|belajar|tingkat)\b/g, " ")
          .replace(/\s+/g, " ")
          .trim();
      const baseCls = stripCls(className) || norm(className);
      let classSelectFound = false;
      let classSelected = false;
      for (const sel of Array.from(document.querySelectorAll("select:not([disabled])"))) {
        const hint = `${sel.name || ""} ${sel.id || ""} ${sel.closest("div, td, .form-group")?.textContent || ""}`.toLowerCase();
        if (!/kelas|rombel|rombongan/.test(hint)) continue;
        classSelectFound = true;
        const opt = Array.from(sel.options).find((o) => {
          if (!o.value) return false;
          const ob = stripCls(o.textContent || "");
          return ob === baseCls || (baseCls.length === 1 && new RegExp(`(^|\\s)${baseCls}([a-z]|\\s|$)`).test(ob));
        });
        if (opt) {
          sel.value = opt.value;
          opt.selected = true;
          sel.dispatchEvent(new Event("change", { bubbles: true }));
          try {
            const jq = window.jQuery || window.$;
            if (typeof jq === "function") jq(sel).val(opt.value).trigger("change");
          } catch {
            // ignore
          }
          classSelected = true;
          await sleep(1600);
          break;
        }
      }
      if (classSelectFound && !classSelected) {
        return {
          ok: false,
          filledCount: 0,
          needsActiveTabFill: true,
          error: `Diblokir demi keamanan: Pilihan kelas "${className}" tidak ditemukan di dropdown E-Raport Dapodik (mencegah penimpaan data kelas lain).`,
        };
      }
    }

    // Tunggu tabel input muncul
    let best = null;
    let bestScore = -9999;
    for (let attempt = 0; attempt < 8; attempt++) {
      best = null;
      bestScore = -9999;
      for (const t of Array.from(document.querySelectorAll("table"))) {
        const trs = t.querySelectorAll("tbody tr");
        if (trs.length === 0) continue;
        const inputs = t.querySelectorAll("input, textarea, select").length;
        const hdrText = (t.querySelector("thead")?.textContent || "").toLowerCase();
        const hasAttHdr = /(sakit|izin|ijin|alpa|alpha|tanpa\s+keterangan|kehadiran|catatan\s+wali|kenaikan|kelulusan)/.test(
          hdrText
        );
        let sc = Math.min(trs.length, 100) * 2 + inputs;
        if (hasAttHdr) sc += 300;
        if (inputs === 0) sc -= 250;
        if (!hasAttHdr && inputs === 0) sc -= 200;
        if (sc > bestScore) {
          best = t;
          bestScore = sc;
        }
      }
      if (best && bestScore >= 0) break;
      await sleep(350);
    }

    if (!best || bestScore < 0) {
      return {
        ok: false,
        filledCount: 0,
        needsActiveTabFill: true,
        error: "Tabel input absensi/catatan tidak ditemukan di halaman tujuan.",
      };
    }

    const matchPromotionOption = (options, rawPromo) => {
      const code = String(rawPromo || "").trim().toUpperCase();
      const normPromo = norm(rawPromo);
      return Array.from(options).find((o) => {
        const txt = norm(o.textContent);
        const val = norm(o.value);
        if (code === "NAIK_KELAS") return (txt.includes("naik") && !txt.includes("tidak naik")) || val === "naik";
        if (code === "TINGGAL_KELAS") return txt.includes("tinggal") || txt.includes("tidak naik");
        if (code === "TIDAK_LULUS") return txt.includes("tidak lulus") || txt.includes("belum lulus");
        if (code === "LULUS") return txt.includes("lulus") && !txt.includes("tidak") && !txt.includes("belum");
        return Boolean(normPromo) && (txt.includes(normPromo) || val.includes(normPromo));
      });
    };

    const tableHeaderText = norm(best.querySelector("thead")?.textContent || "");
    const pageLooksAttendance = /sakit|izin|ijin|alpa|alpha|tanpa keterangan|absen|kehadiran/.test(
      tableHeaderText
    );
    const trs = Array.from(best.querySelectorAll("tbody tr"));
    const usedRows = new Set();
    let filledCount = 0;

    const setEl = (el, val) => {
      if (!el || val === undefined || val === null) return;
      el.value = String(val);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      try {
        const jq = window.jQuery || window.$;
        if (typeof jq === "function") jq(el).val(String(val)).trigger("change");
      } catch {
        // ignore
      }
    };

    const getRowMeta = (r) => {
      const cells = Array.from(r.querySelectorAll("td, th")).map((c) =>
        (c.textContent || "").replace(/\s+/g, " ").trim()
      );
      const nisns = [];
      for (const ct of cells) {
        const digits = ct.replace(/[^0-9]/g, "");
        if (digits.length >= 8 && digits.length <= 12) {
          const nn = normNisn(digits);
          if (nn) nisns.push(nn);
        }
      }
      return { r, cells, nisns };
    };
    const trMetas = trs.map(getRowMeta);

    for (const item of rows) {
      const targetNisn = normNisn(item.nisn);
      const targetName = norm(item.name);
      // 2-pass matching: Pass 1 NISN di seluruh baris; Pass 2 nama unik tanpa konflik NISN
      let trMeta = targetNisn
        ? trMetas.find((m) => !usedRows.has(m.r) && m.nisns.includes(targetNisn))
        : undefined;
      if (!trMeta && targetName) {
        const nameCandidates = trMetas.filter((m) => {
          if (usedRows.has(m.r)) return false;
          if (!m.cells.some((ct) => norm(ct) === targetName)) return false;
          if (targetNisn && m.nisns.length > 0 && !m.nisns.includes(targetNisn)) return false;
          return true;
        });
        if (nameCandidates.length === 1) trMeta = nameCandidates[0];
      }
      const tr = trMeta?.r;
      if (!tr) continue;
      usedRows.add(tr);

      const numInputs = Array.from(
        tr.querySelectorAll('input[type="number"]:not([readonly]):not([disabled]), input[type="text"]:not([readonly]):not([disabled])')
      );
      const findByName = (rx) =>
        numInputs.find((i) => rx.test(`${i.name || ""} ${i.id || ""} ${i.placeholder || ""}`));
      const sakitInp = findByName(/sakit/i) || (pageLooksAttendance ? numInputs[0] : null);
      const izinInp = findByName(/izin|ijin/i) || (pageLooksAttendance ? numInputs[1] : null);
      const alpaInp = findByName(/alpa|alpha|tanpa/i) || (pageLooksAttendance ? numInputs[2] : null);
      const noteEl =
        tr.querySelector('textarea:not([readonly]):not([disabled]), input[name*="catatan" i]') ||
        (!pageLooksAttendance ? numInputs[0] : null);
      const promoSel = tr.querySelector("select:not([disabled])");

      if (sakitInp) setEl(sakitInp, item.sick ?? 0);
      if (izinInp) setEl(izinInp, item.permission ?? 0);
      if (alpaInp) setEl(alpaInp, item.absent ?? 0);
      if (noteEl && item.note !== undefined && item.note !== null) setEl(noteEl, item.note);
      if (promoSel && item.promotion) {
        const opt = matchPromotionOption(promoSel.options, item.promotion);
        if (opt) {
          opt.selected = true;
          setEl(promoSel, opt.value);
        }
      }
      filledCount++;
    }

    if (filledCount === 0) {
      return {
        ok: false,
        filledCount: 0,
        needsActiveTabFill: true,
        error: "Tidak ada baris siswa yang cocok di tabel absensi/catatan E-Raport Dapodik.",
      };
    }

    const form = best.closest("form");
    const isSafeSubmitBtn = (b) => {
      const label = (b.textContent || b.value || "").trim();
      return (
        /simpan|save|kirim|proses/i.test(label) &&
        !/hapus|delete|reset|kembali|batal|final|sinkron|cetak|export/i.test(label)
      );
    };
    const submitBtn =
      (form &&
        Array.from(
          form.querySelectorAll(
            'button[type="submit"], input[type="submit"], button.btn-primary, button.btn-success'
          )
        ).find(isSafeSubmitBtn)) ||
      Array.from(document.querySelectorAll('button, input[type="submit"]')).find(isSafeSubmitBtn);

    if (submitBtn) {
      submitBtn.click();
      await sleep(2200);
      return { ok: true, filledCount, submitted: true };
    }
    if (form) {
      form.submit();
      await sleep(2200);
      return { ok: true, filledCount, submitted: true };
    }

    return {
      ok: false,
      filledCount,
      needsActiveTabFill: true,
      error: "Tombol Simpan tidak ditemukan otomatis pada halaman absensi/catatan.",
    };
  })();
}

// SELF-CONTAINED: Buka modal import bila perlu, suntik File ke input[type="file"], lalu klik tombol Import/Upload di Tab Bayangan (world: MAIN)
function shadowSubmitFileUploadScript(params) {
  return (async () => {
    const {
      preferredKind = "tp",
      className = "",
      subjectName = "",
      subjectCode = "",
      dapodikCode = "",
      triggerOnclick = "",
      fileFieldName = "",
      fileName = "import.xlsx",
      mimeType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      fileBase64 = "",
    } = params || {};

    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const norm = (s) =>
      String(s || "")
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    const checkSessionExpired = () => {
      const p = window.location.pathname.toLowerCase();
      const visiblePwd = Array.from(
        document.querySelectorAll('input[type="password"]:not([disabled])')
      ).find((el) => {
        const st = window.getComputedStyle(el);
        return st.display !== "none" && st.visibility !== "hidden" && el.offsetParent !== null;
      });
      const hasShell = Boolean(
        document.querySelector('a[href*="logout" i], a[href*="keluar" i], .main-sidebar, .sidebar-menu')
      );
      return Boolean(visiblePwd && (p.includes("login") || p.includes("auth") || !hasShell));
    };

    if (checkSessionExpired()) {
      return {
        ok: false,
        status: 401,
        sessionExpired: true,
        error: "Sesi login guru di E-Raport Dapodik telah habis.",
      };
    }

    const triggerSelect = (sel, opt, force = false) => {
      if (!sel || !opt) return false;
      const wasSame = sel.value === opt.value;
      if (wasSame && !force) return false;
      Array.from(sel.options).forEach((o) => {
        o.selected = o === opt;
      });
      sel.value = opt.value;
      sel.dispatchEvent(new Event("input", { bubbles: true }));
      sel.dispatchEvent(new Event("change", { bubbles: true }));
      try {
        const jq = window.jQuery || window.$;
        if (typeof jq === "function") {
          jq(sel).val(opt.value).trigger("change");
          jq(sel).trigger("select2:select");
        }
      } catch {
        // Ignore jQuery trigger error
      }
      return true;
    };

    const waitForDomSettle = async (maxWaitMs = 2400) => {
      const started = Date.now();
      let lastSig = "";
      let stableTicks = 0;
      while (Date.now() - started < maxWaitMs) {
        const processing = Array.from(
          document.querySelectorAll(".dataTables_processing, .loading, .spinner-border")
        ).some((el) => {
          const st = window.getComputedStyle(el);
          return st.display !== "none" && st.visibility !== "hidden" && el.offsetParent !== null;
        });
        const sig = `${document.querySelectorAll("table tbody tr").length}:${document.querySelectorAll("select option").length}:${document.querySelectorAll("a, button").length}:${processing ? 1 : 0}`;
        if (!processing && sig === lastSig) {
          stableTicks++;
          if (stableTicks >= 2) break;
        } else {
          stableTicks = 0;
          lastSig = sig;
        }
        await sleep(240);
      }
    };

    await waitForDomSettle(2000);

    const romanMap = { 1: "i", 2: "ii", 3: "iii", 4: "iv", 5: "v", 6: "vi", i: "1", ii: "2", iii: "3", iv: "4", v: "5", vi: "6" };
    const normTargetClass = norm(className);
    const baseClass = normTargetClass.replace(/\b(kelas|kls|rombel|rombongan\s+belajar)\b/g, " ").trim();
    const scoreClassOption = (optText) => {
      const cand = norm(optText);
      if (!cand || !baseClass || /pilih|semua|--/.test(cand)) return 0;
      const candBase = cand.replace(/\b(kelas|kls|rombel|rombongan\s+belajar)\b/g, " ").trim();
      if (candBase === baseClass) return 100;
      if (romanMap[baseClass] && candBase === romanMap[baseClass]) return 92;
      if (baseClass.length >= 2 && (candBase.includes(baseClass) || baseClass.includes(candBase))) return 85;
      if (
        baseClass.length === 1 &&
        (new RegExp(`(^|\\s)${escapeRe(baseClass)}([a-z]|\\s|$)`).test(candBase) ||
          (romanMap[baseClass] && new RegExp(`(^|\\s)${escapeRe(romanMap[baseClass])}([a-z]|\\s|$)`).test(candBase)))
      ) {
        return 82;
      }
      return 0;
    };

    const SUBJECT_GROUPS = [
      ["pak", /\bkristen\b|\bprotestan\b|\bpak\b|\b100021070\b/],
      ["pakat", /\bkatolik\b|\bpakat\b|\b100031070\b/],
      ["pah", /\bhindu\b|\bpah\b|\b100041070\b/],
      ["pab", /\bbuddha?\b|\bpab\b|\b100051070\b/],
      ["pakh", /\bkh?onghucu\b|\bpakh\b|\b100061070\b/],
      ["pai", /agama\s+islam|\bislam\b|\bpai\b|\bpabp\b|\bpendidikan\s+agama\b|\b100011070\b/],
      ["ppkn", /\bpancasila\b|\bppkn\b|\bpkn\b|\bkewarganegaraan\b|\b200010000\b/],
      ["bind", /\bbahasa\s+indonesia\b|\bb\s*indo(?:nesia)?\b|\bbind\b|\b300110000\b/],
      ["bing", /\bbahasa\s+inggris\b|\bb\s*ing(?:gris)?\b|\bbing\b|\b300210000\b/],
      ["mtk", /\bmatematika\b|\bmtk\b|\b401000000\b/],
      ["ipas", /\bipas\b|alam\s+dan\s+sosial|\b401900000\b/],
      ["pjok", /\bpjok\b|\bpenjas\w*\b|jasmani|olahraga|\b500010000\b/],
      ["sbd_musik", /\bseni\s+musik\b|\bsbd[\s_]*musik\b|\b843020200\b/],
      ["sbd_rupa", /\bseni\s+rupa\b|\bsbd[\s_]*rupa\b|\b843020100\b/],
      ["sbd_tari", /\bseni\s+tari\b|\bsbd[\s_]*tari\b|\b843020300\b/],
      ["sbd_teater", /\bseni\s+teater\b|\bsbd[\s_]*teater\b|\b843020400\b/],
      ["sbd", /\bseni\b|\bsbdp\b|\bsbd\b/],
      ["kka", /\bkoding\b|kecerdasan\s+artifisial|\bkka\b/],
      ["mulok", /\bmuatan\s+lokal\b|\bmulok\b|\bbahasa\s+(?:jawa|sunda|bali|daerah|madura|minang|batak|bugis|banjar)\b/],
      ["pbp", /berbasis\s+projek|\bpbp\b|\b200040000\b/],
    ];
    const detectGroupKey = (raw) => {
      const h = norm(raw);
      if (!h) return null;
      const hit = SUBJECT_GROUPS.find(([, re]) => re.test(h));
      return hit ? hit[0] : null;
    };
    const isCompatGroup = (a, b) => {
      if (!a || !b) return false;
      if (a === b) return true;
      if (a === "sbd" && b.startsWith("sbd_")) return true;
      if (b === "sbd" && a.startsWith("sbd_")) return true;
      return false;
    };

    const normSubj = norm(subjectName);
    const normCode = norm(subjectCode);
    const normDap = norm(dapodikCode);
    const targetGroup = detectGroupKey(`${normSubj} ${normCode}`) || detectGroupKey(normDap);
    const subjTokens = normSubj
      .split(" ")
      .filter((t) => t.length >= 3 && !["dan", "budi", "pekerti", "mata", "pelajaran", "pendidikan", "umum"].includes(t));
    const scoreSubjectText = (text) => {
      const c = norm(text);
      if (!c || /^(?:pilih|semua)/i.test(c) || /^--/.test(String(text || "").trim())) return 0;
      const candGroup = detectGroupKey(c);
      if (targetGroup && candGroup && !isCompatGroup(targetGroup, candGroup)) return 0;
      if (normDap && normDap.length >= 7) {
        const codesInText = c.match(/\b\d{7,10}\b/g) || [];
        if (codesInText.length > 0 && !codesInText.includes(normDap)) {
          const isCompatSbdCode =
            (targetGroup === "sbd" || (targetGroup || "").startsWith("sbd_")) &&
            normDap.startsWith("843020") &&
            codesInText.some((cd) => cd.startsWith("843020"));
          if (!isCompatSbdCode) return 0;
        }
      }
      let sc = 0;
      if (normDap && normDap.length >= 3 && c.includes(normDap)) sc += 120;
      if (normSubj && c.includes(normSubj)) sc += 100;
      if (normCode && normCode.length >= 2 && new RegExp(`\\b${escapeRe(normCode)}\\b`).test(c)) sc += 65;
      if (targetGroup && candGroup) sc += targetGroup === candGroup ? 80 : 65;
      if (subjTokens.length > 0) {
        const hits = subjTokens.filter((t) => c.includes(t)).length;
        sc += Math.round((hits / subjTokens.length) * 60);
      }
      return sc;
    };

    const isVisibleEl = (el) => {
      if (!el) return false;
      const st = window.getComputedStyle(el);
      if (st.display === "none" || st.visibility === "hidden" || st.opacity === "0") return false;
      if (el.offsetParent !== null || st.position === "fixed") return true;
      const modal = el.closest(".modal.show, .modal.in");
      return Boolean(modal && window.getComputedStyle(modal).display !== "none");
    };

    let selectedClassSel = null;
    if (className) {
      let bestSel = null;
      let bestOpt = null;
      let bestSc = 0;
      for (const sel of Array.from(document.querySelectorAll("select:not([disabled])"))) {
        const hint = `${sel.name || ""} ${sel.id || ""} ${sel.closest("div, td, label, .form-group")?.textContent || ""}`.toLowerCase();
        const looksClass = /kelas|rombel|rombongan|tingkat/.test(hint);
        for (const opt of Array.from(sel.options)) {
          if (!opt.value) continue;
          const sc = scoreClassOption(opt.textContent || "") + (looksClass ? 20 : 0);
          if (sc > bestSc) {
            bestSc = sc;
            bestSel = sel;
            bestOpt = opt;
          }
        }
      }
      if (bestSel && bestOpt && bestSc >= 65) {
        selectedClassSel = bestSel;
        const changed = triggerSelect(bestSel, bestOpt, true);
        if (changed) {
          await sleep(500);
          if (normSubj || normCode || normDap) {
            const depStart = Date.now();
            while (Date.now() - depStart < 3200) {
              const hasPopulated = Array.from(document.querySelectorAll("select:not([disabled])")).some((s) => {
                if (s === bestSel) return false;
                const h = `${s.name || ""} ${s.id || ""}`.toLowerCase();
                return !/length|entries|per_page|datatable/.test(h) && s.options.length > 1;
              });
              if (hasPopulated) break;
              await sleep(220);
            }
          }
          await waitForDomSettle(2400);
        }
      }
    }

    // Expand DataTables length selector agar seluruh baris mapel (urutan > 10) muncul di DOM
    for (const sel of Array.from(document.querySelectorAll('select[name$="_length"], .dataTables_length select'))) {
      let pick = null;
      let maxNum = 0;
      for (const opt of Array.from(sel.options)) {
        const num = Number(opt.value);
        if (num === -1 || /semua|all/i.test(opt.textContent || "")) {
          pick = opt;
          break;
        }
        if (Number.isFinite(num) && num > maxNum) {
          maxNum = num;
          pick = opt;
        }
      }
      if (pick && sel.value !== pick.value) {
        triggerSelect(sel, pick);
        await sleep(350);
        await waitForDomSettle(1800);
      }
    }

    if (normSubj || normCode || normDap) {
      let subjectSelectFound = false;
      let bestSel = null;
      let bestOpt = null;
      let bestSc = 0;
      for (const sel of Array.from(document.querySelectorAll("select:not([disabled])"))) {
        if (sel === selectedClassSel) continue;
        const hint = `${sel.name || ""} ${sel.id || ""} ${sel.className || ""}`.toLowerCase();
        if (/length|entries|per_page|datatable/i.test(hint)) continue;
        if (sel.options.length > 1) subjectSelectFound = true;
        for (const opt of Array.from(sel.options)) {
          if (!opt.value) continue;
          const sc = scoreSubjectText(`${opt.textContent || ""} ${opt.value || ""}`);
          if (sc > bestSc) {
            bestSc = sc;
            bestSel = sel;
            bestOpt = opt;
          }
        }
      }
      if (bestSel && bestOpt && bestSc >= 45) {
        const changed = triggerSelect(bestSel, bestOpt, true);
        if (changed) {
          await sleep(550);
          await waitForDomSettle(3000);
        }
      } else if (subjectSelectFound) {
        const hasMatchingTrigger = Array.from(document.querySelectorAll('a, button, input[type="button"]')).some((el) => {
          const oc = (el.getAttribute("onclick") || "").trim();
          const txt = (el.textContent || el.value || "").replace(/\s+/g, " ").trim();
          const rowCtx = (el.closest("tr, .card, .box, li, .panel")?.textContent || txt).replace(/\s+/g, " ").trim();
          return /import_tujuan|import_tp|import_nil/i.test(oc) && scoreSubjectText(`${oc} ${txt} ${rowCtx}`) >= 45;
        });
        if (!hasMatchingTrigger) {
          return {
            ok: false,
            status: 404,
            error: `Diblokir demi keamanan: Mata pelajaran "${subjectName || subjectCode}" tidak ditemukan pada halaman Import E-Raport Dapodik.`,
          };
        }
      }
    }

    const pickVisibleFileInput = () => {
      const inputs = Array.from(document.querySelectorAll('input[type="file"]')).filter(isVisibleEl);
      if (inputs.length === 0) return null;
      if (fileFieldName) {
        const byName = inputs.find(
          (i) => (i.getAttribute("name") || i.getAttribute("id") || "") === fileFieldName
        );
        if (byName) return byName;
      }
      return inputs.find((i) => Boolean(i.closest(".modal.show, .modal.in"))) || inputs[0];
    };

    if (!pickVisibleFileInput()) {
      const isInNavChrome = (el) =>
        Boolean(el.closest(".sidebar-menu, .main-sidebar, .sidebar-wrapper, .metismenu, nav, header, .topbar"));
      const matchesImportTrigger = (el) => {
        if (isInNavChrome(el)) return false;
        const txt = (el.textContent || el.value || "").replace(/\s+/g, " ").trim();
        const oc = (el.getAttribute("onclick") || "").trim();
        const href = (el.getAttribute("href") || "").trim();
        if (
          /hapus|delete|logout|keluar|download|unduh|format_import|cetak|pdf|tambah_tujuan|ubah_thema/i.test(
            `${txt} ${oc} ${href}`
          )
        ) {
          return false;
        }
        if (preferredKind === "tp") {
          return (
            /import_tujuan|import_tp|impor_tp/i.test(oc) ||
            /^(?:import|impor|unggah|upload)\s*(?:tp|tujuan)/i.test(txt)
          );
        }
        if (preferredKind === "nilai") {
          return (
            /import_nil|buka_format_import|impor_nil/i.test(oc) ||
            /^(?:import|impor|unggah|upload)\s*(?:nilai|rapor)/i.test(txt)
          );
        }
        if (preferredKind === "ekskul") {
          return (
            /import_ekskul|impor_ekskul|buka_import_ekskul/i.test(oc) ||
            /^(?:import|impor|unggah|upload)\s*(?:ekskul|ekstra)/i.test(txt)
          );
        }
        return false;
      };

      const allBtns = Array.from(document.querySelectorAll('a, button, input[type="button"]'));
      const rawExact = triggerOnclick
        ? allBtns.find((el) => (el.getAttribute("onclick") || "").trim() === triggerOnclick.trim())
        : null;
      const isTriggerSafeForSubject = (el) => {
        if (!el || !(normSubj || normCode || normDap)) return Boolean(el);
        const txt = (el.textContent || el.value || "").replace(/\s+/g, " ").trim();
        const oc = (el.getAttribute("onclick") || "").trim();
        const rowCtx = (el.closest("tr, .card, .box, li, .panel")?.textContent || txt).replace(/\s+/g, " ").trim();
        const hay = `${oc} ${txt} ${rowCtx}`;
        const candGrp = detectGroupKey(hay);
        if (targetGroup && candGrp && !isCompatGroup(targetGroup, candGrp)) return false;
        if (normDap && normDap.length >= 7) {
          const codes = norm(hay).match(/\b\d{7,10}\b/g) || [];
          if (codes.length > 0 && !codes.includes(normDap)) {
            const isCompatSbdCode =
              (targetGroup === "sbd" || (targetGroup || "").startsWith("sbd_")) &&
              normDap.startsWith("843020") &&
              codes.some((cd) => cd.startsWith("843020"));
            if (!isCompatSbdCode) return false;
          }
        }
        return true;
      };
      const exactTrig = isTriggerSafeForSubject(rawExact) ? rawExact : null;

      let trig = exactTrig;
      if (!trig) {
        const scoredTriggers = allBtns
          .filter(matchesImportTrigger)
          .map((el) => {
            const txt = (el.textContent || el.value || "").replace(/\s+/g, " ").trim();
            const oc = (el.getAttribute("onclick") || "").trim();
            const rowCtx = (el.closest("tr, .card, .box, li, .panel")?.textContent || txt)
              .replace(/\s+/g, " ")
              .trim()
              .slice(0, 300);
            let sc = scoreSubjectText(`${oc} ${txt} ${rowCtx}`);
            if (normDap && normDap.length >= 5 && oc.includes(normDap)) sc += 150;
            return { el, sc };
          })
          .sort((a, b) => b.sc - a.sc);

        if ((preferredKind === "tp" || preferredKind === "nilai") && (normSubj || normCode || normDap)) {
          if (scoredTriggers.length > 1) {
            trig = scoredTriggers[0].sc >= 45 ? scoredTriggers[0].el : null;
          } else if (scoredTriggers.length === 1) {
            trig = isTriggerSafeForSubject(scoredTriggers[0].el) ? scoredTriggers[0].el : null;
          }
          if (!trig) {
            return {
              ok: false,
              status: 404,
              error: `Tombol Import ${preferredKind.toUpperCase()} untuk mata pelajaran "${
                subjectName || subjectCode
              }" tidak ditemukan di halaman E-Raport Dapodik.`,
            };
          }
        } else {
          trig = scoredTriggers[0]?.el || null;
        }
      }

      if (trig) {
        trig.click();
        const waitStart = Date.now();
        while (Date.now() - waitStart < 4500) {
          if (pickVisibleFileInput()) break;
          await sleep(220);
        }
        await sleep(300);
        await waitForDomSettle(1500);
      }
    }

    const fileInp = pickVisibleFileInput();
    if (!fileInp) {
      return {
        ok: false,
        status: 404,
        error: "Input file pada modal Import tidak ditemukan.",
      };
    }

    const raw = atob(fileBase64);
    const arr = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) {
      arr[i] = raw.charCodeAt(i);
    }
    const fileObj = new File([arr], fileName, { type: mimeType });
    const dt = new DataTransfer();
    dt.items.add(fileObj);
    fileInp.files = dt.files;
    fileInp.dispatchEvent(new Event("input", { bubbles: true }));
    fileInp.dispatchEvent(new Event("change", { bubbles: true }));
    try {
      const jq = window.jQuery || window.$;
      if (typeof jq === "function") jq(fileInp).trigger("change");
    } catch {
      // Ignore jQuery trigger error
    }
    await sleep(300);

    const scope = fileInp.closest("form") || fileInp.closest(".modal") || document;
    const isVisibleSubmitEl = (el) => {
      const st = window.getComputedStyle(el);
      return st.display !== "none" && st.visibility !== "hidden" && !el.disabled;
    };
    const candidates = Array.from(scope.querySelectorAll('button, input[type="submit"], a.btn')).filter(
      isVisibleSubmitEl
    );
    let submitBtn = candidates.find(
      (b) =>
        (b.tagName === "BUTTON" && (b.getAttribute("type") || "").toLowerCase() === "submit") ||
        (b.tagName === "INPUT" && (b.getAttribute("type") || "").toLowerCase() === "submit")
    );
    if (!submitBtn) {
      submitBtn = candidates.find((b) => {
        const lbl = (b.textContent || b.value || "").replace(/\s+/g, " ").trim();
        return (
          /import|impor|upload|unggah|simpan|proses|kirim|ok/i.test(lbl) &&
          !/tutup|batal|close|download|unduh|format|template|hapus|delete/i.test(lbl)
        );
      });
    }

    const activeModal = fileInp.closest(".modal");
    if (submitBtn) {
      submitBtn.click();
    } else if (fileInp.closest("form")) {
      const form = fileInp.closest("form");
      if (typeof form.requestSubmit === "function") form.requestSubmit();
      else form.submit();
    } else {
      return {
        ok: false,
        status: 404,
        error: "Tombol Upload/Import pada modal Import tidak ditemukan.",
      };
    }

    await sleep(900);
    const pollStart = Date.now();
    while (Date.now() - pollStart < 5500) {
      const modalClosed =
        !activeModal ||
        !document.body.contains(activeModal) ||
        window.getComputedStyle(activeModal).display === "none";
      const hasPopup = Array.from(document.querySelectorAll(".swal2-popup, .sweet-alert, .swal-modal")).some(
        isVisibleEl
      );
      const hasAlert = Array.from(document.querySelectorAll(".alert-success, .alert-danger")).some(isVisibleEl);
      if (modalClosed || hasPopup || hasAlert) {
        await sleep(300);
        break;
      }
      await sleep(300);
    }

    if (checkSessionExpired()) {
      return {
        ok: false,
        status: 401,
        sessionExpired: true,
        error: "Sesi login guru di tab E-Raport Dapodik habis saat mengirim data.",
      };
    }

    const popupEl = Array.from(
      document.querySelectorAll(".swal2-popup, .sweet-alert, .swal-modal, .alert-danger, .alert-success")
    ).find(isVisibleEl);
    const snippet = (popupEl?.textContent || "").replace(/\s+/g, " ").trim().slice(0, 400);
    const isErrPopup =
      Array.from(document.querySelectorAll(".swal2-icon-error, .sweet-alert .sa-error, .alert-danger")).some(
        isVisibleEl
      ) || /gagal|error|salah|tidak valid|kosong|format tidak sesuai/i.test(snippet);
    if (isErrPopup && snippet) {
      return {
        ok: false,
        status: 422,
        finalUrl: window.location.href,
        bodySnippet: snippet,
        error: snippet,
      };
    }

    return {
      ok: true,
      status: 200,
      finalUrl: window.location.href,
      bodySnippet: snippet,
    };
  })();
}

// SELF-CONTAINED: Ekstrak seluruh siswa dan field kelengkapan modal edit_siswa() di /data_siswa_walas
function shadowExtractSiswaKelengkapanScript(params) {
  return (async () => {
    const { className = "" } = params || {};
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    const p = window.location.pathname.toLowerCase();
    const visiblePwd = Array.from(
      document.querySelectorAll('input[type="password"]:not([disabled])')
    ).find((el) => {
      const st = window.getComputedStyle(el);
      return st.display !== "none" && st.visibility !== "hidden" && el.offsetParent !== null;
    });
    const hasShell = Boolean(
      document.querySelector('a[href*="logout" i], a[href*="keluar" i], .main-sidebar, .sidebar-menu')
    );
    if (visiblePwd && (p.includes("login") || p.includes("auth") || !hasShell)) {
      return { ok: false, sessionExpired: true, error: "Sesi login guru di E-Raport Dapodik telah habis." };
    }

    const waitForDomSettle = async (maxWaitMs = 2400) => {
      const started = Date.now();
      let lastSig = "";
      let stableTicks = 0;
      while (Date.now() - started < maxWaitMs) {
        const processing = Array.from(
          document.querySelectorAll(".dataTables_processing, .loading, .spinner-border")
        ).some((el) => {
          const st = window.getComputedStyle(el);
          return st.display !== "none" && st.visibility !== "hidden" && el.offsetParent !== null;
        });
        const sig = `${document.querySelectorAll("table tbody tr").length}:${document.querySelectorAll('[onclick*="edit_siswa"]').length}:${processing ? 1 : 0}`;
        if (!processing && sig === lastSig && document.querySelectorAll("table tbody tr").length > 0) {
          stableTicks++;
          if (stableTicks >= 2) break;
        } else {
          stableTicks = 0;
          lastSig = sig;
        }
        await sleep(240);
      }
    };

    const triggerSelect = (sel, opt) => {
      if (!sel || !opt || sel.value === opt.value) return false;
      Array.from(sel.options).forEach((o) => (o.selected = o === opt));
      sel.value = opt.value;
      sel.dispatchEvent(new Event("input", { bubbles: true }));
      sel.dispatchEvent(new Event("change", { bubbles: true }));
      try {
        const jq = window.jQuery || window.$;
        if (typeof jq === "function") jq(sel).val(opt.value).trigger("change");
      } catch {
        // Ignore jQuery trigger error
      }
      return true;
    };

    await waitForDomSettle(2400);

    for (const sel of Array.from(document.querySelectorAll('select[name$="_length"], .dataTables_length select'))) {
      let pick = null;
      let maxNum = 0;
      for (const opt of Array.from(sel.options)) {
        const num = Number(opt.value);
        if (num === -1 || /semua|all/i.test(opt.textContent || "")) {
          pick = opt;
          break;
        }
        if (Number.isFinite(num) && num > maxNum) {
          maxNum = num;
          pick = opt;
        }
      }
      if (pick && triggerSelect(sel, pick)) {
        await sleep(350);
        await waitForDomSettle(2000);
      }
    }

    const tables = Array.from(document.querySelectorAll("table"));
    let targetTable =
      tables.find((t) => Boolean(t.querySelector('tbody [onclick*="edit_siswa"]'))) || null;
    if (!targetTable) {
      targetTable =
        tables.find((t) => {
          const hdr = (t.querySelector("thead")?.textContent || "").toLowerCase();
          return hdr.includes("nisn") && hdr.includes("nama");
        }) || null;
    }

    if (!targetTable) {
      return {
        ok: false,
        pageUrl: window.location.href,
        error: "Tabel Daftar Siswa (/data_siswa_walas) tidak ditemukan di halaman E-Raport Dapodik.",
      };
    }

    const hdrs = Array.from(targetTable.querySelectorAll("thead tr:last-child th, thead tr:last-child td")).map((el) =>
      (el.textContent || "").replace(/\s+/g, " ").trim().toLowerCase()
    );
    const noIdx = hdrs.findIndex((h) => h === "no" || h === "no.");
    const nameIdx = hdrs.findIndex(
      (h) => h.includes("nama") && !/(sekolah|guru|mapel|kelas|rombel)/.test(h)
    );
    const nisIdx = hdrs.findIndex((h) => (h === "nis" || /\bnis\b/.test(h)) && !h.includes("nisn"));
    const nisnIdx = hdrs.findIndex((h) => h.includes("nisn"));
    const kelasIdx = hdrs.findIndex((h) => h.includes("kelas") || h.includes("rombel"));

    const trList = Array.from(targetTable.querySelectorAll("tbody tr"));
    const rowTargets = [];
    for (let i = 0; i < trList.length; i++) {
      const tr = trList[i];
      const editEl = tr.querySelector('[onclick*="edit_siswa"]');
      if (!editEl) continue;
      const oc = editEl.getAttribute("onclick") || "";
      const m = oc.match(/edit_siswa\s*\(\s*['"]([^'"]+)['"]\s*\)/i);
      if (!m || !m[1]) continue;
      const cells = Array.from(tr.querySelectorAll("td, th")).map((c) =>
        (c.textContent || "").replace(/\s+/g, " ").trim()
      );
      const noNum = noIdx >= 0 ? Number(cells[noIdx]) : NaN;
      rowTargets.push({
        uuid: m[1].trim(),
        editEl,
        no: Number.isFinite(noNum) && noNum > 0 ? noNum : rowTargets.length + 1,
        name: (nameIdx >= 0 ? cells[nameIdx] : cells[1] || "").trim(),
        nis: (nisIdx >= 0 ? cells[nisIdx] : "").trim(),
        nisn: (nisnIdx >= 0 ? cells[nisnIdx] : "").replace(/[^0-9]/g, "").trim(),
        rombel: (kelasIdx >= 0 ? cells[kelasIdx] : className || "").trim(),
      });
    }

    if (rowTargets.length === 0) {
      return {
        ok: false,
        pageUrl: window.location.href,
        error: "Tidak ada baris siswa dengan tombol edit_siswa() di halaman /data_siswa_walas.",
      };
    }

    const readField = (formScope, name) => {
      const el =
        formScope.querySelector(`[name="${CSS.escape(name)}"]`) ||
        document.getElementById(name);
      if (!el) return "";
      if (el.tagName === "SELECT") {
        return (el.value || el.options[el.selectedIndex]?.text || "").trim();
      }
      return (el.value || "").trim();
    };

    const rows = [];
    for (const target of rowTargets) {
      const preInp = document.querySelector('input[name="peserta_didik_id"], #peserta_didik_id');
      if (preInp) preInp.value = "__WANDRONE_LOADING__";

      if (typeof window.edit_siswa === "function") {
        window.edit_siswa(target.uuid);
      } else {
        target.editEl.click();
      }

      const waitStart = Date.now();
      let matchedInp = null;
      while (Date.now() - waitStart < 3200) {
        const curInp = document.querySelector('input[name="peserta_didik_id"], #peserta_didik_id');
        if (curInp && curInp.value === target.uuid) {
          matchedInp = curInp;
          break;
        }
        await sleep(80);
      }
      await sleep(160);

      const formScope = matchedInp?.closest("form") || document;
      const nmSiswa = readField(formScope, "nm_siswa") || target.name;
      rows.push({
        pesertaDidikId: target.uuid,
        no: target.no,
        name: nmSiswa,
        nis: target.nis,
        nisn: target.nisn,
        rombel: target.rombel,
        current: {
          nm_siswa: nmSiswa,
          alamat_siswa: readField(formScope, "alamat_siswa"),
          status_dalam_kel: readField(formScope, "status_dalam_kel"),
          anak_ke: readField(formScope, "anak_ke"),
          sekolah_asal: readField(formScope, "sekolah_asal"),
          diterima_kelas: readField(formScope, "diterima_kelas"),
          alamat_ortu: readField(formScope, "alamat_ortu"),
          telepon_ortu: readField(formScope, "telepon_ortu"),
          alamat_wali: readField(formScope, "alamat_wali"),
          telepon_wali: readField(formScope, "telepon_wali"),
        },
      });
    }

    const closeBtn = document.querySelector(
      '.modal.show .close, .modal.in .close, .modal.show [data-dismiss="modal"], .modal.in [data-dismiss="modal"]'
    );
    if (closeBtn) closeBtn.click();

    return {
      ok: true,
      pageUrl: window.location.href,
      rows,
    };
  })();
}

// SELF-CONTAINED: Buka modal edit_siswa(), isi field kelengkapan, dan simpan untuk 1 siswa (world: MAIN)
function shadowSubmitSingleSiswaScript(item) {
  return (async () => {
    const { pesertaDidikId = "", nisn = "", name = "", fields = {} } = item || {};
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const norm = (s) =>
      String(s || "")
        .toLowerCase()
        .replace(/[.,'`’‘-]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    const normNisn = (s) => {
      const d = String(s || "").replace(/[^0-9]/g, "");
      if (!d || /^0+$/.test(d)) return "";
      return d.length <= 10 ? d.padStart(10, "0") : d;
    };

    const p = window.location.pathname.toLowerCase();
    const visiblePwd = Array.from(
      document.querySelectorAll('input[type="password"]:not([disabled])')
    ).find((el) => {
      const st = window.getComputedStyle(el);
      return st.display !== "none" && st.visibility !== "hidden" && el.offsetParent !== null;
    });
    const hasShell = Boolean(
      document.querySelector('a[href*="logout" i], a[href*="keluar" i], .main-sidebar, .sidebar-menu')
    );
    if (visiblePwd && (p.includes("login") || p.includes("auth") || !hasShell)) {
      return { ok: false, sessionExpired: true, error: "Sesi login guru di E-Raport Dapodik habis." };
    }

    const isVisibleEl = (el) => {
      if (!el) return false;
      const st = window.getComputedStyle(el);
      if (st.display === "none" || st.visibility === "hidden" || st.opacity === "0") return false;
      if (el.offsetParent !== null || st.position === "fixed") return true;
      const modal = el.closest(".modal.show, .modal.in");
      return Boolean(modal && window.getComputedStyle(modal).display !== "none");
    };

    const leftoverConfirm = Array.from(
      document.querySelectorAll(".swal2-confirm, .sweet-alert button.confirm, .swal-button--confirm")
    ).find(isVisibleEl);
    if (leftoverConfirm) {
      leftoverConfirm.click();
      await sleep(200);
    }

    const triggerSelect = (sel, opt) => {
      if (!sel || !opt || sel.value === opt.value) return false;
      Array.from(sel.options).forEach((o) => (o.selected = o === opt));
      sel.value = opt.value;
      sel.dispatchEvent(new Event("input", { bubbles: true }));
      sel.dispatchEvent(new Event("change", { bubbles: true }));
      try {
        const jq = window.jQuery || window.$;
        if (typeof jq === "function") jq(sel).val(opt.value).trigger("change");
      } catch {
        // Ignore jQuery trigger error
      }
      return true;
    };

    for (const sel of Array.from(document.querySelectorAll('select[name$="_length"], .dataTables_length select'))) {
      let pick = null;
      let maxNum = 0;
      for (const opt of Array.from(sel.options)) {
        const num = Number(opt.value);
        if (num === -1 || /semua|all/i.test(opt.textContent || "")) {
          pick = opt;
          break;
        }
        if (Number.isFinite(num) && num > maxNum) {
          maxNum = num;
          pick = opt;
        }
      }
      if (pick && triggerSelect(sel, pick)) {
        await sleep(350);
      }
    }

    let targetUuid = String(pesertaDidikId || "").trim();
    let triggerEl = targetUuid
      ? Array.from(document.querySelectorAll('[onclick*="edit_siswa"]')).find((el) => {
          const oc = el.getAttribute("onclick") || "";
          return oc.includes(targetUuid);
        }) || null
      : null;

    if (!triggerEl) {
      const targetNisn = normNisn(nisn);
      const targetName = norm(name);
      const table = Array.from(document.querySelectorAll("table")).find((t) =>
        Boolean(t.querySelector('tbody [onclick*="edit_siswa"]'))
      );
      if (table) {
        const trs = Array.from(table.querySelectorAll("tbody tr"));
        const matchByNisn = targetNisn
          ? trs.find((tr) => {
              const digits = (tr.textContent || "").match(/\d{8,12}/g) || [];
              return digits.some((d) => normNisn(d) === targetNisn);
            })
          : null;
        const nameCandidates =
          !matchByNisn && targetName
            ? trs.filter((tr) => norm(tr.textContent || "").includes(targetName))
            : [];
        const matchedTr = matchByNisn || (nameCandidates.length === 1 ? nameCandidates[0] : null);
        if (matchedTr) {
          triggerEl = matchedTr.querySelector('[onclick*="edit_siswa"]');
          const oc = triggerEl?.getAttribute("onclick") || "";
          const m = oc.match(/edit_siswa\s*\(\s*['"]([^'"]+)['"]\s*\)/i);
          if (m && m[1]) targetUuid = m[1].trim();
        }
      }
    }

    if (!targetUuid) {
      return {
        ok: false,
        error: `Siswa "${name || "-"}" tidak ditemukan pada tabel /data_siswa_walas.`,
      };
    }

    const preInp = document.querySelector('input[name="peserta_didik_id"], #peserta_didik_id');
    if (preInp) preInp.value = "__WANDRONE_LOADING__";

    if (typeof window.edit_siswa === "function") {
      window.edit_siswa(targetUuid);
    } else if (triggerEl) {
      triggerEl.click();
    } else {
      return {
        ok: false,
        error: `Fungsi edit_siswa('${targetUuid}') tidak tersedia pada halaman.`,
      };
    }

    const waitStart = Date.now();
    let matchedInp = null;
    while (Date.now() - waitStart < 3500) {
      const curInp = document.querySelector('input[name="peserta_didik_id"], #peserta_didik_id');
      if (curInp && curInp.value === targetUuid) {
        matchedInp = curInp;
        break;
      }
      await sleep(80);
    }
    await sleep(180);

    if (!matchedInp || matchedInp.value !== targetUuid) {
      return {
        ok: false,
        error: "Modal siswa tidak cocok dengan peserta_didik_id target.",
      };
    }

    const formScope = matchedInp.closest("form") || document;
    const romanByNum = { "1": "I", "2": "II", "3": "III", "4": "IV", "5": "V", "6": "VI" };

    for (const [fieldName, rawVal] of Object.entries(fields || {})) {
      if (rawVal === undefined) continue;
      const el =
        formScope.querySelector(`[name="${CSS.escape(fieldName)}"]`) ||
        document.getElementById(fieldName);
      if (!el) continue;
      const valStr = String(rawVal ?? "").trim();

      if (el.tagName === "SELECT") {
        let targetNorm = valStr.toLowerCase();
        if (fieldName === "diterima_kelas") {
          const cleaned = targetNorm.replace(/\b(kelas|kls)\b/g, "").trim();
          if (romanByNum[cleaned]) targetNorm = romanByNum[cleaned].toLowerCase();
          else targetNorm = cleaned;
        }
        const hitOpt = Array.from(el.options).find((o) => {
          const ov = (o.value || "").trim().toLowerCase();
          const ot = (o.textContent || "").trim().toLowerCase();
          return ov === targetNorm || ot === targetNorm;
        });
        if (hitOpt) {
          Array.from(el.options).forEach((o) => (o.selected = o === hitOpt));
          el.value = hitOpt.value;
        }
      } else {
        el.value = valStr;
      }

      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      try {
        const jq = window.jQuery || window.$;
        if (typeof jq === "function") jq(el).val(el.value).trigger("change");
      } catch {
        // Ignore jQuery trigger error
      }
    }

    const saveBtn = Array.from(
      document.querySelectorAll('button[onclick*="simpan" i], a[onclick*="simpan" i], input[onclick*="simpan" i]')
    ).find(isVisibleEl);
    if (saveBtn) {
      saveBtn.click();
    } else if (typeof window.simpan === "function") {
      window.simpan();
    } else if (formScope && formScope.tagName === "FORM") {
      if (typeof formScope.requestSubmit === "function") formScope.requestSubmit();
      else formScope.submit();
    } else {
      return {
        ok: false,
        error: "Tombol Simpan pada modal Update Data Siswa tidak ditemukan.",
      };
    }

    await sleep(350);
    const saveStart = Date.now();
    while (Date.now() - saveStart < 4500) {
      const hasPopup = Array.from(
        document.querySelectorAll(".swal2-popup, .sweet-alert, .swal-modal, .alert-success, .alert-danger")
      ).some(isVisibleEl);
      if (hasPopup) {
        await sleep(200);
        break;
      }
      const modalStillOpen = Array.from(document.querySelectorAll(".modal.show, .modal.in")).some(isVisibleEl);
      const jqActive =
        typeof window.jQuery === "function" && typeof window.jQuery.active === "number"
          ? window.jQuery.active
          : 0;
      if (!modalStillOpen && jqActive === 0 && Date.now() - saveStart >= 600) {
        break;
      }
      await sleep(180);
    }

    const popupEl = Array.from(
      document.querySelectorAll(".swal2-popup, .sweet-alert, .swal-modal, .alert-danger, .alert-success")
    ).find(isVisibleEl);
    const snippet = (popupEl?.textContent || "").replace(/\s+/g, " ").trim().slice(0, 300);
    const isErrPopup =
      Array.from(document.querySelectorAll(".swal2-icon-error, .sweet-alert .sa-error, .alert-danger")).some(
        isVisibleEl
      ) || /gagal|error|salah|tidak valid/i.test(snippet);

    const confirmBtn = Array.from(
      document.querySelectorAll(".swal2-confirm, .sweet-alert button.confirm, .swal-button--confirm")
    ).find(isVisibleEl);
    if (confirmBtn) {
      confirmBtn.click();
      await sleep(150);
    }

    if (isErrPopup && snippet) {
      return {
        ok: false,
        pesertaDidikId: targetUuid,
        error: snippet,
      };
    }

    return {
      ok: true,
      pesertaDidikId: targetUuid,
      snippet,
    };
  })();
}

function waitForTabLoad(tabId, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      chrome.tabs.onUpdated.removeListener(onUpdated);
      chrome.tabs.onRemoved.removeListener(onRemoved);
      clearTimeout(timer);
    };
    const finish = (fn, arg) => {
      if (settled) return;
      settled = true;
      cleanup();
      fn(arg);
    };
    const onUpdated = (updatedTabId, changeInfo) => {
      if (updatedTabId === tabId && changeInfo.status === "complete") {
        finish(resolve, true);
      }
    };
    const onRemoved = (removedTabId) => {
      if (removedTabId === tabId) {
        finish(reject, new Error("Tab bayangan ditutup sebelum selesai dimuat."));
      }
    };
    const timer = setTimeout(() => {
      finish(resolve, false);
    }, timeoutMs);

    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.tabs.onRemoved.addListener(onRemoved);

    chrome.tabs
      .get(tabId)
      .then((t) => {
        if (t?.status === "complete" && t?.url && t.url !== "about:blank") {
          finish(resolve, true);
        }
      })
      .catch(() => {
        finish(reject, new Error("Tab bayangan tidak dapat diakses."));
      });
  });
}

function navigateTabAndWait(tabId, url, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let sawLoading = false;
    const cleanup = () => {
      chrome.tabs.onUpdated.removeListener(onUpdated);
      chrome.tabs.onRemoved.removeListener(onRemoved);
      clearTimeout(timer);
    };
    const finish = (fn, arg) => {
      if (settled) return;
      settled = true;
      cleanup();
      fn(arg);
    };
    const onUpdated = (updatedTabId, changeInfo) => {
      if (updatedTabId !== tabId) return;
      if (changeInfo.status === "loading") {
        sawLoading = true;
      } else if (changeInfo.status === "complete" && sawLoading) {
        finish(resolve, true);
      }
    };
    const onRemoved = (removedTabId) => {
      if (removedTabId === tabId) {
        finish(reject, new Error("Tab bayangan ditutup sebelum selesai dimuat."));
      }
    };
    const timer = setTimeout(() => {
      finish(resolve, false);
    }, timeoutMs);

    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.tabs.onRemoved.addListener(onRemoved);

    chrome.tabs.update(tabId, { url }).catch((err) => {
      finish(reject, err instanceof Error ? err : new Error(String(err)));
    });
  });
}

async function executeScriptInTab(tabId, func, args = []) {
  try {
    const res = await chrome.scripting.executeScript({
      target: { tabId },
      world: "MAIN",
      func,
      args,
    });
    return res[0]?.result;
  } catch {
    const res = await chrome.scripting.executeScript({
      target: { tabId },
      func,
      args,
    });
    return res[0]?.result;
  }
}

async function runInShadowTab(sourceTabId, targetUrl, runnerFunc, runnerArgs = [], options = {}) {
  const sourceTab = await assertValidTargetTab(sourceTabId, targetUrl);
  const useActiveTab = Boolean(options.useActiveTab);

  if (useActiveTab) {
    if (targetUrl && sourceTab.url !== targetUrl) {
      await chrome.tabs.update(sourceTabId, { url: targetUrl });
      await waitForTabLoad(sourceTabId, 15000);
    }
    return executeScriptInTab(sourceTabId, runnerFunc, runnerArgs);
  }

  const tempTab = await chrome.tabs.create({
    url: targetUrl || sourceTab.url,
    active: false,
    windowId: sourceTab.windowId,
    index: typeof sourceTab.index === "number" ? sourceTab.index + 1 : undefined,
  });

  if (!tempTab?.id) {
    throw new Error("Gagal membuka Tab Bayangan latar belakang.");
  }

  try {
    await waitForTabLoad(tempTab.id, 15000);
    return await executeScriptInTab(tempTab.id, runnerFunc, runnerArgs);
  } finally {
    await chrome.tabs.remove(tempTab.id).catch(() => {});
  }
}

async function assertValidTargetTab(tabId, optionalUrlToCheck) {
  const tab = await chrome.tabs.get(tabId);
  if (!tab?.id || !isInspectableHttpUrl(tab.url)) {
    throw new Error("Tab E-Raport Dapodik target tidak valid atau sudah ditutup.");
  }
  try {
    const h = new URL(tab.url).hostname.toLowerCase();
    if (h === "eraport.wandrone.web.id" || h === "rwandaz.github.io") {
      throw new Error("Diblokir demi keamanan: Tab target tidak boleh berupa tab E-Raport WanDrone sendiri.");
    }
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("Diblokir")) throw e;
    throw new Error("URL Tab target tidak valid.");
  }
  if (optionalUrlToCheck && !isSameOriginUrl(tab.url, optionalUrlToCheck)) {
    throw new Error("Diblokir demi keamanan: URL tujuan berbeda origin dengan Tab E-Raport Dapodik aktif.");
  }
  return tab;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!isAuthorizedSender(sender)) {
    sendResponse({
      ok: false,
      error: "Origin pengirim tidak diizinkan mengakses WanDrone Bridge (E-Raport ↔ E-Raport Dapodik).",
    });
    return false;
  }

  const { action, payload } = message || {};

  (async () => {
    if (action === "SCAN_ERAPOR_TABS") {
      const tabs = await scanEraporTabs();
      return { ok: true, data: tabs };
    }

    if (action === "INSPECT_TAB") {
      const tab = await assertValidTargetTab(payload.tabId);
      const data = await inspectTab(tab);
      return { ok: Boolean(data), data, error: data ? undefined : "Tab tidak dapat diinspeksi." };
    }

    if (action === "FOCUS_TAB") {
      const tab = await chrome.tabs.get(payload.tabId);
      await chrome.tabs.update(payload.tabId, { active: true });
      if (tab?.windowId !== undefined) {
        await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
      }
      return { ok: true, data: { focused: true } };
    }

    if (action === "READ_ACTIVE_TABLE") {
      await assertValidTargetTab(payload.tabId);
      const res = await chrome.scripting.executeScript({
        target: { tabId: payload.tabId },
        func: readActiveTableScript,
        args: [payload.preferredKind || null],
      });
      return { ok: true, data: res[0]?.result };
    }

    // Untuk aksi yang mengembalikan objek hasil terstruktur ({ ok, sessionExpired, needsActiveTabFill, error, ... }),
    // selubung transport mengembalikan ok: true agar eraporExtensionBridge.ts tetap meneruskan seluruh metadata terstruktur!
    if (action === "FETCH_TAB_RESOURCE") {
      await assertValidTargetTab(payload.tabId, payload.url);
      const res = await chrome.scripting.executeScript({
        target: { tabId: payload.tabId },
        func: fetchResourceInTabScript,
        args: [payload.url, payload.responseType || "text"],
      });
      const out = res[0]?.result;
      if (!out) return { ok: false, error: "Gagal mengambil sumber daya dari Tab E-Raport Dapodik." };
      return { ok: true, data: out };
    }

    if (action === "SUBMIT_FORM_UPLOAD") {
      await assertValidTargetTab(payload.tabId, payload.formAction);
      const res = await chrome.scripting.executeScript({
        target: { tabId: payload.tabId },
        func: submitFormUploadInTabScript,
        args: [payload],
      });
      const out = res[0]?.result;
      if (!out) return { ok: false, error: "Gagal mengirim form unggahan ke Tab E-Raport Dapodik." };
      return { ok: true, data: out };
    }

    if (action === "FILL_ACTIVE_PAGE_INPUTS") {
      await assertValidTargetTab(payload.tabId);
      const res = await chrome.scripting.executeScript({
        target: { tabId: payload.tabId },
        func: fillActivePageInputsScript,
        args: [payload.rows || []],
      });
      const out = res[0]?.result;
      if (!out) return { ok: false, error: "Gagal mengisi input pada halaman aktif Tab E-Raport Dapodik." };
      return { ok: true, data: out };
    }

    if (action === "DISCOVER_ERAPOR_MAP") {
      const tab = await assertValidTargetTab(payload.tabId);
      const res = await chrome.scripting.executeScript({
        target: { tabId: payload.tabId },
        func: discoverEraporSiteMapScript,
      });
      const out = res[0]?.result;
      if (!out) return { ok: false, error: "Gagal memindai peta menu Tab E-Raport Dapodik." };
      if (out.ok && !out.sessionExpired) {
        const origin = out.origin || (tab?.url ? new URL(tab.url).origin : "");
        if (out.detectedNpsn || out.detectedSchoolName) {
          setCachedSchoolIdentity(payload.tabId, origin, {
            npsn: out.detectedNpsn || "",
            schoolName: out.detectedSchoolName || "",
          });
        } else {
          const cached = getCachedSchoolIdentity(payload.tabId, origin, "");
          if (cached) {
            if (!out.detectedNpsn && cached.npsn) out.detectedNpsn = cached.npsn;
            if (!out.detectedSchoolName && cached.schoolName) out.detectedSchoolName = cached.schoolName;
          }
        }
      }
      return { ok: true, data: out };
    }

    if (action === "FETCH_TP_FOR_SUBJECT") {
      await assertValidTargetTab(payload.tabId, payload.tpUrl || undefined);
      const res = await chrome.scripting.executeScript({
        target: { tabId: payload.tabId },
        func: fetchTpForSubjectScript,
        args: [payload],
      });
      const out = res[0]?.result;
      if (!out) return { ok: false, error: "Gagal membaca halaman TP pada Tab E-Raport Dapodik." };
      return { ok: true, data: out };
    }

    if (action === "FILL_ATTENDANCE_PAGE") {
      await assertValidTargetTab(payload.tabId);
      const res = await chrome.scripting.executeScript({
        target: { tabId: payload.tabId },
        func: fillAttendancePageScript,
        args: [payload.rows || []],
      });
      const out = res[0]?.result;
      if (!out) return { ok: false, error: "Gagal mengisi tabel absensi pada Tab E-Raport Dapodik." };
      return { ok: true, data: out };
    }

    if (action === "SUBMIT_ATTENDANCE_FORM") {
      await assertValidTargetTab(payload.tabId, payload.pageUrl);
      const res = await chrome.scripting.executeScript({
        target: { tabId: payload.tabId },
        func: submitAttendanceFormScript,
        args: [payload],
      });
      const out = res[0]?.result;
      if (!out) return { ok: false, error: "Gagal mengirim form absensi ke Tab E-Raport Dapodik." };
      return { ok: true, data: out };
    }

    if (action === "SHADOW_PULL_KOKURIKULER") {
      const sourceTab = await assertValidTargetTab(payload.tabId, payload.targetUrl);
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: sourceTab.id },
        args: [payload.className || ""],
        func: async (targetClassName) => {
          try {
            const origin = window.location.origin;
            const pageRes = await fetch(`${origin}/input_nilkokurikuler`, { credentials: "include" });
            if (!pageRes.ok) return { ok: false, activities: [], error: `HTTP ${pageRes.status} saat membuka /input_nilkokurikuler` };
            const pageHtml = await pageRes.text();
            const doc = new DOMParser().parseFromString(pageHtml, "text/html");
            const kelasSel = doc.querySelector("select#kelas, select[name='kelas']");
            if (!kelasSel) return { ok: false, activities: [], error: "Dropdown kelas kokurikuler tidak ditemukan." };

            const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
            const targetNorm = norm(targetClassName);
            const kelasOpts = Array.from(kelasSel.options).filter((o) => o.value && o.value.trim() !== "");
            let chosenKelas = kelasOpts.find((o) => targetNorm && (norm(o.textContent).includes(targetNorm) || targetNorm.includes(norm(o.textContent))));
            if (!chosenKelas) chosenKelas = kelasOpts[0];
            if (!chosenKelas) return { ok: false, activities: [], error: "Tidak ada kelas/kelompok tersedia di e-Rapor." };

            const idrombel = chosenKelas.value;
            const className = (chosenKelas.textContent || "").trim();

            const kokRes = await fetch(`${origin}/get_kokurikulernya`, {
              method: "POST",
              credentials: "include",
              headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8" },
              body: new URLSearchParams({ kelas: idrombel }).toString(),
            });
            const kokJson = await kokRes.json().catch(() => []);
            const kokList = Array.isArray(kokJson) ? kokJson : (kokJson?.data || []);

            const levelMap = { "1": "Berkembang", "2": "Cakap", "3": "Mahir" };
            const activities = [];

            for (const act of kokList) {
              const actId = String(act.idklp_kokurikuler || act.id || "");
              const actName = String(act.nama_kokurikuler || act.judul || act.nama || actId).trim();
              if (!actId) continue;

              const dimRes = await fetch(`${origin}/get_dimensi_dpl`, {
                method: "POST",
                credentials: "include",
                headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8" },
                body: new URLSearchParams({ idkokurikuler: actId, kelas: idrombel }).toString(),
              });
              const dimJson = await dimRes.json().catch(() => []);
              const dimList = Array.isArray(dimJson) ? dimJson : (dimJson?.data || []);
              const dimensions = [];

              for (const dim of dimList) {
                const dimId = String(dim.id_dimensi || dim.id || "");
                const dimName = String(dim.dimensi || dim.nama_dimensi || dim.nama || dimId).trim();
                if (!dimId) continue;

                const tblRes = await fetch(`${origin}/guru_inputnilkokurikuler`, {
                  method: "POST",
                  credentials: "include",
                  headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8" },
                  body: new URLSearchParams({ idrombel, idkokurikuler: actId, iddimensi: dimId }).toString(),
                });
                const tblHtml = await tblRes.text();
                const tblDoc = new DOMParser().parseFromString(tblHtml, "text/html");
                const headerRows = tblDoc.querySelectorAll("#tbl_data thead tr");
                let subdimension = "";
                if (headerRows.length >= 2) {
                  const ths = headerRows[1].querySelectorAll("th");
                  if (ths.length > 0) subdimension = (ths[0].textContent || "").trim();
                }

                const rows = [];
                const trs = tblDoc.querySelectorAll("#tbl_data tbody tr");
                for (const tr of trs) {
                  if (tr.id === "terapkanid") continue;
                  const tds = tr.querySelectorAll("td");
                  if (tds.length < 3) continue;
                  const nameCell = (tds[1].innerText || tds[1].textContent || "").trim();
                  const lines = nameCell.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
                  const studentName = lines[0] || "";
                  let nisn = "";
                  let nis = "";
                  for (const ln of lines.slice(1)) {
                    const mNisn = ln.match(/NISN\s*[:\-]?\s*(\d+)/i);
                    if (mNisn) nisn = mNisn[1];
                    const mNis = ln.match(/\bNIS\s*[:\-]?\s*(\d+)/i);
                    if (mNis) nis = mNis[1];
                  }
                  const sel = tr.querySelector("select[name^='nilai']");
                  const rawVal = sel ? String(sel.value || "").trim() : "";
                  const level = levelMap[rawVal] || "";
                  if (studentName) {
                    rows.push({ studentName, nisn, nis, level });
                  }
                }
                dimensions.push({ id: dimId, name: dimName, subdimension, rows });
              }
              activities.push({ id: actId, name: actName, dimensions });
            }

            return { ok: true, className, activities };
          } catch (err) {
            return { ok: false, activities: [], error: String(err?.message || err) };
          }
        },
      });
      return result || { ok: false, activities: [], error: "Gagal mengekstrak data kokurikuler." };
    }

    if (action === "SHADOW_SYNC_EXTRACT") {
      const targetUrl = payload.targetUrl || undefined;
      const sourceTab = await assertValidTargetTab(payload.tabId, targetUrl);
      const urlsToTry = [];
      const pushCandidate = (u) => {
        if (!u || typeof u !== "string") return;
        if (!isInspectableHttpUrl(u) || !isSameOriginUrl(sourceTab.url, u)) return;
        if (!urlsToTry.includes(u)) urlsToTry.push(u);
      };
      if (targetUrl) pushCandidate(targetUrl);
      if (Array.isArray(payload.candidateUrls)) {
        for (const cu of payload.candidateUrls) {
          pushCandidate(cu);
          if (urlsToTry.length >= 6) break;
        }
      }
      if (urlsToTry.length === 0) pushCandidate(sourceTab.url);

      const finalTargetUrl = urlsToTry[0];
      const useActiveTab = Boolean(payload.useActiveTab);
      const stopCriteria = payload.stopCriteria || "any";

      const meetsStopCriteria = (out) => {
        if (!out?.ok) return false;
        const rowCnt = out.rows?.length || 0;
        const webNilaiCnt = out.nilaiWebRows?.length || 0;
        const linkCnt = out.excelLinks?.length || 0;
        const formCnt = out.forms?.length || 0;
        if (stopCriteria === "form") return formCnt > 0;
        if (stopCriteria === "excel") return linkCnt > 0;
        if (stopCriteria === "excel_or_form") return linkCnt > 0 || formCnt > 0;
        if (stopCriteria === "web_or_excel") return webNilaiCnt > 0 || linkCnt > 0 || rowCnt > 0;
        if (stopCriteria === "nilai_web") return webNilaiCnt > 0;
        if (stopCriteria === "rows") return rowCnt > 0;
        return webNilaiCnt > 0 || rowCnt > 0 || linkCnt > 0 || formCnt > 0;
      };

      const scoreExtract = (out) => {
        if (!out?.ok) return -1;
        return (
          (out.nilaiWebRows?.length || 0) * 120 +
          (out.tpWebRows?.length || 0) * 80 +
          (out.excelLinks?.length || 0) * 100 +
          (out.forms?.length || 0) * 40 +
          (out.rows?.length || 0) * 5
        );
      };

      const runExtractSafe = async (tabId, basePayload) => {
        let out = null;
        try {
          out = await executeScriptInTab(tabId, shadowExtractPageScript, [basePayload]);
        } catch {
          // Kemungkinan onchange <select> memicu full-page reload
          await waitForTabLoad(tabId, 12000).catch(() => {});
          out = await executeScriptInTab(tabId, shadowExtractPageScript, [basePayload]).catch(() => null);
        }
        if (
          out?.ok &&
          out.nextSubPageUrl &&
          isSameOriginUrl(sourceTab.url, out.nextSubPageUrl) &&
          (out.rows?.length || 0) === 0 &&
          (out.excelLinks?.length || 0) === 0 &&
          (out.forms?.length || 0) === 0
        ) {
          await navigateTabAndWait(tabId, out.nextSubPageUrl, 15000);
          out = await executeScriptInTab(tabId, shadowExtractPageScript, [
            { ...basePayload, allowSubPageRedirect: false },
          ]).catch(() => out);
        }
        return out;
      };

      if (useActiveTab) {
        const visitedActive = [];
        let bestActiveOut = null;
        let bestActiveScore = -1;
        const activeForms = [];
        const activeFormKeys = new Set();
        const maxTry = stopCriteria === "form" ? Math.min(urlsToTry.length, 4) : 1;

        for (let i = 0; i < maxTry; i++) {
          const tryUrl = urlsToTry[i];
          visitedActive.push(tryUrl);
          let out = await runInShadowTab(
            payload.tabId,
            tryUrl,
            shadowExtractPageScript,
            [payload],
            { useActiveTab: true }
          );
          if (
            out?.ok &&
            out.nextSubPageUrl &&
            isSameOriginUrl(sourceTab.url, out.nextSubPageUrl) &&
            (out.rows?.length || 0) === 0 &&
            (out.excelLinks?.length || 0) === 0 &&
            (out.forms?.length || 0) === 0
          ) {
            out = await runInShadowTab(
              payload.tabId,
              out.nextSubPageUrl,
              shadowExtractPageScript,
              [{ ...payload, allowSubPageRedirect: false }],
              { useActiveTab: true }
            );
          }
          if (out?.sessionExpired) {
            return { ok: true, data: { ...out, visitedUrls: visitedActive } };
          }
          if (out?.ok) {
            for (const f of out.forms || []) {
              const key = `${f.action}|${f.fileFieldName}`;
              if (!activeFormKeys.has(key)) {
                activeFormKeys.add(key);
                activeForms.push(f);
              }
            }
            const sc = scoreExtract(out);
            if (sc > bestActiveScore) {
              bestActiveScore = sc;
              bestActiveOut = out;
            }
            if (meetsStopCriteria(out)) {
              return { ok: true, data: { ...out, forms: activeForms, visitedUrls: visitedActive } };
            }
          }
        }
        if (!bestActiveOut) return { ok: false, error: "Gagal membaca halaman target di Tab E-Raport Dapodik." };
        return { ok: true, data: { ...bestActiveOut, forms: activeForms, visitedUrls: visitedActive } };
      }

      const tempTab = await chrome.tabs.create({
        url: urlsToTry[0],
        active: false,
        windowId: sourceTab.windowId,
        index: typeof sourceTab.index === "number" ? sourceTab.index + 1 : undefined,
      });
      if (!tempTab?.id) {
        return { ok: false, error: "Gagal membuka Tab Bayangan latar belakang." };
      }
      try {
        const visitedUrls = [];
        let bestOut = null;
        let bestScore = -1;
        const accumulatedForms = [];
        const accumulatedFormKeys = new Set();

        for (let i = 0; i < urlsToTry.length; i++) {
          const url = urlsToTry[i];
          visitedUrls.push(url);
          if (i === 0) {
            await waitForTabLoad(tempTab.id, 15000);
          } else {
            await navigateTabAndWait(tempTab.id, url, 15000);
          }
          const out = await runExtractSafe(tempTab.id, payload);
          if (out?.sessionExpired) {
            return { ok: true, data: { ...out, visitedUrls } };
          }
          if (out?.ok) {
            for (const f of out.forms || []) {
              const key = `${f.action}|${f.fileFieldName}`;
              if (!accumulatedFormKeys.has(key)) {
                accumulatedFormKeys.add(key);
                accumulatedForms.push(f);
              }
            }
          }
          const sc = scoreExtract(out);
          if (sc > bestScore) {
            bestScore = sc;
            bestOut = out;
          }
          if (meetsStopCriteria(out)) {
            return {
              ok: true,
              data: {
                ...out,
                forms: accumulatedForms.length > 0 ? accumulatedForms : out.forms || [],
                visitedUrls,
              },
            };
          }
        }
        if (!bestOut) return { ok: false, error: "Gagal mengekstrak data melalui Tab Bayangan." };
        return {
          ok: true,
          data: {
            ...bestOut,
            forms: accumulatedForms.length > 0 ? accumulatedForms : bestOut.forms || [],
            visitedUrls,
          },
        };
      } finally {
        await chrome.tabs.remove(tempTab.id).catch(() => {});
      }
    }

    if (action === "SHADOW_SUBMIT_ATTENDANCE") {
      await assertValidTargetTab(payload.tabId, payload.pageUrl);
      const out = await runInShadowTab(
        payload.tabId,
        payload.pageUrl,
        shadowSubmitAttendanceScript,
        [{ rows: payload.rows || [], className: payload.className || "" }],
        { useActiveTab: Boolean(payload.useActiveTab) }
      );
      if (!out) return { ok: false, error: "Gagal menyimpan absensi melalui Tab Bayangan." };
      return { ok: true, data: out };
    }

    if (action === "SHADOW_SUBMIT_NILAI_WEB") {
      const targetUrl = payload.pageUrl || undefined;
      const sourceTab = await assertValidTargetTab(payload.tabId, targetUrl);
      const useActiveTab = Boolean(payload.useActiveTab);
      const includeDescription = payload.includeDescription !== false;
      const deskripsiCandidateUrls = Array.isArray(payload.deskripsiCandidateUrls)
        ? payload.deskripsiCandidateUrls.filter(
            (u) => typeof u === "string" && isInspectableHttpUrl(u) && isSameOriginUrl(sourceTab.url, u)
          )
        : [];

      const submitNilaiWebScript = (args) => {
        return (async () => {
          const {
            rows = [],
            className = "",
            subjectName = "",
            subjectCode = "",
            dapodikCode = "",
            includeDescription: incDesc = true,
          } = args || {};
          const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
          const norm = (s) =>
            String(s || "")
              .toLowerCase()
              .replace(/[.,'`’‘-]+/g, "")
              .replace(/[^a-z0-9\s]/g, " ")
              .replace(/\s+/g, " ")
              .trim();
          const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          const normNisn = (s) => {
            const d = String(s || "").replace(/[^0-9]/g, "");
            if (!d || /^0+$/.test(d)) return "";
            return d.length <= 10 ? d.padStart(10, "0") : d;
          };

          const p = window.location.pathname.toLowerCase();
          const visiblePwd = Array.from(
            document.querySelectorAll('input[type="password"]:not([disabled])')
          ).find((el) => {
            const st = window.getComputedStyle(el);
            return st.display !== "none" && st.visibility !== "hidden" && el.offsetParent !== null;
          });
          const hasShell = Boolean(
            document.querySelector('a[href*="logout" i], a[href*="keluar" i], .main-sidebar, .sidebar-menu')
          );
          if (visiblePwd && (p.includes("login") || p.includes("auth") || !hasShell)) {
            return { ok: false, sessionExpired: true, error: "Sesi login guru di E-Raport Dapodik habis." };
          }

          const forceTriggerSelect = (sel, opt) => {
            if (!sel || !opt) return;
            Array.from(sel.options).forEach((o) => {
              o.selected = o === opt;
            });
            sel.value = opt.value;
            sel.dispatchEvent(new Event("input", { bubbles: true }));
            sel.dispatchEvent(new Event("change", { bubbles: true }));
            try {
              const jq = window.jQuery || window.$;
              if (typeof jq === "function") {
                jq(sel).val(opt.value).trigger("change");
                jq(sel).trigger("select2:select");
              }
            } catch {
              // ignore
            }
          };

          const fillTextControl = (el, val) => {
            if (!el || typeof val !== "string") return false;
            el.value = val;
            if (el.tagName === "TEXTAREA") el.textContent = val;
            el.dispatchEvent(new Event("input", { bubbles: true }));
            el.dispatchEvent(new Event("change", { bubbles: true }));
            try {
              const jq = window.jQuery || window.$;
              if (typeof jq === "function") jq(el).val(val).trigger("change");
            } catch {
              // ignore
            }
            return true;
          };

          // 1. Pilih Kelas & paksa trigger AJAX
          if (className) {
            const stripCls = (s) =>
              norm(s)
                .replace(/\b(kelas|kls|rombel|rombongan|belajar|tingkat)\b/g, " ")
                .replace(/\s+/g, " ")
                .trim();
            const baseCls = stripCls(className) || norm(className);
            let classSelectFound = false;
            let classSelected = false;
            for (const sel of Array.from(document.querySelectorAll("select:not([disabled])"))) {
              const hint = `${sel.name || ""} ${sel.id || ""} ${
                sel.closest("div, td, .form-group")?.textContent || ""
              }`.toLowerCase();
              if (!/kelas|rombel|rombongan/.test(hint)) continue;
              classSelectFound = true;
              const opt = Array.from(sel.options).find((o) => {
                if (!o.value) return false;
                const ob = stripCls(o.textContent || "");
                return (
                  ob === baseCls ||
                  (baseCls.length === 1 && new RegExp(`(^|\\s)${escapeRe(baseCls)}([a-z]|\\s|$)`).test(ob))
                );
              });
              if (opt) {
                forceTriggerSelect(sel, opt);
                classSelected = true;
                await sleep(900);
                break;
              }
            }
            if (classSelectFound && !classSelected) {
              return {
                ok: false,
                filledCount: 0,
                error: `Diblokir demi keamanan: Kelas "${className}" tidak ditemukan pada dropdown halaman Input Nilai E-Raport Dapodik.`,
              };
            }
          }

          // 2. Pilih Mapel & paksa trigger AJAX
          if (subjectName || subjectCode || dapodikCode) {
            const SUBJECT_GROUPS = [
              ["pak", /\bkristen\b|\bprotestan\b|\bpak\b|\b100021070\b/],
              ["pakat", /\bkatolik\b|\bpakat\b|\b100031070\b/],
              ["pah", /\bhindu\b|\bpah\b|\b100041070\b/],
              ["pab", /\bbuddha?\b|\bpab\b|\b100051070\b/],
              ["pakh", /\bkh?onghucu\b|\bpakh\b|\b100061070\b/],
              ["pai", /agama\s+islam|\bislam\b|\bpai\b|\bpabp\b|\bpendidikan\s+agama\b|\b100011070\b/],
              ["ppkn", /\bpancasila\b|\bppkn\b|\bpkn\b|\bkewarganegaraan\b|\b200010000\b/],
              ["bind", /\bbahasa\s+indonesia\b|\bb\s*indo(?:nesia)?\b|\bbind\b|\b300110000\b/],
              ["bing", /\bbahasa\s+inggris\b|\bb\s*ing(?:gris)?\b|\bbing\b|\b300210000\b/],
              ["mtk", /\bmatematika\b|\bmtk\b|\b401000000\b/],
              ["ipas", /\bipas\b|alam\s+dan\s+sosial|\b401900000\b/],
              ["pjok", /\bpjok\b|\bpenjas\w*\b|jasmani|olahraga|\b500010000\b/],
              ["sbd_musik", /\bseni\s+musik\b|\bsbd[\s_]*musik\b|\b843020200\b/],
              ["sbd_rupa", /\bseni\s+rupa\b|\bsbd[\s_]*rupa\b|\b843020100\b/],
              ["sbd_tari", /\bseni\s+tari\b|\bsbd[\s_]*tari\b|\b843020300\b/],
              ["sbd_teater", /\bseni\s+teater\b|\bsbd[\s_]*teater\b|\b843020400\b/],
              ["sbd", /\bseni\b|\bsbdp\b|\bsbd\b/],
              ["kka", /\bkoding\b|kecerdasan\s+artifisial|\bkka\b/],
              ["mulok", /\bmuatan\s+lokal\b|\bmulok\b|\bbahasa\s+(?:jawa|sunda|bali|daerah|madura|minang|batak|bugis|banjar)\b/],
              ["pbp", /berbasis\s+projek|\bpbp\b|\b200040000\b/],
            ];
            const detectGroupKey = (raw) => {
              const h = norm(raw);
              if (!h) return null;
              const hit = SUBJECT_GROUPS.find(([, re]) => re.test(h));
              return hit ? hit[0] : null;
            };
            const isCompatGroup = (a, b) => {
              if (!a || !b) return false;
              if (a === b) return true;
              if (a === "sbd" && b.startsWith("sbd_")) return true;
              if (b === "sbd" && a.startsWith("sbd_")) return true;
              return false;
            };

            const normSubj = norm(subjectName);
            const normCode = norm(subjectCode);
            const normDap = norm(dapodikCode);
            const targetGroup = detectGroupKey(`${normSubj} ${normCode}`) || detectGroupKey(normDap);
            const subjTokens = normSubj
              .split(" ")
              .filter((t) => t.length >= 3 && !["dan", "budi", "pekerti", "mata", "pelajaran", "pendidikan"].includes(t));
            let subjectSelectFound = false;
            let bestSel = null;
            let bestOpt = null;
            let bestSc = 0;
            for (const sel of Array.from(document.querySelectorAll("select:not([disabled])"))) {
              const hint = `${sel.name || ""} ${sel.id || ""}`.toLowerCase();
              if (/length|entries|kelas|rombel/.test(hint)) continue;
              if (sel.options.length > 1) subjectSelectFound = true;
              for (const opt of Array.from(sel.options)) {
                if (!opt.value) continue;
                const c = norm(`${opt.textContent || ""} ${opt.value || ""}`);
                if (!c || /^(?:pilih|semua)/i.test(c) || /^--/.test(String(opt.textContent || "").trim())) continue;
                const candGroup = detectGroupKey(c);
                if (targetGroup && candGroup && !isCompatGroup(targetGroup, candGroup)) continue;
                let sc = 0;
                if (normSubj && c.includes(normSubj)) sc += 100;
                if (normDap && normDap.length >= 3 && c.includes(normDap)) sc += 75;
                if (normCode && normCode.length >= 2 && new RegExp(`\\b${escapeRe(normCode)}\\b`).test(c)) sc += 65;
                if (targetGroup && candGroup) sc += targetGroup === candGroup ? 80 : 65;
                if (subjTokens.length > 0) {
                  sc += Math.round((subjTokens.filter((t) => c.includes(t)).length / subjTokens.length) * 60);
                }
                if (sc > bestSc) {
                  bestSc = sc;
                  bestSel = sel;
                  bestOpt = opt;
                }
              }
            }
            if (bestSel && bestOpt && bestSc >= 45) {
              forceTriggerSelect(bestSel, bestOpt);
              await sleep(1400);
            } else if (subjectSelectFound) {
              return {
                ok: false,
                filledCount: 0,
                error: `Diblokir demi keamanan: Mata pelajaran "${subjectName || subjectCode}" tidak ditemukan pada dropdown Input Nilai E-Raport Dapodik (mencegah salah timpa mapel lain).`,
              };
            }
          }

          // 3. Tunggu tabel nilai input termuat (input[name^="nilai"])
          let targetTable = null;
          for (let attempt = 0; attempt < 10; attempt++) {
            targetTable = Array.from(document.querySelectorAll("table")).find((t) =>
              t.querySelector('tbody tr input[name^="nilai" i]:not([type="hidden"]), tbody tr input[type="checkbox"][name*="_tg" i]')
            );
            if (targetTable) break;
            await sleep(400);
          }

          if (!targetTable) {
            return {
              ok: false,
              filledCount: 0,
              error: "Tabel input nilai web (/input_nil_rapor) tidak muncul di halaman E-Raport Dapodik.",
            };
          }

          const trs = Array.from(targetTable.querySelectorAll("tbody tr"));
          const trMetas = trs.map((r) => {
            const cells = Array.from(r.querySelectorAll("td, th")).map((c) =>
              (c.textContent || "").replace(/\s+/g, " ").trim()
            );
            const nisns = [];
            for (const ct of cells) {
              const matches = ct.match(/\d{8,12}/g) || [];
              for (const d of matches) {
                const nn = normNisn(d);
                if (nn) nisns.push(nn);
              }
            }
            return { r, cells, nisns };
          });
          const usedRows = new Set();
          let filledCount = 0;
          let inlineDescriptionFilledCount = 0;

          for (const item of rows) {
            const targetNisn = normNisn(item.nisn);
            const targetName = norm(item.name);
            let trMeta = targetNisn
              ? trMetas.find((m) => !usedRows.has(m.r) && m.nisns.includes(targetNisn))
              : undefined;
            if (!trMeta && targetName) {
              const nameCandidates = trMetas.filter((m) => {
                if (usedRows.has(m.r)) return false;
                if (!m.cells.some((ct) => norm(ct) === targetName)) return false;
                if (targetNisn && m.nisns.length > 0 && !m.nisns.includes(targetNisn)) return false;
                return true;
              });
              if (nameCandidates.length === 1) trMeta = nameCandidates[0];
            }
            const tr = trMeta?.r;
            if (!tr) continue;
            usedRows.add(tr);

            const scoreInp = tr.querySelector(
              'input[name^="nilai" i]:not([type="hidden"]), input[id^="nilai" i]:not([type="hidden"])'
            );
            if (scoreInp && item.score !== undefined && item.score !== null) {
              fillTextControl(scoreInp, String(item.score));
            }

            const tgBoxes = Array.from(tr.querySelectorAll('input[type="checkbox"][name*="_tg" i]'));
            const rdBoxes = Array.from(tr.querySelectorAll('input[type="checkbox"][name*="_rd" i]'));
            const optFlags = Array.isArray(item.tpOptimalFlags) ? item.tpOptimalFlags : [];
            const rdFlags = Array.isArray(item.tpNeedsHelpFlags) ? item.tpNeedsHelpFlags : [];

            tgBoxes.forEach((box, idx) => {
              if (idx < optFlags.length) {
                const want = Boolean(optFlags[idx]);
                if (box.checked !== want) {
                  box.checked = want;
                  box.dispatchEvent(new Event("change", { bubbles: true }));
                }
              }
            });
            rdBoxes.forEach((box, idx) => {
              if (idx < rdFlags.length) {
                const want = Boolean(rdFlags[idx]) && !optFlags[idx];
                if (box.checked !== want) {
                  box.checked = want;
                  box.dispatchEvent(new Event("change", { bubbles: true }));
                }
              }
            });

            if (incDesc) {
              const textCtrls = Array.from(
                tr.querySelectorAll(
                  'textarea:not([readonly]):not([disabled]), input[type="text"]:not([readonly]):not([disabled]):not([name^="nilai" i]):not([id^="nilai" i])'
                )
              );
              const highCtrl = textCtrls.find((el) =>
                /tinggi|_tg|desk_tg|optimal|tercapai|capaian_1|desk_1/i.test(
                  `${el.name || ""} ${el.id || ""} ${el.placeholder || ""} ${el.className || ""}`
                )
              );
              const lowCtrl = textCtrls.find(
                (el) =>
                  el !== highCtrl &&
                  /rendah|_rd|desk_rd|peningkatan|bimbingan|capaian_2|desk_2/i.test(
                    `${el.name || ""} ${el.id || ""} ${el.placeholder || ""} ${el.className || ""}`
                  )
              );
              const combinedCtrl = textCtrls.find(
                (el) =>
                  el !== highCtrl &&
                  el !== lowCtrl &&
                  /deskripsi|capaian|kompetensi|keterangan/i.test(
                    `${el.name || ""} ${el.id || ""} ${el.placeholder || ""} ${el.className || ""}`
                  )
              );
              let descHit = false;
              if (highCtrl || lowCtrl) {
                if (highCtrl && typeof item.highestDescription === "string") {
                  descHit = fillTextControl(highCtrl, item.highestDescription) || descHit;
                }
                if (lowCtrl && typeof item.lowestDescription === "string") {
                  descHit = fillTextControl(lowCtrl, item.lowestDescription) || descHit;
                }
              } else if (combinedCtrl) {
                const fullDesc =
                  item.finalDescription ||
                  [item.highestDescription, item.lowestDescription].filter(Boolean).join(" ").trim();
                if (fullDesc) descHit = fillTextControl(combinedCtrl, fullDesc) || descHit;
              } else if (textCtrls.length >= 2) {
                descHit =
                  fillTextControl(textCtrls[0], item.highestDescription || item.finalDescription || "") || descHit;
                descHit = fillTextControl(textCtrls[1], item.lowestDescription || "") || descHit;
              } else if (textCtrls.length === 1) {
                const fullDesc =
                  item.finalDescription ||
                  [item.highestDescription, item.lowestDescription].filter(Boolean).join(" ").trim();
                if (fullDesc) descHit = fillTextControl(textCtrls[0], fullDesc) || descHit;
              }
              if (descHit) inlineDescriptionFilledCount++;
            }

            filledCount++;
          }

          if (filledCount === 0) {
            return {
              ok: false,
              filledCount: 0,
              error: "Tidak ada siswa yang cocok di tabel Input Nilai Rapor E-Raport Dapodik.",
            };
          }

          const editDescBtn = Array.from(document.querySelectorAll('a, button, input[type="button"]')).find((el) =>
            /lihat\s*(?:&|dan)?\s*edit\s*deskripsi|edit\s*deskripsi|proses\s*deskripsi/i.test(
              (el.textContent || el.value || "").replace(/\s+/g, " ").trim()
            )
          );
          const editDescHref =
            editDescBtn && editDescBtn.tagName === "A" && editDescBtn.getAttribute("href")
              ? (() => {
                  try {
                    const h = editDescBtn.getAttribute("href") || "";
                    if (!h || h === "#" || /^javascript:/i.test(h)) return "";
                    return new URL(h, window.location.href).href;
                  } catch {
                    return "";
                  }
                })()
              : "";

          const form = targetTable.closest("form");
          const submitBtn =
            (form &&
              Array.from(
                form.querySelectorAll('button, input[type="submit"], button.btn-primary, button.btn-success')
              ).find((b) => /simpan|save|kirim/i.test((b.textContent || b.value || "").trim()))) ||
            Array.from(document.querySelectorAll('button, input[type="submit"]')).find((b) =>
              /simpan\s*data\s*nilai|simpan\s*nilai|simpan/i.test((b.textContent || b.value || "").trim())
            );

          if (submitBtn) {
            submitBtn.click();
            await sleep(2200);
            return {
              ok: true,
              filledCount,
              inlineDescriptionFilledCount,
              hasEditDescTrigger: Boolean(editDescBtn),
              editDescHref,
              submitted: true,
              pageUrl: window.location.href,
            };
          }
          if (form) {
            form.submit();
            await sleep(2200);
            return {
              ok: true,
              filledCount,
              inlineDescriptionFilledCount,
              hasEditDescTrigger: Boolean(editDescBtn),
              editDescHref,
              submitted: true,
              pageUrl: window.location.href,
            };
          }
          return {
            ok: false,
            filledCount,
            error: "Tombol Simpan Data Nilai tidak ditemukan pada halaman Input Nilai E-Raport Dapodik.",
          };
        })();
      };

      const submitDeskripsiWebScript = (args) => {
        return (async () => {
          const {
            rows = [],
            className = "",
            subjectName = "",
            subjectCode = "",
            dapodikCode = "",
            clickEditTrigger = true,
          } = args || {};
          const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
          const norm = (s) =>
            String(s || "")
              .toLowerCase()
              .replace(/[.,'`’‘-]+/g, "")
              .replace(/[^a-z0-9\s]/g, " ")
              .replace(/\s+/g, " ")
              .trim();
          const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          const normNisn = (s) => {
            const d = String(s || "").replace(/[^0-9]/g, "");
            if (!d || /^0+$/.test(d)) return "";
            return d.length <= 10 ? d.padStart(10, "0") : d;
          };

          const hasDescriptionFields = () =>
            Array.from(document.querySelectorAll("table")).some((t) =>
              Array.from(
                t.querySelectorAll(
                  'tbody tr textarea:not([readonly]):not([disabled]), tbody tr input[type="text"][name*="deskripsi" i]:not([readonly]):not([disabled]), tbody tr input[type="text"][name*="capaian" i]:not([readonly]):not([disabled]), tbody tr input[type="text"][name*="desk_" i]:not([readonly]):not([disabled])'
                )
              ).length > 0
            );

          if (!hasDescriptionFields() && clickEditTrigger) {
            const trigger = Array.from(document.querySelectorAll('a, button, input[type="button"]')).find((el) =>
              /lihat\s*(?:&|dan)?\s*edit\s*deskripsi|edit\s*deskripsi|proses\s*deskripsi/i.test(
                (el.textContent || el.value || "").replace(/\s+/g, " ").trim()
              )
            );
            if (trigger) {
              if (trigger.tagName === "A") {
                const rawHref = trigger.getAttribute("href") || "";
                if (rawHref && rawHref !== "#" && !/^javascript:/i.test(rawHref)) {
                  try {
                    const nextHref = new URL(rawHref, window.location.href).href;
                    if (nextHref !== window.location.href) {
                      return { ok: true, needsNavigateUrl: nextHref, descriptionFilledCount: 0 };
                    }
                  } catch {
                    // ignore
                  }
                }
              }
              trigger.click();
              for (let i = 0; i < 12; i++) {
                await sleep(350);
                if (hasDescriptionFields()) break;
              }
            }
          }

          // Pilih kelas/mapel jika halaman deskripsi terpisah punya filter dropdown
          const forceTriggerSelect = (sel, opt) => {
            if (!sel || !opt) return;
            Array.from(sel.options).forEach((o) => {
              o.selected = o === opt;
            });
            sel.value = opt.value;
            sel.dispatchEvent(new Event("input", { bubbles: true }));
            sel.dispatchEvent(new Event("change", { bubbles: true }));
            try {
              const jq = window.jQuery || window.$;
              if (typeof jq === "function") {
                jq(sel).val(opt.value).trigger("change");
              }
            } catch {
              // ignore
            }
          };

          if (!hasDescriptionFields() && className) {
            const stripCls = (s) =>
              norm(s)
                .replace(/\b(kelas|kls|rombel|rombongan|belajar|tingkat)\b/g, " ")
                .replace(/\s+/g, " ")
                .trim();
            const baseCls = stripCls(className) || norm(className);
            for (const sel of Array.from(document.querySelectorAll("select:not([disabled])"))) {
              const hint = `${sel.name || ""} ${sel.id || ""}`.toLowerCase();
              if (!/kelas|rombel|rombongan/.test(hint)) continue;
              const opt = Array.from(sel.options).find((o) => {
                if (!o.value) return false;
                const ob = stripCls(o.textContent || "");
                return ob === baseCls;
              });
              if (opt && sel.value !== opt.value) {
                forceTriggerSelect(sel, opt);
                await sleep(800);
                break;
              }
            }
          }

          if (!hasDescriptionFields() && (subjectName || subjectCode || dapodikCode)) {
            const normSubj = norm(subjectName);
            const normCode = norm(subjectCode);
            const normDap = norm(dapodikCode);
            for (const sel of Array.from(document.querySelectorAll("select:not([disabled])"))) {
              const hint = `${sel.name || ""} ${sel.id || ""}`.toLowerCase();
              if (/length|entries|kelas|rombel/.test(hint)) continue;
              let bestOpt = null;
              let bestSc = 0;
              for (const opt of Array.from(sel.options)) {
                if (!opt.value) continue;
                const c = norm(`${opt.textContent || ""} ${opt.value || ""}`);
                let sc = 0;
                if (normSubj && c.includes(normSubj)) sc += 100;
                if (normDap && normDap.length >= 3 && c.includes(normDap)) sc += 75;
                if (normCode && normCode.length >= 2 && new RegExp(`\\b${escapeRe(normCode)}\\b`).test(c)) sc += 65;
                if (sc > bestSc) {
                  bestSc = sc;
                  bestOpt = opt;
                }
              }
              if (bestOpt && bestSc >= 60 && sel.value !== bestOpt.value) {
                forceTriggerSelect(sel, bestOpt);
                await sleep(1100);
                break;
              }
            }
          }

          const descTable = Array.from(document.querySelectorAll("table")).find((t) =>
            Array.from(
              t.querySelectorAll(
                'tbody tr textarea:not([readonly]):not([disabled]), tbody tr input[type="text"][name*="deskripsi" i]:not([readonly]):not([disabled]), tbody tr input[type="text"][name*="capaian" i]:not([readonly]):not([disabled]), tbody tr input[type="text"][name*="desk_" i]:not([readonly]):not([disabled])'
              )
            ).length > 0
          );
          if (!descTable) {
            return { ok: true, descriptionFilledCount: 0, foundEditor: false };
          }

          const fillCtrl = (el, val) => {
            if (!el || typeof val !== "string") return false;
            el.value = val;
            if (el.tagName === "TEXTAREA") el.textContent = val;
            el.dispatchEvent(new Event("input", { bubbles: true }));
            el.dispatchEvent(new Event("change", { bubbles: true }));
            try {
              const jq = window.jQuery || window.$;
              if (typeof jq === "function") jq(el).val(val).trigger("change");
            } catch {
              // ignore
            }
            return true;
          };

          const trs = Array.from(descTable.querySelectorAll("tbody tr"));
          const trMetas = trs.map((r) => {
            const cells = Array.from(r.querySelectorAll("td, th")).map((c) =>
              (c.textContent || "").replace(/\s+/g, " ").trim()
            );
            const nisns = [];
            for (const ct of cells) {
              const matches = ct.match(/\d{8,12}/g) || [];
              for (const d of matches) {
                const nn = normNisn(d);
                if (nn) nisns.push(nn);
              }
            }
            return { r, cells, nisns };
          });

          const usedRows = new Set();
          let descriptionFilledCount = 0;

          for (const item of rows) {
            const targetNisn = normNisn(item.nisn);
            const targetName = norm(item.name);
            let trMeta = targetNisn
              ? trMetas.find((m) => !usedRows.has(m.r) && m.nisns.includes(targetNisn))
              : undefined;
            if (!trMeta && targetName) {
              const nameCandidates = trMetas.filter((m) => {
                if (usedRows.has(m.r)) return false;
                if (!m.cells.some((ct) => norm(ct) === targetName)) return false;
                if (targetNisn && m.nisns.length > 0 && !m.nisns.includes(targetNisn)) return false;
                return true;
              });
              if (nameCandidates.length === 1) trMeta = nameCandidates[0];
            }
            const tr = trMeta?.r;
            if (!tr) continue;
            usedRows.add(tr);

            const ctrls = Array.from(
              tr.querySelectorAll(
                'textarea:not([readonly]):not([disabled]), input[type="text"][name*="deskripsi" i]:not([readonly]):not([disabled]), input[type="text"][name*="capaian" i]:not([readonly]):not([disabled]), input[type="text"][name*="desk_" i]:not([readonly]):not([disabled])'
              )
            );
            if (ctrls.length === 0) continue;

            const highCtrl = ctrls.find((el) =>
              /tinggi|_tg|desk_tg|optimal|tercapai|capaian_1|desk_1/i.test(
                `${el.name || ""} ${el.id || ""} ${el.placeholder || ""} ${el.className || ""}`
              )
            );
            const lowCtrl = ctrls.find(
              (el) =>
                el !== highCtrl &&
                /rendah|_rd|desk_rd|peningkatan|bimbingan|capaian_2|desk_2/i.test(
                  `${el.name || ""} ${el.id || ""} ${el.placeholder || ""} ${el.className || ""}`
                )
            );

            let hit = false;
            if (highCtrl || lowCtrl) {
              if (highCtrl && typeof item.highestDescription === "string") {
                hit = fillCtrl(highCtrl, item.highestDescription) || hit;
              }
              if (lowCtrl && typeof item.lowestDescription === "string") {
                hit = fillCtrl(lowCtrl, item.lowestDescription) || hit;
              }
            } else if (ctrls.length >= 2) {
              hit = fillCtrl(ctrls[0], item.highestDescription || item.finalDescription || "") || hit;
              hit = fillCtrl(ctrls[1], item.lowestDescription || "") || hit;
            } else {
              const fullDesc =
                item.finalDescription ||
                [item.highestDescription, item.lowestDescription].filter(Boolean).join(" ").trim();
              if (fullDesc) hit = fillCtrl(ctrls[0], fullDesc) || hit;
            }
            if (hit) descriptionFilledCount++;
          }

          if (descriptionFilledCount > 0) {
            const form = descTable.closest("form");
            const saveBtn =
              (form &&
                Array.from(
                  form.querySelectorAll('button, input[type="submit"], button.btn-primary, button.btn-success')
                ).find((b) => /simpan|save|update|kirim/i.test((b.textContent || b.value || "").trim()))) ||
              Array.from(document.querySelectorAll('button, input[type="submit"]')).find((b) =>
                /simpan\s*(?:data|deskripsi|perubahan)?/i.test((b.textContent || b.value || "").trim())
              );
            if (saveBtn) {
              saveBtn.click();
              await sleep(2000);
            } else if (form) {
              form.submit();
              await sleep(2000);
            }
          }

          return {
            ok: true,
            foundEditor: true,
            descriptionFilledCount,
            pageUrl: window.location.href,
          };
        })();
      };

      const runSubmitLifecycle = async (execTabId) => {
        const res1 = await executeScriptInTab(execTabId, submitNilaiWebScript, [
          {
            rows: payload.rows || [],
            className: payload.className || "",
            subjectName: payload.subjectName || "",
            subjectCode: payload.subjectCode || "",
            dapodikCode: payload.dapodikCode || "",
            includeDescription,
          },
        ]);
        if (!res1 || !res1.ok || res1.sessionExpired) return res1;

        let descriptionFilledCount = res1.inlineDescriptionFilledCount || 0;
        let descriptionMode = descriptionFilledCount > 0 ? "inline" : "auto_via_tr";
        const anyWantedDesc =
          includeDescription &&
          (payload.rows || []).some(
            (r) => r.highestDescription || r.lowestDescription || r.finalDescription
          );

        if (anyWantedDesc && descriptionFilledCount === 0) {
          await waitForTabLoad(execTabId, 6000).catch(() => {});
          if (res1.editDescHref && isSameOriginUrl(sourceTab.url, res1.editDescHref)) {
            await navigateTabAndWait(execTabId, res1.editDescHref, 12000).catch(() => {});
          }
          let descRes = await executeScriptInTab(execTabId, submitDeskripsiWebScript, [
            {
              rows: payload.rows || [],
              className: payload.className || "",
              subjectName: payload.subjectName || "",
              subjectCode: payload.subjectCode || "",
              dapodikCode: payload.dapodikCode || "",
              clickEditTrigger: true,
            },
          ]).catch(() => null);

          if (descRes?.needsNavigateUrl && isSameOriginUrl(sourceTab.url, descRes.needsNavigateUrl)) {
            await navigateTabAndWait(execTabId, descRes.needsNavigateUrl, 12000).catch(() => {});
            descRes = await executeScriptInTab(execTabId, submitDeskripsiWebScript, [
              {
                rows: payload.rows || [],
                className: payload.className || "",
                subjectName: payload.subjectName || "",
                subjectCode: payload.subjectCode || "",
                dapodikCode: payload.dapodikCode || "",
                clickEditTrigger: false,
              },
            ]).catch(() => null);
          }

          if ((!descRes || !descRes.foundEditor) && deskripsiCandidateUrls.length > 0) {
            for (const dUrl of deskripsiCandidateUrls.slice(0, 2)) {
              await navigateTabAndWait(execTabId, dUrl, 12000).catch(() => {});
              const candRes = await executeScriptInTab(execTabId, submitDeskripsiWebScript, [
                {
                  rows: payload.rows || [],
                  className: payload.className || "",
                  subjectName: payload.subjectName || "",
                  subjectCode: payload.subjectCode || "",
                  dapodikCode: payload.dapodikCode || "",
                  clickEditTrigger: true,
                },
              ]).catch(() => null);
              if (candRes?.foundEditor) {
                descRes = candRes;
                break;
              }
            }
          }

          if (descRes?.descriptionFilledCount > 0) {
            descriptionFilledCount = descRes.descriptionFilledCount;
            descriptionMode = "edit_page";
          }
        }

        return {
          ...res1,
          descriptionFilledCount,
          descriptionMode,
        };
      };

      let out = null;
      if (useActiveTab) {
        if (targetUrl && sourceTab.url !== targetUrl) {
          await chrome.tabs.update(payload.tabId, { url: targetUrl });
          await waitForTabLoad(payload.tabId, 15000);
        }
        out = await runSubmitLifecycle(payload.tabId);
      } else {
        const tempTab = await chrome.tabs.create({
          url: targetUrl || sourceTab.url,
          active: false,
          windowId: sourceTab.windowId,
          index: typeof sourceTab.index === "number" ? sourceTab.index + 1 : undefined,
        });
        if (!tempTab?.id) {
          return { ok: false, error: "Gagal membuka Tab Bayangan latar belakang." };
        }
        try {
          await waitForTabLoad(tempTab.id, 15000);
          out = await runSubmitLifecycle(tempTab.id);
        } finally {
          await chrome.tabs.remove(tempTab.id).catch(() => {});
        }
      }

      if (!out) return { ok: false, error: "Gagal mengirim nilai langsung via form web E-Raport Dapodik." };
      return { ok: true, data: out };
    }

    if (action === "SHADOW_SUBMIT_FILE_UPLOAD") {
      const targetUrl = payload.pageUrl || undefined;
      await assertValidTargetTab(payload.tabId, targetUrl);
      const out = await runInShadowTab(
        payload.tabId,
        targetUrl,
        shadowSubmitFileUploadScript,
        [
          {
            preferredKind: payload.preferredKind || "tp",
            className: payload.className || "",
            subjectName: payload.subjectName || "",
            subjectCode: payload.subjectCode || "",
            dapodikCode: payload.dapodikCode || "",
            triggerOnclick: payload.triggerOnclick || "",
            fileFieldName: payload.fileFieldName || "",
            fileName: payload.fileName || "import.xlsx",
            mimeType:
              payload.mimeType || "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            fileBase64: payload.fileBase64 || "",
          },
        ],
        { useActiveTab: Boolean(payload.useActiveTab) }
      );
      if (!out) return { ok: false, error: "Gagal mengirim file melalui modal Tab Bayangan." };
      return { ok: true, data: out };
    }

    if (action === "SHADOW_EXTRACT_SISWA_KELENGKAPAN") {
      const targetUrl = payload.pageUrl || undefined;
      await assertValidTargetTab(payload.tabId, targetUrl);
      const out = await runInShadowTab(
        payload.tabId,
        targetUrl,
        shadowExtractSiswaKelengkapanScript,
        [{ className: payload.className || "" }],
        { useActiveTab: Boolean(payload.useActiveTab) }
      );
      if (!out) {
        return { ok: false, error: "Gagal membaca kelengkapan siswa dari /data_siswa_walas." };
      }
      return { ok: true, data: out };
    }

    if (action === "SHADOW_SUBMIT_SISWA_KELENGKAPAN") {
      const targetUrl = payload.pageUrl || undefined;
      const sourceTab = await assertValidTargetTab(payload.tabId, targetUrl);
      const useActiveTab = Boolean(payload.useActiveTab);
      const rows = Array.isArray(payload.rows) ? payload.rows : [];
      if (rows.length === 0) {
        return {
          ok: true,
          data: { ok: true, updatedCount: 0, updatedIds: [], failedItems: [], pageUrl: targetUrl || sourceTab.url },
        };
      }

      let workTabId = payload.tabId;
      let tempTabId = null;

      if (useActiveTab) {
        if (targetUrl && sourceTab.url !== targetUrl) {
          await navigateTabAndWait(payload.tabId, targetUrl, 15000);
        }
      } else {
        const tempTab = await chrome.tabs.create({
          url: targetUrl || sourceTab.url,
          active: false,
          windowId: sourceTab.windowId,
          index: typeof sourceTab.index === "number" ? sourceTab.index + 1 : undefined,
        });
        if (!tempTab?.id) {
          return { ok: false, error: "Gagal membuka Tab Bayangan latar belakang untuk Update Data Siswa." };
        }
        tempTabId = tempTab.id;
        workTabId = tempTab.id;
        await waitForTabLoad(workTabId, 15000);
      }

      const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));
      let updatedCount = 0;
      const updatedIds = [];
      const failedItems = [];

      try {
        for (const row of rows) {
          const tabState = await chrome.tabs.get(workTabId).catch(() => null);
          if (tabState?.status === "loading") {
            await waitForTabLoad(workTabId, 15000).catch(() => {});
          }

          let res = null;
          try {
            res = await executeScriptInTab(workTabId, shadowSubmitSingleSiswaScript, [row]);
          } catch (err) {
            res = { ok: false, error: err instanceof Error ? err.message : String(err) };
          }

          if (res?.sessionExpired) {
            return {
              ok: true,
              data: {
                ok: false,
                sessionExpired: true,
                error: res.error || "Sesi login guru di E-Raport Dapodik habis.",
                updatedCount,
                updatedIds,
                failedItems,
                pageUrl: targetUrl || sourceTab.url,
              },
            };
          }

          if (res?.ok) {
            updatedCount++;
            updatedIds.push(res.pesertaDidikId || row.pesertaDidikId);
          } else {
            failedItems.push({
              pesertaDidikId: row.pesertaDidikId,
              name: row.name || "-",
              reason: res?.error || "Gagal menyimpan perubahan data siswa.",
            });
          }

          await sleepMs(350);
          const afterState = await chrome.tabs.get(workTabId).catch(() => null);
          if (afterState?.status === "loading") {
            await waitForTabLoad(workTabId, 15000).catch(() => {});
          }
        }

        return {
          ok: true,
          data: {
            ok: updatedCount > 0 || failedItems.length === 0,
            updatedCount,
            updatedIds,
            failedItems,
            pageUrl: targetUrl || sourceTab.url,
            error:
              updatedCount === 0 && failedItems.length > 0
                ? failedItems[0].reason
                : undefined,
          },
        };
      } finally {
        if (tempTabId) {
          await chrome.tabs.remove(tempTabId).catch(() => {});
        }
      }
    }

    if (action === "SHADOW_SYNC_TP_WEB") {
      const targetUrl = payload.pageUrl || undefined;
      await assertValidTargetTab(payload.tabId, targetUrl);

      const syncTpWebScript = (args) => {
        return (async () => {
          const {
            subjectName = "",
            subjectCode = "",
            dapodikCode = "",
            edits = [],
            adds = [],
            deletes = [],
          } = args || {};
          const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
          const norm = (s) =>
            String(s || "")
              .toLowerCase()
              .replace(/[.,'`’‘-]+/g, "")
              .replace(/[^a-z0-9\s]/g, " ")
              .replace(/\s+/g, " ")
              .trim();
          const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

          const p = window.location.pathname.toLowerCase();
          const visiblePwd = Array.from(
            document.querySelectorAll('input[type="password"]:not([disabled])')
          ).find((el) => {
            const st = window.getComputedStyle(el);
            return st.display !== "none" && st.visibility !== "hidden" && el.offsetParent !== null;
          });
          const hasShell = Boolean(
            document.querySelector('a[href*="logout" i], a[href*="keluar" i], .main-sidebar, .sidebar-menu')
          );
          if (visiblePwd && (p.includes("login") || p.includes("auth") || !hasShell)) {
            return { ok: false, sessionExpired: true, error: "Sesi login guru di E-Raport Dapodik habis." };
          }

          const forceTriggerSelect = (sel, opt) => {
            if (!sel || !opt) return;
            Array.from(sel.options).forEach((o) => {
              o.selected = o === opt;
            });
            sel.value = opt.value;
            sel.dispatchEvent(new Event("input", { bubbles: true }));
            sel.dispatchEvent(new Event("change", { bubbles: true }));
            try {
              const jq = window.jQuery || window.$;
              if (typeof jq === "function") {
                jq(sel).val(opt.value).trigger("change");
                jq(sel).trigger("select2:select");
              }
            } catch {
              // ignore
            }
          };

          // 1. Pilih Mapel di #mapel secara ketat agar tidak salah sasaran mapel lain
          let mapelSelect =
            document.querySelector('select#mapel, select[name="mapel" i]') || null;
          if (!mapelSelect) {
            mapelSelect = Array.from(document.querySelectorAll("select:not([disabled])")).find((sel) => {
              const hint = `${sel.name || ""} ${sel.id || ""} ${sel.closest("div, td, .form-group")?.textContent || ""}`.toLowerCase();
              return /mapel|mata\s*pelajaran/.test(hint);
            }) || null;
          }

          if (subjectName || subjectCode || dapodikCode) {
            const SUBJECT_GROUPS = [
              ["pak", /\bkristen\b|\bprotestan\b|\bpak\b|\b100021070\b/],
              ["pakat", /\bkatolik\b|\bpakat\b|\b100031070\b/],
              ["pah", /\bhindu\b|\bpah\b|\b100041070\b/],
              ["pab", /\bbuddha?\b|\bpab\b|\b100051070\b/],
              ["pakh", /\bkh?onghucu\b|\bpakh\b|\b100061070\b/],
              ["pai", /agama\s+islam|\bislam\b|\bpai\b|\bpabp\b|\bpendidikan\s+agama\b|\b100011070\b/],
              ["ppkn", /\bpancasila\b|\bppkn\b|\bpkn\b|\bkewarganegaraan\b|\b200010000\b/],
              ["bind", /\bbahasa\s+indonesia\b|\bb\s*indo(?:nesia)?\b|\bbind\b|\b300110000\b/],
              ["bing", /\bbahasa\s+inggris\b|\bb\s*ing(?:gris)?\b|\bbing\b|\b300210000\b/],
              ["mtk", /\bmatematika\b|\bmtk\b|\b401000000\b/],
              ["ipas", /\bipas\b|alam\s+dan\s+sosial|\b401900000\b/],
              ["pjok", /\bpjok\b|\bpenjas\w*\b|jasmani|olahraga|\b500010000\b/],
              ["sbd_musik", /\bseni\s+musik\b|\bsbd[\s_]*musik\b|\b843020200\b/],
              ["sbd_rupa", /\bseni\s+rupa\b|\bsbd[\s_]*rupa\b|\b843020100\b/],
              ["sbd_tari", /\bseni\s+tari\b|\bsbd[\s_]*tari\b|\b843020300\b/],
              ["sbd_teater", /\bseni\s+teater\b|\bsbd[\s_]*teater\b|\b843020400\b/],
              ["sbd", /\bseni\b|\bsbdp\b|\bsbd\b/],
              ["kka", /\bkoding\b|kecerdasan\s+artifisial|\bkka\b/],
              ["mulok", /\bmuatan\s+lokal\b|\bmulok\b|\bbahasa\s+(?:jawa|sunda|bali|daerah|madura|minang|batak|bugis|banjar)\b/],
              ["pbp", /berbasis\s+projek|\bpbp\b|\b200040000\b/],
            ];
            const detectGroupKey = (raw) => {
              const h = norm(raw);
              if (!h) return null;
              const hit = SUBJECT_GROUPS.find(([, re]) => re.test(h));
              return hit ? hit[0] : null;
            };
            const isCompatGroup = (a, b) => {
              if (!a || !b) return false;
              if (a === b) return true;
              if (a === "sbd" && b.startsWith("sbd_")) return true;
              if (b === "sbd" && a.startsWith("sbd_")) return true;
              return false;
            };

            const normSubj = norm(subjectName);
            const normCode = norm(subjectCode);
            const normDap = norm(dapodikCode);
            const targetGroup = detectGroupKey(`${normSubj} ${normCode}`) || detectGroupKey(normDap);
            const subjTokens = normSubj
              .split(" ")
              .filter((t) => t.length >= 3 && !["dan", "budi", "pekerti", "mata", "pelajaran", "pendidikan"].includes(t));
            let bestSel = mapelSelect;
            let bestOpt = null;
            let bestSc = 0;
            const candidateSelects = mapelSelect
              ? [mapelSelect]
              : Array.from(document.querySelectorAll("select:not([disabled])")).filter(
                  (s) => !/length|entries|kelas|rombel|tingkat|jenis|semester|status/i.test(`${s.name} ${s.id}`)
                );
            for (const sel of candidateSelects) {
              for (const opt of Array.from(sel.options)) {
                if (!opt.value) continue;
                const c = norm(`${opt.textContent || ""} ${opt.value || ""}`);
                if (!c || /^(?:pilih|semua)/i.test(c) || /^--/.test(String(opt.textContent || "").trim())) continue;
                const candGroup = detectGroupKey(c);
                if (targetGroup && candGroup && !isCompatGroup(targetGroup, candGroup)) continue;
                let sc = 0;
                if (normSubj && c.includes(normSubj)) sc += 100;
                if (normDap && normDap.length >= 3 && c.includes(normDap)) sc += 80;
                if (normCode && normCode.length >= 2 && new RegExp(`\\b${escapeRe(normCode)}\\b`).test(c)) sc += 65;
                if (targetGroup && candGroup) sc += targetGroup === candGroup ? 80 : 65;
                if (subjTokens.length > 0) {
                  sc += Math.round((subjTokens.filter((t) => c.includes(t)).length / subjTokens.length) * 60);
                }
                if (sc > bestSc) {
                  bestSc = sc;
                  bestSel = sel;
                  bestOpt = opt;
                }
              }
            }
            if (!bestSel || !bestOpt || bestSc < 45) {
              return {
                ok: false,
                error: `Diblokir demi keamanan: Mata pelajaran "${subjectName || subjectCode}" tidak ditemukan di dropdown /tujuan_pembelajaran.`,
              };
            }
            if (bestSel.value !== bestOpt.value) {
              forceTriggerSelect(bestSel, bestOpt);
              await sleep(1400);
            }
          }

          // Tunggu area /buka_tujuan selesai termuat
          for (let i = 0; i < 12; i++) {
            const ready =
              document.querySelector('button[onclick*="tambah_tujuan" i], a[onclick*="tambah_tujuan" i]') ||
              document.querySelector('button[onclick*="hapus_tujuan" i]');
            if (ready) break;
            await sleep(350);
          }

          const readStaticTpRows = () => {
            const list = [];
            for (const tr of Array.from(document.querySelectorAll("table tbody tr"))) {
              const delBtn = tr.querySelector('[onclick*="hapus_tujuan" i]');
              const idInp = tr.querySelector('input[name^="id_komp" i]');
              const ocMatch = (delBtn?.getAttribute("onclick") || "").match(
                /hapus_tujuan\s*\(\s*['"]([^'"]+)['"]/i
              );
              const idKomp = (idInp?.value || ocMatch?.[1] || "").trim();
              const cells = Array.from(tr.querySelectorAll("td, th")).map((td) =>
                (td.textContent || "").replace(/\s+/g, " ").trim()
              );
              const textArea = tr.querySelector('textarea[name^="ringkasan_kompetensi" i]');
              const text = (textArea ? textArea.value : cells[4] || "").trim();
              if (!idKomp && !text) continue;
              const tingkatSel = tr.querySelector('select[name^="tingkat" i]');
              const faseSel = tr.querySelector('select[name^="jenis" i]');
              const semSel = tr.querySelector('select[name^="semester" i]');
              const stSel = tr.querySelector('select[name^="status" i]');
              list.push({
                idKomp,
                tingkat: (tingkatSel ? tingkatSel.options[tingkatSel.selectedIndex]?.text || tingkatSel.value : cells[1] || "").trim(),
                fase: (faseSel ? faseSel.options[faseSel.selectedIndex]?.text || faseSel.value : cells[2] || "").trim(),
                semester: parseInt((semSel ? semSel.value : cells[3] || "").replace(/[^0-9]/g, ""), 10) || undefined,
                text,
                status: (stSel ? stSel.options[stSel.selectedIndex]?.text || stSel.value : cells[5] || "Aktif").trim(),
              });
            }
            return list;
          };

          const handlePopupDialogs = async (maxWaitMs = 1500) => {
            const started = Date.now();
            let errText = "";
            while (Date.now() - started < maxWaitMs) {
              const confirmBtn = document.querySelector(
                '.swal2-confirm:not([disabled]), .sa-confirm-button-container button.confirm, .bootbox-accept'
              );
              const htmlEl = document.querySelector(".swal2-html-container, .swal-text, .sweet-alert p");
              const titleEl = document.querySelector(".swal2-title, .swal-title, .sweet-alert h2");
              const modalMsg = `${titleEl?.textContent || ""} ${htmlEl?.textContent || ""}`.replace(/\s+/g, " ").trim();
              if (/gagal|error|tidak dapat|terpakai|sudah digunakan|sudah dinilai/i.test(modalMsg)) {
                errText = modalMsg;
              }
              if (confirmBtn && confirmBtn.offsetParent !== null) {
                confirmBtn.click();
                await sleep(500);
              } else {
                await sleep(250);
              }
            }
            return errText;
          };

          const origConfirm = window.confirm;
          const origAlert = window.alert;
          const capturedAlerts = [];
          const deletedIds = [];
          const failedDeletes = [];
          const editedIds = [];
          const failedEdits = [];
          let addedCount = 0;
          const remainingAdds = [];

          try {
            window.confirm = () => true;
            window.alert = (msg) => {
              if (msg) capturedAlerts.push(String(msg));
            };

            // Fase A: Hapus permanen untuk item ORPHAN yang explicitly dipilih DELETE
            for (const del of Array.isArray(deletes) ? deletes : []) {
              const delId = String(del?.idKomp || "").trim();
              if (!delId) continue;
              const btn = Array.from(document.querySelectorAll('[onclick*="hapus_tujuan" i]')).find((el) =>
                (el.getAttribute("onclick") || "").includes(delId)
              );
              if (!btn) {
                failedDeletes.push({ idKomp: delId, reason: "Tombol hapus TP tidak ditemukan di tabel." });
                continue;
              }
              btn.click();
              const modalErr = await handlePopupDialogs(1800);
              let removed = false;
              for (let w = 0; w < 10; w++) {
                await sleep(400);
                await handlePopupDialogs(400);
                const stillThere = Array.from(document.querySelectorAll('[onclick*="hapus_tujuan" i]')).some((el) =>
                  (el.getAttribute("onclick") || "").includes(delId)
                );
                if (!stillThere) {
                  removed = true;
                  break;
                }
              }
              if (removed) {
                deletedIds.push(delId);
              } else {
                failedDeletes.push({
                  idKomp: delId,
                  reason:
                    modalErr ||
                    capturedAlerts[capturedAlerts.length - 1] ||
                    "TP gagal dihapus (kemungkinan sudah terpakai dalam Nilai Rapor atau membutuhkan konfirmasi manual).",
                });
              }
            }

            const hasFormWork =
              (Array.isArray(edits) && edits.length > 0) || (Array.isArray(adds) && adds.length > 0);

            if (hasFormWork) {
              const editTrigger = document.querySelector(
                'button[onclick*="tambah_tujuan" i], a[onclick*="tambah_tujuan" i]'
              );
              if (!editTrigger) {
                return {
                  ok: false,
                  deletedIds,
                  failedDeletes,
                  error: "Tombol Tambah/Edit TP tidak ditemukan di halaman /tujuan_pembelajaran.",
                };
              }
              editTrigger.click();

              // Tunggu form edit in-place muncul (textarea ringkasan_kompetensi* + tombol simpankd)
              let formReady = false;
              for (let w = 0; w < 16; w++) {
                if (
                  document.querySelector('textarea[name^="ringkasan_kompetensi" i]') &&
                  document.querySelector('[onclick*="simpankd" i]')
                ) {
                  formReady = true;
                  break;
                }
                await sleep(350);
              }
              if (!formReady) {
                return {
                  ok: false,
                  deletedIds,
                  failedDeletes,
                  error: "Form Tambah/Edit TP gagal dimuat di Tab E-Raport Dapodik.",
                };
              }

              const setCtrlVal = (el, rawVal) => {
                if (!el || rawVal === undefined || rawVal === null) return;
                const valStr = String(rawVal);
                if (el.tagName === "SELECT") {
                  const wantNorm = norm(valStr);
                  const hit = Array.from(el.options).find(
                    (o) =>
                      String(o.value) === valStr ||
                      norm(o.textContent) === wantNorm ||
                      norm(o.value) === wantNorm
                  );
                  if (hit) {
                    Array.from(el.options).forEach((o) => {
                      o.selected = o === hit;
                    });
                    el.value = hit.value;
                  }
                } else {
                  el.value = valStr;
                }
                el.dispatchEvent(new Event("input", { bubbles: true }));
                el.dispatchEvent(new Event("change", { bubbles: true }));
                try {
                  const jq = window.jQuery || window.$;
                  if (typeof jq === "function") jq(el).trigger("change");
                } catch {
                  // ignore
                }
              };

              const resolveFaseOptionVal = (faseInput) => {
                const f = String(faseInput || "").trim().toUpperCase();
                if (f === "A" || f === "1") return "1";
                if (f === "B" || f === "2") return "2";
                if (f === "C" || f === "3") return "3";
                return f;
              };

              const resolveStatusOptionVal = (stInput) => {
                const s = String(stInput || "").trim().toLowerCase();
                if (s === "2" || s.includes("tidak")) return "2";
                return "1";
              };

              const idInputs = Array.from(document.querySelectorAll('input[name^="id_komp" i]'));
              const rowBindings = [];
              for (const idInp of idInputs) {
                const name = idInp.getAttribute("name") || "";
                const idxMatch = name.match(/^id_komp(\d+)$/i);
                const idx = idxMatch?.[1] || "";
                const tr = idInp.closest("tr");
                const q = (prefix) =>
                  (tr ? tr.querySelector(`[name="${prefix}${idx}" i]`) : null) ||
                  document.querySelector(`[name="${prefix}${idx}" i]`);
                const ta = q("ringkasan_kompetensi");
                if (!ta) continue;
                rowBindings.push({
                  idx,
                  idKomp: (idInp.value || "").trim(),
                  tr,
                  tingkatEl: q("tingkat"),
                  jenisEl: q("jenis"),
                  semesterEl: q("semester"),
                  textEl: ta,
                  statusEl: q("status"),
                });
              }

              // Fase B1: Edit In-Place & Nonaktifkan
              for (const ed of Array.isArray(edits) ? edits : []) {
                const targetId = String(ed?.idKomp || "").trim();
                const row = rowBindings.find((r) => r.idKomp === targetId);
                if (!row) {
                  failedEdits.push({
                    idKomp: targetId,
                    reason: "Baris TP dengan ID tersebut tidak ditemukan pada form Tambah/Edit TP.",
                  });
                  continue;
                }
                if (ed.expectedBeforeText) {
                  const curNorm = norm(row.textEl.value || "");
                  const expNorm = norm(ed.expectedBeforeText);
                  if (curNorm && expNorm && curNorm !== expNorm && !curNorm.includes(expNorm.slice(0, 30))) {
                    failedEdits.push({
                      idKomp: targetId,
                      reason: "Teks TP di e-Rapor telah berubah sejak review dibuat; edit dibatalkan demi keamanan.",
                    });
                    continue;
                  }
                }
                if (ed.newText !== undefined && ed.newText !== null) {
                  setCtrlVal(row.textEl, String(ed.newText).slice(0, 100));
                }
                if (ed.tingkat) setCtrlVal(row.tingkatEl, String(ed.tingkat));
                if (ed.fase) setCtrlVal(row.jenisEl, resolveFaseOptionVal(ed.fase));
                if (ed.semester) setCtrlVal(row.semesterEl, String(ed.semester));
                if (ed.status) setCtrlVal(row.statusEl, resolveStatusOptionVal(ed.status));
                editedIds.push(targetId);
              }

              // Fase B2: Tambah Baru ke slot kosong (id_komp === "")
              const emptySlots = rowBindings.filter(
                (r) => !r.idKomp && !(r.textEl.value || "").trim()
              );
              const addsList = Array.isArray(adds) ? adds : [];
              for (let aIdx = 0; aIdx < addsList.length; aIdx++) {
                const add = addsList[aIdx];
                if (aIdx < emptySlots.length) {
                  const slot = emptySlots[aIdx];
                  if (add.tingkat) setCtrlVal(slot.tingkatEl, String(add.tingkat));
                  if (add.fase) setCtrlVal(slot.jenisEl, resolveFaseOptionVal(add.fase));
                  if (add.semester) setCtrlVal(slot.semesterEl, String(add.semester));
                  setCtrlVal(slot.textEl, String(add.description || "").slice(0, 100));
                  setCtrlVal(slot.statusEl, resolveStatusOptionVal(add.status || "1"));
                  addedCount++;
                } else {
                  remainingAdds.push(add);
                }
              }

              if (editedIds.length > 0 || addedCount > 0) {
                const saveBtn = document.querySelector(
                  '[onclick*="simpankd" i], button[type="submit"]'
                );
                if (!saveBtn) {
                  return {
                    ok: false,
                    deletedIds,
                    failedDeletes,
                    editedIds,
                    failedEdits,
                    addedCount,
                    remainingAdds,
                    error: "Tombol Simpan Data (simpankd) tidak ditemukan pada form Tambah/Edit TP.",
                  };
                }
                saveBtn.click();
                const saveErr = await handlePopupDialogs(2400);
                // Tunggu kembali ke tabel normal /buka_tujuan atau DOM settle
                for (let w = 0; w < 14; w++) {
                  await sleep(450);
                  await handlePopupDialogs(350);
                  if (!document.querySelector('textarea[name^="ringkasan_kompetensi" i]')) break;
                }
                if (saveErr) {
                  return {
                    ok: false,
                    deletedIds,
                    failedDeletes,
                    editedIds,
                    failedEdits,
                    addedCount,
                    remainingAdds,
                    error: saveErr,
                    finalTps: readStaticTpRows(),
                  };
                }
              }
            }

            const finalTps = readStaticTpRows();
            return {
              ok: failedDeletes.length === 0 && failedEdits.length === 0,
              deletedIds,
              failedDeletes,
              editedIds,
              failedEdits,
              addedCount,
              remainingAdds,
              finalTps,
              pageUrl: window.location.href,
              error:
                failedDeletes[0]?.reason ||
                failedEdits[0]?.reason ||
                capturedAlerts[0] ||
                undefined,
            };
          } finally {
            window.confirm = origConfirm;
            window.alert = origAlert;
          }
        })();
      };

      const out = await runInShadowTab(
        payload.tabId,
        targetUrl,
        syncTpWebScript,
        [
          {
            subjectName: payload.subjectName || "",
            subjectCode: payload.subjectCode || "",
            dapodikCode: payload.dapodikCode || "",
            edits: payload.edits || [],
            adds: payload.adds || [],
            deletes: payload.deletes || [],
          },
        ],
        { useActiveTab: Boolean(payload.useActiveTab) }
      );
      if (!out) {
        return { ok: false, error: "Gagal menyinkronkan TP melalui form Tambah/Edit TP." };
      }
      return { ok: true, data: out };
    }

    if (action === "DIAGNOSE_ERAPOR_STRUCTURE") {
      const sourceTab = await assertValidTargetTab(payload.tabId);

      // 1. Kumpulkan seluruh link menu sidebar/navigasi pada tab aktif
      const collectMenuScript = () => {
        const origin = window.location.origin;
        const seen = new Set();
        const links = [];
        for (const el of Array.from(document.querySelectorAll("a[href], [onclick], [data-href], [data-url]"))) {
          const text = (el.textContent || el.getAttribute("title") || "").replace(/\s+/g, " ").trim();
          const href = el.getAttribute("href") || el.getAttribute("data-href") || el.getAttribute("data-url") || "";
          const onclick = (el.getAttribute("onclick") || "").replace(/\s+/g, " ").trim().slice(0, 140);
          let absUrl = "";
          let path = "";
          try {
            if (href && href !== "#" && !/^javascript:/i.test(href)) {
              const u = new URL(href, window.location.href);
              if (u.origin === origin) {
                absUrl = u.href;
                path = `${u.pathname}${u.search}`;
              }
            }
          } catch {
            // ignore
          }
          if (!absUrl && !onclick) continue;
          if (/logout|keluar|login|signout/i.test(`${text} ${path} ${onclick}`)) continue;
          if (/\.(png|jpg|jpeg|svg|css|js|ico)(\?|$)/i.test(path)) continue;
          const key = `${text}|${path}|${onclick}`;
          if (seen.has(key)) continue;
          seen.add(key);
          const parentMenu = (
            el.closest("li.treeview, li.nav-item.has-treeview, .nav-item, .sidebar-menu > li")?.querySelector("a, span")
              ?.textContent || ""
          )
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 60);
          links.push({
            text: text.slice(0, 80),
            path: path.slice(0, 160),
            absUrl,
            onclick,
            groupHint: parentMenu === text ? "" : parentMenu,
          });
          if (links.length >= 120) break;
        }
        return { origin, activeUrl: window.location.href, links };
      };

      // 2. Snapshot teknis struktur halaman (tanpa password / PII siswa)
      const snapshotStructureScript = (category, className, subjectName) => {
        return (async () => {
          const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
          const norm = (s) =>
            String(s || "")
              .toLowerCase()
              .replace(/[.,'`’‘-]+/g, "")
              .replace(/[^a-z0-9\s]/g, " ")
              .replace(/\s+/g, " ")
              .trim();

          const p = window.location.pathname.toLowerCase();
          const visiblePwd = Array.from(document.querySelectorAll('input[type="password"]:not([disabled])')).find(
            (el) => {
              const st = window.getComputedStyle(el);
              return st.display !== "none" && st.visibility !== "hidden" && el.offsetParent !== null;
            }
          );
          if (visiblePwd && (p.includes("login") || p.includes("auth"))) {
            return { category, url: window.location.href, title: document.title || "", sessionExpired: true, selects: [], tables: [], forms: [], actions: [], ajaxHints: [] };
          }

          await sleep(600);

          // Jika ada select kelas / mapel, coba pilih supaya tabel & form AJAX muncul
          const triggerSelect = (sel, opt) => {
            if (!sel || !opt || sel.value === opt.value) return false;
            Array.from(sel.options).forEach((o) => (o.selected = o === opt));
            sel.value = opt.value;
            sel.dispatchEvent(new Event("change", { bubbles: true }));
            try {
              const jq = window.jQuery || window.$;
              if (typeof jq === "function") jq(sel).val(opt.value).trigger("change");
            } catch {
              // ignore
            }
            return true;
          };

          if (className) {
            const clsNum = norm(className).replace(/\b(kelas|kls|rombel)\b/g, " ").trim();
            for (const sel of Array.from(document.querySelectorAll("select:not([disabled])"))) {
              const hint = `${sel.name} ${sel.id} ${sel.closest("div, td, .form-group")?.textContent || ""}`.toLowerCase();
              if (!/kelas|rombel|tingkat/.test(hint)) continue;
              const hit = Array.from(sel.options).find((o) => {
                if (!o.value) return false;
                const oc = norm(o.textContent).replace(/\b(kelas|kls|rombel)\b/g, " ").trim();
                return oc === clsNum || (clsNum && new RegExp(`(^|\\s)${clsNum.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([a-z]|\\s|$)`).test(oc));
              });
              if (hit && triggerSelect(sel, hit)) await sleep(900);
            }
          }
          if (subjectName) {
            const sn = norm(subjectName);
            for (const sel of Array.from(document.querySelectorAll("select:not([disabled])"))) {
              const hint = `${sel.name} ${sel.id} ${sel.closest("div, td, .form-group")?.textContent || ""}`.toLowerCase();
              if (/length|entries|kelas|rombel/.test(hint)) continue;
              const hit = Array.from(sel.options).find((o) => o.value && norm(o.textContent).includes(sn));
              if (hit && triggerSelect(sel, hit)) await sleep(1200);
            }
          } else if (category === "tp") {
            for (const sel of Array.from(document.querySelectorAll("select:not([disabled])"))) {
              const hint = `${sel.name} ${sel.id} ${sel.closest("div, td, .form-group")?.textContent || ""}`.toLowerCase();
              if (!/mapel|pelajaran/.test(hint) || sel.value) continue;
              const firstOpt = Array.from(sel.options).find((o) => Boolean(o.value));
              if (firstOpt && triggerSelect(sel, firstOpt)) await sleep(1200);
            }
          }

          const extractFlatHeaders = (t) => {
            const theadRows = Array.from(t.querySelectorAll("thead tr"));
            const firstTr = theadRows.length === 0 ? t.querySelector("tr") : null;
            const rowsToRead = theadRows.length > 0 ? theadRows : firstTr ? [firstTr] : [];
            if (rowsToRead.length === 0) return [];
            const grid = [];
            for (let r = 0; r < rowsToRead.length; r++) {
              grid[r] = grid[r] || [];
              let col = 0;
              for (const cell of Array.from(rowsToRead[r].querySelectorAll("th, td"))) {
                while (grid[r][col] !== undefined) col++;
                const rs = Math.max(1, parseInt(cell.getAttribute("rowspan") || "1", 10) || 1);
                const cs = Math.max(1, parseInt(cell.getAttribute("colspan") || "1", 10) || 1);
                const txt = (cell.textContent || "").replace(/\s+/g, " ").trim();
                for (let dr = 0; dr < rs; dr++) {
                  grid[r + dr] = grid[r + dr] || [];
                  for (let dc = 0; dc < cs; dc++) {
                    if (dr === 0 || !grid[r + dr][col + dc]) grid[r + dr][col + dc] = txt;
                  }
                }
                col += cs;
              }
            }
            const totalCols = Math.max(...grid.map((row) => row.length), 0);
            const out = [];
            for (let c = 0; c < totalCols; c++) {
              let leaf = "";
              for (let r = grid.length - 1; r >= 0; r--) {
                const v = (grid[r]?.[c] || "").trim();
                if (v) {
                  leaf = v;
                  break;
                }
              }
              out.push(leaf);
            }
            return out;
          };

          const selects = Array.from(document.querySelectorAll("select")).slice(0, 10).map((sel) => ({
            name: sel.getAttribute("name") || "",
            id: sel.getAttribute("id") || "",
            labelHint: (sel.closest("div, td, .form-group, label")?.textContent || "").replace(/\s+/g, " ").trim().slice(0, 80),
            optionCount: sel.options.length,
            selectedText: (sel.options[sel.selectedIndex]?.text || "").trim().slice(0, 60),
            sampleOptions: Array.from(sel.options).slice(0, 8).map((o) => ({
              value: (o.value || "").slice(0, 40),
              text: (o.textContent || "").replace(/\s+/g, " ").trim().slice(0, 60),
            })),
          }));

          const tables = Array.from(document.querySelectorAll("table")).slice(0, 5).map((t) => {
            const headers = extractFlatHeaders(t);
            const bodyRows = Array.from(t.querySelectorAll("tbody tr"));
            const firstRow = bodyRows[0] || Array.from(t.querySelectorAll("tr"))[1];
            const sampleRowCells = firstRow
              ? Array.from(firstRow.querySelectorAll("td, th")).slice(0, 20).map((cell, idx) => {
                  const controls = Array.from(cell.querySelectorAll("input, select, textarea, a, button"))
                    .slice(0, 5)
                    .map((ctrl) => ({
                      tag: ctrl.tagName.toLowerCase(),
                      type: ctrl.getAttribute("type") || "",
                      name: ctrl.getAttribute("name") || "",
                      id: ctrl.getAttribute("id") || "",
                      className: (ctrl.getAttribute("class") || "").slice(0, 60),
                      onclick: (ctrl.getAttribute("onclick") || "").replace(/\s+/g, " ").trim().slice(0, 120) || undefined,
                      placeholder: (ctrl.getAttribute("placeholder") || ctrl.getAttribute("title") || "").slice(0, 40),
                      optionsCount: ctrl.tagName === "SELECT" ? ctrl.options.length : undefined,
                    }));
                  const rawTxt = (cell.textContent || "").replace(/\s+/g, " ").trim();
                  return {
                    colIndex: idx,
                    header: headers[idx] || "",
                    hasText: rawTxt.length > 0,
                    controls,
                  };
                })
              : [];
            return { rowCount: bodyRows.length, headers, sampleRowCells };
          });

          const forms = Array.from(document.querySelectorAll("form")).slice(0, 8).map((f) => {
            let actionPath = "";
            try {
              const u = new URL(f.getAttribute("action") || window.location.href, window.location.href);
              actionPath = `${u.pathname}${u.search}`;
            } catch {
              actionPath = f.getAttribute("action") || "";
            }
            const fileInp = f.querySelector('input[type="file"]');
            const fields = Array.from(f.querySelectorAll("input, select, textarea"))
              .filter((el) => (el.getAttribute("type") || "").toLowerCase() !== "password")
              .slice(0, 25)
              .map((el) => ({
                tag: el.tagName.toLowerCase(),
                type: el.getAttribute("type") || "",
                name: el.getAttribute("name") || "",
                id: el.getAttribute("id") || "",
              }));
            const submitLabels = Array.from(f.querySelectorAll('button, input[type="submit"]'))
              .map((b) => (b.textContent || b.value || "").replace(/\s+/g, " ").trim())
              .filter(Boolean)
              .slice(0, 6);
            return {
              actionPath,
              method: (f.getAttribute("method") || "GET").toUpperCase(),
              enctype: f.getAttribute("enctype") || "",
              hasFileInput: Boolean(fileInp),
              fileFieldName: fileInp?.getAttribute("name") || "",
              fields,
              submitLabels,
            };
          });

          const contentRoot =
            document.querySelector(".page-content, .page-wrapper, .content-wrapper, main, #main, .content") ||
            document.body;
          const isChromeOrThemeAction = (el, text, hrefPath, onclick) =>
            Boolean(
              el.closest(
                ".sidebar-wrapper, .sidebar-menu, .main-sidebar, .metismenu, nav, header, .topbar, .switcher-wrapper, footer"
              )
            ) ||
            /logout|keluar|profil|ubah_thema|info_apperapor|temanya|warnaheader|warnaside|reset_thema/i.test(
              `${text} ${hrefPath} ${onclick}`
            );
          const actions = [];
          const seenAct = new Set();
          for (const el of Array.from(contentRoot.querySelectorAll("a[href], button, [onclick], [data-href], [data-url]"))) {
            const text = (el.textContent || el.getAttribute("title") || "").replace(/\s+/g, " ").trim().slice(0, 60);
            const href = el.getAttribute("href") || "";
            const onclick = (el.getAttribute("onclick") || "").replace(/\s+/g, " ").trim().slice(0, 140);
            const dataUrl = (el.getAttribute("data-href") || el.getAttribute("data-url") || "").slice(0, 140);
            let hrefPath = "";
            try {
              if (href && href !== "#" && !/^javascript:/i.test(href)) {
                const u = new URL(href, window.location.href);
                if (u.origin === window.location.origin) hrefPath = `${u.pathname}${u.search}`.slice(0, 140);
              }
            } catch {
              // ignore
            }
            if (!text && !onclick && !hrefPath && !dataUrl) continue;
            if (isChromeOrThemeAction(el, text, hrefPath, onclick)) continue;
            const k = `${text}|${hrefPath}|${onclick}|${dataUrl}`;
            if (seenAct.has(k)) continue;
            seenAct.add(k);
            actions.push({ tag: el.tagName.toLowerCase(), text, hrefPath, onclick, dataUrl });
            if (actions.length >= 40) break;
          }

          const ajaxHints = [];
          const seenHints = new Set();
          for (const sc of Array.from(document.querySelectorAll("script:not([src])"))) {
            const body = sc.textContent || "";
            if (!body || body.length > 80000) continue;
            const re = /(?:url\s*:\s*['"]|fetch\s*\(\s*['"]|axios\.[a-z]+\s*\(\s*['"]|\$\.(?:post|get|ajax)\s*\(\s*['"]|href\s*=\s*['"])([^'"\s<>]{2,120})['"]/gi;
            let m;
            while ((m = re.exec(body)) !== null) {
              const ep = m[1].trim();
              if (!seenHints.has(ep)) {
                seenHints.add(ep);
                ajaxHints.push(ep);
                if (ajaxHints.length >= 35) break;
              }
            }
            if (ajaxHints.length >= 35) break;
          }

          return {
            category,
            url: window.location.href,
            title: document.title || "",
            selects,
            tables,
            forms,
            actions,
            ajaxHints,
          };
        })();
      };

      const menuRes = await chrome.scripting.executeScript({
        target: { tabId: payload.tabId },
        func: collectMenuScript,
      });
      const menuData = menuRes?.[0]?.result;
      if (!menuData) {
        return { ok: false, error: "Gagal membaca daftar menu Tab E-Raport Dapodik." };
      }

      const activeSnapRes = await executeScriptInTab(
        payload.tabId,
        snapshotStructureScript,
        ["active_tab", payload.className || "", payload.subjectName || ""]
      ).catch(() => null);

      if (
        activeSnapRes?.sessionExpired ||
        (/\/login\b|\/auth\b/i.test(menuData.activeUrl || "") && menuData.links.length <= 5)
      ) {
        return {
          ok: false,
          error:
            "Tab E-Raport Dapodik masih berada di halaman login / sesi habis. Silakan login terlebih dahulu lalu klik Scan Ulang Tab.",
        };
      }

      const categoryMatchers = [
        ["import_nilai", /import.?nil|impor.?nil|import_nil_rapor|unggah.?nil/i],
        ["input_nilai", /input.?nil|input_nil_rapor|nilai_akhir|nilai.?sumatif|nilai.?rapor|\bpenilaian\b/i],
        ["deskripsi", /proses.?deskripsi|edit.?deskripsi|input.?deskripsi|lihat.?deskripsi|capaian.?kompetensi/i],
        ["import_ekskul", /import.?ekskul|impor.?ekskul|unggah.?ekskul/i],
        ["ekskul", /ekskul|ekstrakurikuler/i],
        ["absensi", /absen|kehadiran|ketidakhadiran|presensi/i],
        ["catatan", /input_catatan|catatan.?walas|catatan.?wali/i],
        ["tp", /tujuan.?pembelajaran|import.?tp|\btp\b/i],
      ];

      const sampleTargets = [];
      const usedUrls = new Set([menuData.activeUrl]);
      for (const [cat, re] of categoryMatchers) {
        for (const l of menuData.links) {
          if (!l.absUrl || usedUrls.has(l.absUrl)) continue;
          if (/cetak|leger|rekap|grafik|pdf/i.test(`${l.text} ${l.path}`) && !/import|input/i.test(`${l.text} ${l.path}`)) {
            continue;
          }
          if (cat === "input_nilai" && /ekskul|import/i.test(`${l.text} ${l.path}`)) continue;
          if (cat === "import_nilai" && /ekskul/i.test(`${l.text} ${l.path}`)) continue;
          if (re.test(`${l.text} ${l.path} ${l.groupHint}`)) {
            usedUrls.add(l.absUrl);
            sampleTargets.push({ category: cat, url: l.absUrl });
            break;
          }
        }
      }

      const pages = [];
      if (activeSnapRes) pages.push(activeSnapRes);

      if (sampleTargets.length > 0) {
        const tempTab = await chrome.tabs.create({
          url: sampleTargets[0].url,
          active: false,
          windowId: sourceTab.windowId,
          index: typeof sourceTab.index === "number" ? sourceTab.index + 1 : undefined,
        });
        if (tempTab?.id) {
          try {
            for (let i = 0; i < sampleTargets.length; i++) {
              const target = sampleTargets[i];
              if (i === 0) {
                await waitForTabLoad(tempTab.id, 12000);
              } else {
                await navigateTabAndWait(tempTab.id, target.url, 12000);
              }
              const snap = await executeScriptInTab(
                tempTab.id,
                snapshotStructureScript,
                [target.category, payload.className || "", payload.subjectName || ""]
              ).catch(() => null);
              if (snap) pages.push(snap);
            }
          } finally {
            await chrome.tabs.remove(tempTab.id).catch(() => {});
          }
        }
      }

      return {
        ok: true,
        data: {
          ok: true,
          extensionVersion: chrome.runtime.getManifest().version,
          scannedAt: new Date().toISOString(),
          origin: menuData.origin,
          activeUrl: menuData.activeUrl,
          totalMenuLinks: menuData.links.length,
          menuLinks: menuData.links.map(({ text, path, onclick, groupHint }) => ({
            text,
            path,
            onclick,
            groupHint,
          })),
          pages,
        },
      };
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
