export const REQUIRED_EXTENSION_VERSION = "0.2.3";
export const EXTENSION_DOWNLOAD_URL = `${import.meta.env.BASE_URL}extensions/wandrone-erapor-bridge.zip?v=${REQUIRED_EXTENSION_VERSION}`;
const RETURN_PAGE_STORAGE_KEY = "wandrone_return_page";

/**
 * Menyimpan halaman tujuan secara sementara di sessionStorage lalu memuat ulang tab
 * agar content script ekstensi langsung aktif dan user kembali ke halaman yang sama.
 */
export function reloadReturningToPage(pageId: string): void {
  try {
    sessionStorage.setItem(RETURN_PAGE_STORAGE_KEY, pageId);
  } catch {
    // Abaikan jika sessionStorage tidak tersedia
  }
  window.location.reload();
}

/**
 * Mengambil dan langsung menghapus penanda halaman kembali setelah refresh (1x pakai).
 */
export function consumeReturnPageAfterRefresh(): string | null {
  try {
    const val = sessionStorage.getItem(RETURN_PAGE_STORAGE_KEY);
    if (val) sessionStorage.removeItem(RETURN_PAGE_STORAGE_KEY);
    return val;
  } catch {
    return null;
  }
}

export type HostType = "localhost" | "radmin_vpn" | "lan" | "other";

export interface ExtensionStatus {
  installed: boolean;
  version?: string;
  name?: string;
}

export interface EraporRouteRef {
  label: string;
  url: string;
}

export interface EraporFormInfo {
  index: number;
  action: string;
  method: string;
  hasFileInput: boolean;
  fileFieldName: string;
  hiddenFields: Record<string, string>;
  contextText?: string;
  pageUrl?: string;
  needsModalSubmit?: boolean;
  triggerOnclick?: string;
}

export interface EraporExcelLink {
  text: string;
  href: string;
  absUrl: string;
}

export interface EraporTabInfo {
  tabId: number;
  windowId: number;
  favIconUrl: string;
  url: string;
  origin: string;
  pathname: string;
  title: string;
  hostType: HostType;
  latencyMs: number;
  loggedIn: boolean;
  looksLikeErapor: boolean;
  teacherName: string;
  schoolName: string;
  npsn?: string;
  yearLabel: string;
  semester: number | null;
  detectedRoutes: {
    siswa: EraporRouteRef | null;
    tp: EraporRouteRef | null;
    nilai: EraporRouteRef | null;
    deskripsi?: EraporRouteRef | null;
    ekskul: EraporRouteRef | null;
    absensi: EraporRouteRef | null;
    catatan?: EraporRouteRef | null;
    kenaikan?: EraporRouteRef | null;
    kokurikuler?: EraporRouteRef | null;
    profil?: EraporRouteRef | null;
  };
  candidateRoutes?: Record<string, string[]>;
  forms: EraporFormInfo[];
  excelLinks: EraporExcelLink[];
  primaryTableRows: number;
  activeSelectSummary: { name: string; selectedText: string; selectedValue: string }[];
}

export interface ActiveTableData {
  headers: string[];
  rows: string[][];
  pageUrl: string;
  pageTitle: string;
}

export interface TabFetchResult {
  ok: boolean;
  status: number;
  finalUrl: string;
  contentType: string;
  latencyMs: number;
  sessionExpired?: boolean;
  text?: string;
  base64?: string;
  error?: string;
}

export interface FormUploadResult {
  ok: boolean;
  status: number;
  finalUrl?: string;
  latencyMs?: number;
  sessionExpired?: boolean;
  bodySnippet?: string;
  error?: string;
}

export interface FillInputsResult {
  ok: boolean;
  filledCount: number;
  unmatched: string[];
  error?: string;
}

export interface EraporDiscoveredLink {
  text: string;
  href: string;
  absUrl: string;
  contextText: string;
}

