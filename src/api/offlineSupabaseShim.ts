import type { SupabaseClient } from "@supabase/supabase-js";

const OFFLINE_USER_STORAGE_KEY = "wandrone_offline_selected_account";

export interface OfflineAccountEntry {
  school_id: string;
  school_name: string;
  education_level_code: string;
  user_id: string;
  email: string;
  username: string;
  full_name: string;
  nip: string | null;
  role: string;
}

export interface OfflineStatusInfo {
  available: boolean;
  file_name?: string;
  exported_at?: string;
  app_version?: string;
  schema_version?: number;
  accounts?: OfflineAccountEntry[];
  message?: string;
}

type TableRow = Record<string, unknown>;
type OfflineTables = Record<string, TableRow[]>;

interface LoadedBundle {
  schoolId: string;
  meta: {
    file_name: string;
    exported_at: string;
    app_version: string;
    schema_version: number;
  };
  tables: OfflineTables;
}

let cachedStatus: OfflineStatusInfo | null = null;
let cachedBundle: LoadedBundle | null = null;

function getOfflineApiBase(): string {
  const w = window as unknown as { __ERAPORT_OFFLINE_API__?: string };
  return w.__ERAPORT_OFFLINE_API__ || "/api/offline";
}

export async function fetchOfflineStatus(force = false): Promise<OfflineStatusInfo> {
  if (!force && cachedStatus) return cachedStatus;
  const res = await fetch(`${getOfflineApiBase()}/status`);
  if (!res.ok) {
    throw new Error("Gagal menghubungi E-Raport WanDrone APP Database Backup Server lokal.");
  }
  const data = (await res.json()) as OfflineStatusInfo;
  cachedStatus = data;
  return data;
}

export function getOfflineActiveMeta(): { file_name: string; exported_at: string } | null {
  if (cachedBundle?.meta) return cachedBundle.meta;
  if (cachedStatus?.available && cachedStatus.file_name) {
    return {
      file_name: cachedStatus.file_name,
      exported_at: cachedStatus.exported_at || "",
    };
  }
  return null;
}

function getStoredOfflineAccount(): OfflineAccountEntry | null {
  try {
    const raw = sessionStorage.getItem(OFFLINE_USER_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as OfflineAccountEntry) : null;
  } catch {
    return null;
  }
}

export function setStoredOfflineAccount(acc: OfflineAccountEntry | null): void {
  try {
    if (!acc) sessionStorage.removeItem(OFFLINE_USER_STORAGE_KEY);
    else sessionStorage.setItem(OFFLINE_USER_STORAGE_KEY, JSON.stringify(acc));
  } catch {
    // Abaikan jika sessionStorage tidak tersedia
  }
}

async function ensureBundleLoaded(schoolId: string): Promise<OfflineTables> {
  if (cachedBundle && cachedBundle.schoolId === schoolId) {
    return cachedBundle.tables;
  }
  const res = await fetch(
    `${getOfflineApiBase()}/bundle?school_id=${encodeURIComponent(schoolId)}`
  );
  const data = await res.json();
  if (!res.ok || data.error) {
    throw new Error(data.error || "Gagal memuat data backup offline.");
  }
  cachedBundle = {
    schoolId,
    meta: data.meta,
    tables: data.tables || {},
  };
  return cachedBundle.tables;
}

function findRelationRow(
  tables: OfflineTables,
  relTable: string,
  sourceRow: TableRow
): unknown {
  const rows = tables[relTable] || [];
  const fkMap: Record<string, { local: string; remote: string; many?: boolean }> = {
    schools: { local: "school_id", remote: "id" },
    students: { local: "student_id", remote: "id" },
    subjects: { local: "subject_id", remote: "id" },
    grade_levels: { local: "grade_level_id", remote: "id" },
    regulation_versions: { local: "regulation_version_id", remote: "id" },
    capaian_pembelajaran: { local: "cp_id", remote: "id" },
    class_groups: { local: "class_group_id", remote: "id" },
    tujuan_pembelajaran: { local: "tp_id", remote: "id" },
    extracurriculars: { local: "extracurricular_id", remote: "id" },
    student_enrollments: { local: "student_enrollment_id", remote: "id" },
    p5_dimensions: { local: "p5_dimension_id", remote: "id" },
    p5_project_targets: { local: "id", remote: "p5_project_id", many: true },
  };
  const cfg = fkMap[relTable];
  if (!cfg) return null;
  const val = sourceRow[cfg.local];
  if (val === undefined || val === null) return cfg.many ? [] : null;
  if (cfg.many) {
    return rows.filter((r) => String(r[cfg.remote] ?? "") === String(val));
  }
  return rows.find((r) => String(r[cfg.remote] ?? "") === String(val)) || null;
}

