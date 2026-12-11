const DB_NAME = "eraport_wandrone_template_cache_v1";
const DB_VERSION = 1;
const STORE_NAME = "class_templates";

export interface CachedTpTemplateItem {
  name: string;
  buffer: ArrayBuffer;
  updatedAt: number;
}

export interface CachedNilaiTemplateItem {
  id: string;
  fileName: string;
  buffer: ArrayBuffer;
  matchedSubjectId: string;
  updatedAt: number;
}

export interface CachedEkskulTemplateItem {
  fileName: string;
  buffer: ArrayBuffer;
  overwriteMode: "fill_empty" | "overwrite_all";
  updatedAt: number;
}

export interface CachedKokurikulerTemplateItem {
  id: string;
  fileName: string;
  buffer: ArrayBuffer;
  selectedProjectId: string;
  overwriteMode: "fill_empty" | "overwrite_all";
  updatedAt: number;
}

export interface CachedClassExportTemplates {
  scopeKey: string;
  tpTemplates: Record<string, CachedTpTemplateItem>;
  nilaiTemplates: CachedNilaiTemplateItem[];
  ekskulTemplate: CachedEkskulTemplateItem | null;
  kokurikulerTemplates?: CachedKokurikulerTemplateItem[];
  updatedAt: number;
}

function buildScopeKey(academicYearId: string, classId: string): string {
  return `${academicYearId}::${classId}`;
}

function openTemplateDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "scopeKey" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readScopeRecord(
  academicYearId: string,
  classId: string
): Promise<CachedClassExportTemplates | null> {
  if (!academicYearId || !classId) return null;
  const db = await openTemplateDb();
  if (!db) return null;
  const scopeKey = buildScopeKey(academicYearId, classId);
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(scopeKey);
      req.onsuccess = () => {
        const res = req.result as CachedClassExportTemplates | undefined;
        resolve(res ?? null);
      };
      req.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
      tx.onabort = () => db.close();
    } catch {
      db.close();
      resolve(null);
    }
  });
}

async function writeScopeRecord(
  academicYearId: string,
  classId: string,
  updater: (prev: CachedClassExportTemplates) => CachedClassExportTemplates
): Promise<void> {
  if (!academicYearId || !classId) return;
  const existing = (await readScopeRecord(academicYearId, classId)) ?? {
    scopeKey: buildScopeKey(academicYearId, classId),
    tpTemplates: {},
    nilaiTemplates: [],
    ekskulTemplate: null,
    updatedAt: Date.now(),
  };
  const next = updater(existing);
  const db = await openTemplateDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.put({
        ...next,
        scopeKey: buildScopeKey(academicYearId, classId),
        updatedAt: Date.now(),
      });
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function loadCachedExportTemplates(
  academicYearId: string,
  classId: string
): Promise<CachedClassExportTemplates | null> {
  return readScopeRecord(academicYearId, classId);
}

export async function saveCachedTpTemplates(
  academicYearId: string,
  classId: string,
  tpTemplates: Record<string, { name: string; buffer: ArrayBuffer }>
): Promise<void> {
  const mapped: Record<string, CachedTpTemplateItem> = {};
  const now = Date.now();
  for (const [subId, item] of Object.entries(tpTemplates)) {
    mapped[subId] = {
      name: item.name,
      buffer: item.buffer.slice(0),
      updatedAt: now,
    };
  }
  await writeScopeRecord(academicYearId, classId, (prev) => ({
    ...prev,
    tpTemplates: mapped,
  }));
}

export async function saveCachedNilaiTemplates(
  academicYearId: string,
  classId: string,
  items: {
    id: string;
    fileName: string;
    buffer: ArrayBuffer;
    matchedSubjectId: string;
  }[]
): Promise<void> {
  const now = Date.now();
  await writeScopeRecord(academicYearId, classId, (prev) => ({
    ...prev,
    nilaiTemplates: items.map((it) => ({
      id: it.id,
      fileName: it.fileName,
      buffer: it.buffer.slice(0),
      matchedSubjectId: it.matchedSubjectId,
      updatedAt: now,
    })),
  }));
}

export async function saveCachedEkskulTemplate(
  academicYearId: string,
  classId: string,
  ekskulTemplate: {
    fileName: string;
    buffer: ArrayBuffer;
    overwriteMode: "fill_empty" | "overwrite_all";
  } | null
): Promise<void> {
  await writeScopeRecord(academicYearId, classId, (prev) => ({
    ...prev,
    ekskulTemplate: ekskulTemplate
      ? {
          fileName: ekskulTemplate.fileName,
          buffer: ekskulTemplate.buffer.slice(0),
          overwriteMode: ekskulTemplate.overwriteMode,
          updatedAt: Date.now(),
        }
      : null,
  }));
}

export async function saveCachedKokurikulerTemplates(
  academicYearId: string,
  classId: string,
  items: {
    id: string;
    fileName: string;
    buffer: ArrayBuffer;
    selectedProjectId: string;
    overwriteMode: "fill_empty" | "overwrite_all";
  }[]
): Promise<void> {
  const now = Date.now();
  await writeScopeRecord(academicYearId, classId, (prev) => ({
    ...prev,
    kokurikulerTemplates: items.map((it) => ({
      id: it.id,
      fileName: it.fileName,
      buffer: it.buffer.slice(0),
      selectedProjectId: it.selectedProjectId,
      overwriteMode: it.overwriteMode,
      updatedAt: now,
    })),
  }));
}