export interface EraporDiscoveredForm extends EraporFormInfo {
  contextText?: string;
}

export interface EraporSelectControl {
  name: string;
  selectedValue: string;
  selectedText: string;
  options: { value: string; text: string }[];
}

export interface EraporDiscoveredPage {
  url: string;
  title: string;
  forms: EraporDiscoveredForm[];
  excelLinks: EraporDiscoveredLink[];
  subjectPageLinks: EraporDiscoveredLink[];
  selectControls?: EraporSelectControl[];
  tableHeaders: string[];
  tableRows: string[][];
}

export interface SubjectTpFetchResult {
  ok: boolean;
  finalUrl: string;
  title: string;
  detectedSubjectLabel: string;
  excelLinks: EraporDiscoveredLink[];
  forms: EraporDiscoveredForm[];
  tableHeaders: string[];
  tableRows: string[][];
  sessionExpired?: boolean;
  error?: string;
}

export interface EraporSiteMap {
  ok: boolean;
  origin: string;
  scannedAt: string;
  sessionExpired?: boolean;
  error?: string;
  routeUrls: {
    siswa: string | null;
    tp: string | null;
    nilai: string | null;
    deskripsi?: string | null;
    ekskul: string | null;
    absensi: string | null;
    catatan?: string | null;
    kenaikan?: string | null;
    kokurikuler?: string | null;
    profil?: string | null;
  };
  detectedSchoolName?: string;
  detectedNpsn?: string;
  candidateRoutes?: Record<string, string[]>;
  pages: {
    active?: EraporDiscoveredPage;
    siswa?: EraporDiscoveredPage;
    tp?: EraporDiscoveredPage;
    nilai?: EraporDiscoveredPage;
    ekskul?: EraporDiscoveredPage;
    absensi?: EraporDiscoveredPage;
    catatan?: EraporDiscoveredPage;
    kenaikan?: EraporDiscoveredPage;
    kokurikuler?: EraporDiscoveredPage;
  };
}

let reqSeq = 0;

function sendBridgeRequest<T>(
  action: string,
  payload: Record<string, unknown> = {},
  timeoutMs = 15000
): Promise<T> {
  return new Promise((resolve, reject) => {
    const requestId = `wandrone_req_${Date.now()}_${++reqSeq}`;
    let settled = false;

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      window.removeEventListener("message", onMessage);
      reject(new Error(`Timeout menunggu respons ekstensi (${action}).`));
    }, timeoutMs);

    function onMessage(event: MessageEvent) {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const msg = event.data;
      if (!msg || msg.source !== "WANDRONE_EXT" || msg.requestId !== requestId) return;
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      window.removeEventListener("message", onMessage);
      if (msg.ok) {
        resolve(msg.data as T);
      } else {
        reject(new Error(msg.error || `Gagal menjalankan ${action} pada ekstensi.`));
      }
    }

    window.addEventListener("message", onMessage);
    window.postMessage(
      {
        source: "WANDRONE_APP",
        requestId,
        action,
        payload,
      },
      window.location.origin
    );
  });
}

export async function pingExtension(timeoutMs = 1200): Promise<ExtensionStatus> {
  try {
    const res = await sendBridgeRequest<{ installed: boolean; version?: string; name?: string }>(
      "EXT_PING",
      {},
      timeoutMs
    );
    return {
      installed: Boolean(res?.installed),
      version: res?.version,
      name: res?.name,
    };
  } catch {
    return { installed: false };
  }
}

export function onExtensionReady(callback: (status: ExtensionStatus) => void): () => void {
  function handler(event: MessageEvent) {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const msg = event.data;
    if (msg?.source === "WANDRONE_EXT" && msg.type === "EXT_READY") {
      callback({
        installed: true,
        version: msg.version,
        name: msg.name,
      });
    }
  }
  window.addEventListener("message", handler);
  return () => window.removeEventListener("message", handler);
}