function splitTopLevelSelect(expr: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of expr) {
    if (ch === "(") depth += 1;
    else if (ch === ")") depth = Math.max(0, depth - 1);
    if (ch === "," && depth === 0) {
      if (current.trim()) parts.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function projectRow(
  tables: OfflineTables,
  row: TableRow,
  selectExpr?: string
): TableRow {
  if (!selectExpr || selectExpr.trim() === "*") {
    return { ...row };
  }
  const tokens = splitTopLevelSelect(selectExpr);
  let out: TableRow = {};
  for (const tok of tokens) {
    if (tok === "*") {
      out = { ...out, ...row };
      continue;
    }
    const relMatch = tok.match(/^([a-zA-Z0-9_]+)\s*\((.*)\)$/);
    if (relMatch) {
      const relName = relMatch[1];
      const innerExpr = relMatch[2].trim();
      const target = findRelationRow(tables, relName, row);
      if (Array.isArray(target)) {
        out[relName] = target.map((item) => projectRow(tables, item, innerExpr));
      } else if (target && typeof target === "object") {
        out[relName] = projectRow(tables, target as TableRow, innerExpr);
      } else {
        out[relName] = null;
      }
      continue;
    }
    out[tok] = row[tok];
  }
  return out;
}

class OfflineQueryBuilder {
  private table: string;
  private getTables: () => Promise<OfflineTables>;
  private op: "select" | "insert" | "upsert" | "update" | "delete" = "select";
  private selectExpr = "*";
  private selectOpts: { count?: string; head?: boolean } = {};
  private filters: Array<(row: TableRow) => boolean> = [];
  private orders: Array<{ col: string; asc: boolean }> = [];
  private limitVal: number | null = null;
  private rangeVal: [number, number] | null = null;
  private singleMode: "none" | "single" | "maybeSingle" = "none";
  private payload: unknown = null;

  constructor(table: string, getTables: () => Promise<OfflineTables>) {
    this.table = table;
    this.getTables = getTables;
  }

  select(expr = "*", opts: { count?: string; head?: boolean } = {}) {
    this.selectExpr = expr;
    this.selectOpts = opts || {};
    return this;
  }

  insert(rows: unknown) {
    this.op = "insert";
    this.payload = rows;
    return this;
  }

  upsert(rows: unknown) {
    this.op = "upsert";
    this.payload = rows;
    return this;
  }

  update(patch: unknown) {
    this.op = "update";
    this.payload = patch;
    return this;
  }

  delete() {
    this.op = "delete";
    return this;
  }

  eq(col: string, val: unknown) {
    this.filters.push((r) => r[col] === val);
    return this;
  }

  neq(col: string, val: unknown) {
    this.filters.push((r) => r[col] !== val);
    return this;
  }

  ilike(col: string, pattern: string) {
    const clean = pattern.replace(/%/g, "").toLowerCase();
    this.filters.push((r) => String(r[col] ?? "").toLowerCase().includes(clean));
    return this;
  }

  in(col: string, vals: unknown[]) {
    const set = new Set(vals);
    this.filters.push((r) => set.has(r[col]));
    return this;
  }

  is(col: string, val: unknown) {
    this.filters.push((r) => (val === null ? r[col] === null || r[col] === undefined : r[col] === val));
    return this;
  }

  not(col: string, op: string, val: unknown) {
    if (op === "is" && val === null) {
      this.filters.push((r) => r[col] !== null && r[col] !== undefined);
    }
    return this;
  }

  or(expr: string) {
    const parts = expr.split(",").map((s) => s.trim());
    this.filters.push((r) =>
      parts.some((p) => {
        const mNull = p.match(/^([a-zA-Z0-9_]+)\.is\.null$/);
        if (mNull) return r[mNull[1]] === null || r[mNull[1]] === undefined;
        const mEq = p.match(/^([a-zA-Z0-9_]+)\.eq\.(.+)$/);
        if (mEq) return String(r[mEq[1]] ?? "") === mEq[2];
        return true;
      })
    );
    return this;
  }

  order(col: string, opts?: { ascending?: boolean }) {
    this.orders.push({ col, asc: opts?.ascending !== false });
    return this;
  }

  limit(n: number) {
    this.limitVal = n;
    return this;
  }

  range(from: number, to: number) {
    this.rangeVal = [from, to];
    return this;
  }

  single() {
    this.singleMode = "single";
    return this;
  }

  maybeSingle() {
    this.singleMode = "maybeSingle";
    return this;
  }

  private async execute(): Promise<{ data: unknown; error: { message: string } | null; count?: number }> {
    const tables = await this.getTables();
    const list = tables[this.table] || [];

    if (this.op === "insert" || this.op === "upsert") {
      const items = Array.isArray(this.payload) ? this.payload : [this.payload];
      const added: TableRow[] = [];
      for (const raw of items) {
        const obj = { ...(raw as TableRow) };
        if (!obj.id) obj.id = crypto.randomUUID();
        const existingIdx = list.findIndex((r) => r.id && r.id === obj.id);
        if (existingIdx >= 0) {
          list[existingIdx] = { ...list[existingIdx], ...obj };
          added.push(list[existingIdx]);
        } else {
          list.push(obj);
          added.push(obj);
        }
      }
      tables[this.table] = list;
      const projected = added.map((r) => projectRow(tables, r, this.selectExpr));
      if (this.singleMode !== "none") {
        return { data: projected[0] ?? null, error: null };
      }
      return { data: projected, error: null };
    }

    if (this.op === "update") {
      const patch = (this.payload || {}) as TableRow;
      const matched: TableRow[] = [];
      for (let i = 0; i < list.length; i++) {
        if (this.filters.every((fn) => fn(list[i]))) {
          list[i] = { ...list[i], ...patch };
          matched.push(list[i]);
        }
      }
      const projected = matched.map((r) => projectRow(tables, r, this.selectExpr));
      if (this.singleMode !== "none") {
        return { data: projected[0] ?? null, error: null };
      }
      return { data: projected, error: null };
    }

    if (this.op === "delete") {
      tables[this.table] = list.filter((r) => !this.filters.every((fn) => fn(r)));
      return { data: null, error: null };
    }

    // SELECT
    let rows = list.filter((r) => this.filters.every((fn) => fn(r)));
    for (const ord of [...this.orders].reverse()) {
      rows = [...rows].sort((a, b) => {
        const av = a[ord.col];
        const bv = b[ord.col];
        if (av === bv) return 0;
        if (av === null || av === undefined) return 1;
        if (bv === null || bv === undefined) return -1;
        const cmp =
          typeof av === "number" && typeof bv === "number"
            ? av - bv
            : String(av).localeCompare(String(bv));
        return ord.asc ? cmp : -cmp;
      });
    }

    const totalCount = rows.length;
    if (this.selectOpts.head) {
      return { data: null, error: null, count: totalCount };
    }

    if (this.rangeVal) {
      rows = rows.slice(this.rangeVal[0], this.rangeVal[1] + 1);
    } else if (this.limitVal !== null) {
      rows = rows.slice(0, this.limitVal);
    }

    const projected = rows.map((r) => projectRow(tables, r, this.selectExpr));
    if (this.singleMode === "single") {
      if (projected.length === 0) {
        return { data: null, error: { message: "Data tidak ditemukan." } };
      }
      return { data: projected[0], error: null, count: totalCount };
    }
    if (this.singleMode === "maybeSingle") {
      return { data: projected[0] ?? null, error: null, count: totalCount };
    }
    return { data: projected, error: null, count: totalCount };
  }

  then<TResult1 = unknown, TResult2 = never>(
    onfulfilled?: ((value: { data: unknown; error: { message: string } | null; count?: number }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

export function createOfflineSupabaseClient(): SupabaseClient {
  const getTables = async (): Promise<OfflineTables> => {
    let active = getStoredOfflineAccount();
    if (!active) {
      const st = await fetchOfflineStatus();
      active = st.accounts?.[0] ?? null;
      if (active) setStoredOfflineAccount(active);
    }
    if (!active) {
      throw new Error("Belum ada data sekolah di file backup offline.");
    }
    return ensureBundleLoaded(active.school_id);
  };

  const authListeners = new Set<(event: string, session: unknown) => void>();

  const client = {
    from(table: string) {
      return new OfflineQueryBuilder(table, getTables);
    },
    async rpc(fnName: string, args: Record<string, unknown> = {}) {
      if (fnName === "resolve_login_email") {
        const st = await fetchOfflineStatus();
        const ident = String(args.p_identifier || "").trim().toLowerCase();
        const found = (st.accounts || []).find(
          (a) =>
            a.email.toLowerCase() === ident ||
            a.username.toLowerCase() === ident
        );
        return { data: found?.email ?? null, error: null };
      }
      if (fnName === "activate_academic_year") {
        const tables = await getTables();
        const targetId = String(args.p_academic_year_id || "");
        for (const y of tables.academic_years || []) {
          y.is_active = String(y.id) === targetId;
        }
        return { data: null, error: null };
      }
      return { data: null, error: null };
    },
    auth: {
      async getUser() {
        let active = getStoredOfflineAccount();
        if (!active) {
          const st = await fetchOfflineStatus();
          active = st.accounts?.[0] ?? null;
          if (active) setStoredOfflineAccount(active);
        }
        if (!active) {
          return { data: { user: null }, error: null };
        }
        return {
          data: {
            user: {
              id: active.user_id,
              email: active.email,
              user_metadata: { full_name: active.full_name },
            },
          },
          error: null,
        };
      },
      async getSession() {
        let active = getStoredOfflineAccount();
        const params = new URLSearchParams(window.location.search);
        const targetSchool = params.get("offline_school");
        if (targetSchool) {
          const st = await fetchOfflineStatus(true);
          const matched = (st.accounts || []).find((a) => a.school_id === targetSchool);
          if (matched) {
            setStoredOfflineAccount(matched);
            cachedBundle = null;
            active = matched;
          }
          params.delete("offline_school");
          const cleanSearch = params.toString();
          const nextUrl = window.location.pathname + (cleanSearch ? `?${cleanSearch}` : "") + window.location.hash;
          window.history.replaceState(null, "", nextUrl);
        }
        if (!active) return { data: { session: null }, error: null };
        return {
          data: {
            session: {
              access_token: "offline-local-token",
              user: { id: active.user_id, email: active.email },
            },
          },
          error: null,
        };
      },
      async signInWithPassword({ email }: { email: string; password?: string }) {
        const st = await fetchOfflineStatus(true);
        const found = (st.accounts || []).find(
          (a) => a.email.toLowerCase() === String(email || "").toLowerCase()
        );
        if (!found) {
          return { data: { user: null }, error: { message: "Akun tidak ada di file backup terakhir." } };
        }
        setStoredOfflineAccount(found);
        cachedBundle = null;
        return {
          data: { user: { id: found.user_id, email: found.email } },
          error: null,
        };
      },
      async signOut() {
        setStoredOfflineAccount(null);
        cachedBundle = null;
        for (const cb of authListeners) cb("SIGNED_OUT", null);
        return { error: null };
      },
      onAuthStateChange(cb: (event: string, session: unknown) => void) {
        authListeners.add(cb);
        return {
          data: {
            subscription: {
              unsubscribe() {
                authListeners.delete(cb);
              },
            },
          },
        };
      },
      async refreshSession() {
        return { data: { session: null }, error: null };
      },
    },
    functions: {
      async invoke() {
        return {
          data: null,
          error: { message: "Fitur manajemen akun online tidak tersedia pada Mode Offline." },
        };
      },
    },
  };

  return client as unknown as SupabaseClient;
}