export function scanEraporTabs(): Promise<EraporTabInfo[]> {
  return sendBridgeRequest<EraporTabInfo[]>("SCAN_ERAPOR_TABS", {}, 18000);
}

export function inspectEraporTab(tabId: number): Promise<EraporTabInfo> {
  return sendBridgeRequest<EraporTabInfo>("INSPECT_TAB", { tabId }, 10000);
}

export function focusEraporTab(tabId: number): Promise<{ focused: boolean }> {
  return sendBridgeRequest<{ focused: boolean }>("FOCUS_TAB", { tabId }, 5000);
}

export function readActiveTable(
  tabId: number,
  preferredKind?:
    | "siswa"
    | "tp"
    | "nilai"
    | "ekskul"
    | "absensi"
    | "catatan"
    | "kenaikan"
    | "kokurikuler"
    | "profil"
): Promise<ActiveTableData> {
  return sendBridgeRequest<ActiveTableData>(
    "READ_ACTIVE_TABLE",
    { tabId, preferredKind },
    10000
  );
}

export function fetchTabResource(
  tabId: number,
  url: string,
  responseType: "text" | "base64" = "text"
): Promise<TabFetchResult> {
  return sendBridgeRequest<TabFetchResult>(
    "FETCH_TAB_RESOURCE",
    { tabId, url, responseType },
    25000
  );
}

export function submitFormUpload(
  tabId: number,
  params: {
    formAction: string;
    method?: string;
    fileFieldName?: string;
    fileName: string;
    mimeType?: string;
    fileBase64: string;
    extraFields?: Record<string, string>;
  }
): Promise<FormUploadResult> {
  return sendBridgeRequest<FormUploadResult>("SUBMIT_FORM_UPLOAD", { tabId, ...params }, 45000);
}

export function fillActivePageInputs(
  tabId: number,
  rows: {
    nisn?: string;
    name: string;
    score: number | null;
    tpOptimalFlags?: boolean[];
    tpNeedsHelpFlags?: boolean[];
    tpUuids?: string[];
    highestDescription?: string;
    lowestDescription?: string;
    finalDescription?: string;
  }[]
): Promise<FillInputsResult> {
  return sendBridgeRequest<FillInputsResult>(
    "FILL_ACTIVE_PAGE_INPUTS",
    { tabId, rows },
    25000
  );
}

export function discoverEraporSiteMap(tabId: number): Promise<EraporSiteMap> {
  return sendBridgeRequest<EraporSiteMap>("DISCOVER_ERAPOR_MAP", { tabId }, 45000);
}

export function fetchEraporTpForSubject(
  tabId: number,
  params: {
    tpUrl?: string | null;
    subjectName: string;
    subjectCode: string;
    dapodikCode?: string;
    className?: string;
  }
): Promise<SubjectTpFetchResult> {
  return sendBridgeRequest<SubjectTpFetchResult>(
    "FETCH_TP_FOR_SUBJECT",
    { tabId, ...params },
    25000
  );
}

export interface AttendanceSyncRowPayload {
  nisn?: string;
  name: string;
  sick?: number;
  permission?: number;
  absent?: number;
  note?: string;
  promotion?: string;
}

export function fillAttendancePage(
  tabId: number,
  rows: AttendanceSyncRowPayload[]
): Promise<{ ok: boolean; filledCount: number; error?: string }> {
  return sendBridgeRequest("FILL_ATTENDANCE_PAGE", { tabId, rows }, 15000);
}

export function submitAttendanceForm(
  tabId: number,
  pageUrl: string,
  rows: AttendanceSyncRowPayload[]
): Promise<{
  ok: boolean;
  filledCount?: number;
  needsActiveTabFill?: boolean;
  sessionExpired?: boolean;
  error?: string;
}> {
  return sendBridgeRequest("SUBMIT_ATTENDANCE_FORM", { tabId, pageUrl, rows }, 25000);
}

export interface ShadowNilaiWebRow {
  rowIndex: number;
  name: string;
  nisnRaw: string;
  score: number | null;
  tpOptimalChecked: boolean[];
  tpNeedsHelpChecked: boolean[];
  highestDescription?: string;
  lowestDescription?: string;
  description?: string;
}

export interface ShadowTpWebRow {
  rowIndex: number;
  idKomp: string;
  tingkat: string;
  fase: string;
  semester?: number;
  text: string;
  status: string;
}

export interface ShadowExtractResult {
  ok: boolean;
  sessionExpired?: boolean;
  error?: string;
  pageUrl?: string;
  pageTitle?: string;
  classSelected?: boolean;
  subjectSelected?: boolean;
  visitedUrls?: string[];
  headers: string[];
  rows: string[][];
  nilaiWebRows?: ShadowNilaiWebRow[];
  nilaiWebTpHeaders?: string[];
  nilaiWebTpUuids?: string[];
  tpWebRows?: ShadowTpWebRow[];
  excelLinks: (EraporExcelLink & { contextText?: string })[];
  forms: (EraporFormInfo & { contextText?: string })[];
  activeSelectSummary?: { name: string; selectedText: string; selectedValue: string }[];
}

export function collectCandidateRouteUrls(
  kind: "siswa" | "tp" | "nilai" | "deskripsi" | "ekskul" | "absensi" | "kenaikan" | "kokurikuler",
  tabInfo?: EraporTabInfo | null,
  siteMap?: EraporSiteMap | null
): string[] {
  const urls: string[] = [];
  const push = (u?: string | null) => {
    if (!u || typeof u !== "string") return;
    if (!urls.includes(u)) urls.push(u);
  };
  const mapCands = siteMap?.candidateRoutes?.[kind];
  if (Array.isArray(mapCands)) mapCands.forEach((u) => push(u));
  const tabCands = tabInfo?.candidateRoutes?.[kind];
  if (Array.isArray(tabCands)) tabCands.forEach((u) => push(u));
  push(siteMap?.routeUrls?.[kind]);
  push(tabInfo?.detectedRoutes?.[kind]?.url);
  if (kind === "absensi") {
    const catMap = siteMap?.candidateRoutes?.catatan;
    if (Array.isArray(catMap)) catMap.forEach((u) => push(u));
    const catTab = tabInfo?.candidateRoutes?.catatan;
    if (Array.isArray(catTab)) catTab.forEach((u) => push(u));
    push(siteMap?.routeUrls?.catatan);
    push(tabInfo?.detectedRoutes?.catatan?.url);
  }
  return urls.slice(0, 6);
}

export function shadowSyncExtract(params: {
  tabId: number;
  targetUrl?: string;
  candidateUrls?: string[];
  stopCriteria?: "rows" | "excel" | "form" | "excel_or_form" | "web_or_excel" | "nilai_web" | "any";
  preferredKind?: "siswa" | "tp" | "nilai" | "ekskul" | "absensi" | "kokurikuler";
  className?: string;
  subjectName?: string;
  subjectCode?: string;
  dapodikCode?: string;
  useActiveTab?: boolean;
}): Promise<ShadowExtractResult> {
  return sendBridgeRequest<ShadowExtractResult>("SHADOW_SYNC_EXTRACT", params, 75000);
}

export interface KokurikulerPulledRow {
  studentName: string;
  nisn: string;
  nis: string;
  level: "SB" | "BSH" | "SAB" | "";
  rawCode?: string;
  rawLabel?: string;
}

export interface KokurikulerPulledDimension {
  id: string;
  name: string;
  subdimension: string;
  rows: KokurikulerPulledRow[];
}

export interface KokurikulerPulledActivity {
  id: string;
  name: string;
  dimensions: KokurikulerPulledDimension[];
}

export interface ShadowPullKokurikulerResult {
  ok: boolean;
  sessionExpired?: boolean;
  className?: string;
  idrombel?: string;
  activities: KokurikulerPulledActivity[];
  descriptionsByNisn?: Record<string, string>;
  error?: string;
}

export function shadowPullKokurikuler(params: {
  tabId: number;
  targetUrl?: string;
  deskripsiUrl?: string;
  className?: string;
}): Promise<ShadowPullKokurikulerResult> {
  return sendBridgeRequest<ShadowPullKokurikulerResult>("SHADOW_PULL_KOKURIKULER", params, 110000);
}

export function shadowSubmitKokurikuler(params: {
  tabId: number;
  pageUrl: string;
  className?: string;
  deskripsiUrl?: string;
  activities: {
    id: string;
    name: string;
    dimensions: {
      id: string;
      name: string;
      rows: { studentName: string; nisn?: string; level: string }[];
    }[];
  }[];
  descriptions?: { studentName: string; nisn?: string; description: string }[];
  useActiveTab?: boolean;
}): Promise<{
  ok: boolean;
  savedCount?: number;
  descriptionCount?: number;
  failedDims?: string[];
  sessionExpired?: boolean;
  error?: string;
}> {
  return sendBridgeRequest("SHADOW_SUBMIT_KOKURIKULER", params, 120000);
}

export function shadowSubmitEkskulWeb(params: {
  tabId: number;
  pageUrl: string;
  className?: string;
  rows: {
    studentName: string;
    nisn?: string;
    ekskulName: string;
    predicate: string;
    description?: string;
  }[];
  useActiveTab?: boolean;
}): Promise<{
  ok: boolean;
  filledCount?: number;
  unmatchedStudents?: string[];
  submitted?: boolean;
  sessionExpired?: boolean;
  error?: string;
}> {
  return sendBridgeRequest("SHADOW_SUBMIT_EKSKUL_WEB", params, 90000);
}

export function shadowSubmitKenaikan(params: {
  tabId: number;
  pageUrl: string;
  rows: AttendanceSyncRowPayload[];
  className?: string;
  useActiveTab?: boolean;
}): Promise<{
  ok: boolean;
  filledCount?: number;
  unmatchedStudents?: string[];
  submitted?: boolean;
  sessionExpired?: boolean;
  error?: string;
}> {
  return sendBridgeRequest("SHADOW_SUBMIT_KENAIKAN", params, 60000);
}

export function shadowBatchExtractNilai(params: {
  tabId: number;
  pageUrl: string;
  preferredKind?: "nilai" | "tp";
  stopCriteria?: "web_or_excel" | "rows" | "any";
  className?: string;
  subjects: { id: string; name: string; code?: string; dapodikCode?: string }[];
  useActiveTab?: boolean;
}): Promise<{
  ok: boolean;
  sessionExpired?: boolean;
  error?: string;
  items: { subjectId: string; result: ShadowExtractResult }[];
}> {
  return sendBridgeRequest("SHADOW_BATCH_EXTRACT_NILAI", params, 180000);
}

export interface EraporHealthStatus {
  ok: boolean;
  online: boolean;
  httpStatus?: number;
  loggedIn: boolean;
  latencyMs: number;
  version?: string;
  origin?: string;
  hostType?: HostType;
  error?: string;
}

export function checkEraporHealth(tabId: number): Promise<EraporHealthStatus> {
  return sendBridgeRequest<EraporHealthStatus>("CHECK_ERAPOR_HEALTH", { tabId }, 15000);
}

export interface ShadowNilaiWebSubmitRow {
  nisn?: string;
  name: string;
  score: number;
  predicate?: string;
  predicateLabel?: string;
  tpOptimalFlags: boolean[];
  tpNeedsHelpFlags: boolean[];
  tpUuids?: string[];
  highestDescription?: string;
  lowestDescription?: string;
  finalDescription?: string;
  isManualDescription?: boolean;
}

export function shadowSubmitNilaiWeb(params: {
  tabId: number;
  pageUrl: string;
  rows: ShadowNilaiWebSubmitRow[];
  className?: string;
  subjectName?: string;
  subjectCode?: string;
  dapodikCode?: string;
  includeDescription?: boolean;
  deskripsiCandidateUrls?: string[];
  useActiveTab?: boolean;
}): Promise<{
  ok: boolean;
  filledCount?: number;
  unmatchedStudents?: string[];
  descriptionFilledCount?: number;
  descriptionMode?: "inline" | "edit_page" | "auto_via_tr";
  submitted?: boolean;
  sessionExpired?: boolean;
  pageUrl?: string;
  error?: string;
}> {
  return sendBridgeRequest("SHADOW_SUBMIT_NILAI_WEB", params, 95000);
}

export interface ShadowTpEditItem {
  idKomp: string;
  expectedBeforeText?: string;
  tingkat?: string;
  fase?: string;
  semester?: number;
  newText?: string;
  status?: "1" | "2";
}

export interface ShadowTpAddItem {
  tingkat?: string;
  fase?: string;
  semester?: number;
  description: string;
  status?: "1" | "2";
}

export interface ShadowTpDeleteItem {
  idKomp: string;
  expectedText?: string;
}

export interface ShadowTpWebSyncResult {
  ok: boolean;
  sessionExpired?: boolean;
  error?: string;
  pageUrl?: string;
  deletedIds?: string[];
  failedDeletes?: { idKomp: string; reason: string }[];
  editedIds?: string[];
  failedEdits?: { idKomp: string; reason: string }[];
  addedCount?: number;
  remainingAdds?: ShadowTpAddItem[];
  finalTps?: {
    idKomp: string;
    tingkat: string;
    fase: string;
    semester?: number;
    text: string;
    status: string;
  }[];
}

export function shadowSyncTpWeb(params: {
  tabId: number;
  pageUrl: string;
  subjectName?: string;
  subjectCode?: string;
  dapodikCode?: string;
  edits?: ShadowTpEditItem[];
  adds?: ShadowTpAddItem[];
  deletes?: ShadowTpDeleteItem[];
  useActiveTab?: boolean;
}): Promise<ShadowTpWebSyncResult> {
  return sendBridgeRequest<ShadowTpWebSyncResult>("SHADOW_SYNC_TP_WEB", params, 75000);
}

export function shadowSubmitFileUpload(params: {
  tabId: number;
  pageUrl: string;
  preferredKind: "tp" | "nilai" | "ekskul";
  className?: string;
  subjectName?: string;
  subjectCode?: string;
  dapodikCode?: string;
  triggerOnclick?: string;
  fileFieldName?: string;
  fileName: string;
  mimeType?: string;
  fileBase64: string;
  useActiveTab?: boolean;
}): Promise<FormUploadResult> {
  return sendBridgeRequest<FormUploadResult>("SHADOW_SUBMIT_FILE_UPLOAD", params, 60000);
}

export interface EraporDiagnosticPageSnapshot {
  category: string;
  url: string;
  title: string;
  sessionExpired?: boolean;
  selects: {
    name: string;
    id: string;
    labelHint: string;
    optionCount: number;
    selectedText: string;
    sampleOptions: { value: string; text: string }[];
  }[];
  tables: {
    rowCount: number;
    headers: string[];
    sampleRowCells: {
      colIndex: number;
      header: string;
      hasText: boolean;
      controls: {
        tag: string;
        type: string;
        name: string;
        id: string;
        className: string;
        onclick?: string;
        placeholder?: string;
        optionsCount?: number;
      }[];
    }[];
  }[];
  forms: {
    actionPath: string;
    method: string;
    enctype: string;
    hasFileInput: boolean;
    fileFieldName: string;
    fields: { tag: string; type: string; name: string; id: string }[];
    submitLabels: string[];
  }[];
  actions: {
    tag: string;
    text: string;
    hrefPath: string;
    onclick: string;
    dataUrl: string;
  }[];
  ajaxHints: string[];
}

export interface EraporStructureDiagnostics {
  ok: boolean;
  error?: string;
  extensionVersion: string;
  scannedAt: string;
  origin: string;
  activeUrl: string;
  totalMenuLinks: number;
  menuLinks: { text: string; path: string; onclick: string; groupHint: string }[];
  pages: EraporDiagnosticPageSnapshot[];
}

export function diagnoseEraporStructure(
  tabId: number,
  options?: { className?: string; subjectName?: string }
): Promise<EraporStructureDiagnostics> {
  return sendBridgeRequest<EraporStructureDiagnostics>(
    "DIAGNOSE_ERAPOR_STRUCTURE",
    { tabId, className: options?.className || "", subjectName: options?.subjectName || "" },
    100000
  );
}

export function shadowSubmitAttendance(params: {
  tabId: number;
  pageUrl: string;
  rows: AttendanceSyncRowPayload[];
  className?: string;
  useActiveTab?: boolean;
}): Promise<{
  ok: boolean;
  filledCount?: number;
  unmatchedStudents?: string[];
  submitted?: boolean;
  needsActiveTabFill?: boolean;
  sessionExpired?: boolean;
  error?: string;
}> {
  return sendBridgeRequest("SHADOW_SUBMIT_ATTENDANCE", params, 65000);
}

export interface SiswaKelengkapanFields {
  nm_siswa?: string;
  alamat_siswa: string;
  status_dalam_kel: string;
  anak_ke: string;
  sekolah_asal: string;
  diterima_kelas: string;
  alamat_ortu: string;
  telepon_ortu: string;
  alamat_wali: string;
  telepon_wali: string;
}

export interface ShadowSiswaKelengkapanRow {
  pesertaDidikId: string;
  no: number;
  name: string;
  nis: string;
  nisn: string;
  rombel: string;
  current: SiswaKelengkapanFields;
}

export interface ShadowSiswaKelengkapanExtractResult {
  ok: boolean;
  sessionExpired?: boolean;
  error?: string;
  pageUrl?: string;
  rows: ShadowSiswaKelengkapanRow[];
  failedItems?: { pesertaDidikId?: string; name: string; reason: string }[];
}

export interface ShadowSiswaKelengkapanSubmitRow {
  pesertaDidikId: string;
  nisn?: string;
  name: string;
  fields: Partial<SiswaKelengkapanFields>;
}

export interface ShadowSiswaKelengkapanSubmitResult {
  ok: boolean;
  sessionExpired?: boolean;
  error?: string;
  pageUrl?: string;
  updatedCount: number;
  updatedIds?: string[];
  failedItems?: { pesertaDidikId?: string; name: string; reason: string }[];
}

export function shadowExtractSiswaKelengkapan(params: {
  tabId: number;
  pageUrl: string;
  className?: string;
  useActiveTab?: boolean;
}): Promise<ShadowSiswaKelengkapanExtractResult> {
  return sendBridgeRequest<ShadowSiswaKelengkapanExtractResult>(
    "SHADOW_EXTRACT_SISWA_KELENGKAPAN",
    params,
    90000
  );
}

export function shadowSubmitSiswaKelengkapan(params: {
  tabId: number;
  pageUrl: string;
  rows: ShadowSiswaKelengkapanSubmitRow[];
  useActiveTab?: boolean;
}): Promise<ShadowSiswaKelengkapanSubmitResult> {
  return sendBridgeRequest<ShadowSiswaKelengkapanSubmitResult>(
    "SHADOW_SUBMIT_SISWA_KELENGKAPAN",
    params,
    180000
  );
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function formatHostTypeLabel(hostType: HostType): string {
  if (hostType === "localhost") return "Localhost";
  if (hostType === "radmin_vpn") return "Radmin VPN (26.x)";
  if (hostType === "lan") return "Jaringan LAN";
  return "Host Lain";
}
