import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-backup-pin",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// Default SHA-256 untuk PIN 230896 (dapat di-override via secret BACKUP_ADMIN_PIN_SHA256)
const DEFAULT_PIN_SHA256 = "4921598236faea47c3d8491b7fe66cbbcb1341ff029c56e79e2cdb75b05496c5";

async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function verifyPin(pin: unknown): Promise<boolean> {
  const raw = String(pin ?? "").trim();
  if (!raw) return false;
  const expected = (Deno.env.get("BACKUP_ADMIN_PIN_SHA256") ?? DEFAULT_PIN_SHA256).trim().toLowerCase();
  const actual = await sha256Hex(raw);
  return actual === expected;
}

// Urutan tabel dari induk ke anak (foreign-key safe)
const BASE_TABLE_ORDER = [
  "education_levels",
  "phases",
  "grade_levels",
  "regulation_versions",
  "p5_dimensions",
  "users",
  "schools",
  "school_memberships",
  "academic_years",
  "subjects",
  "capaian_pembelajaran",
  "tujuan_pembelajaran",
  "class_groups",
  "students",
  "student_enrollments",
  "grade_weight_configs",
  "assessments",
  "assessment_scores",
  "student_subject_summaries",
  "p5_projects",
  "p5_project_targets",
  "p5_student_assessments",
  "extracurriculars",
  "student_extracurriculars",
  "student_attendance",
  "homeroom_notes",
  "report_card_snapshots",
];

// Tabel yang terisolasi per school_id
const SCHOOL_SCOPED_TABLES = [
  "schools",
  "school_memberships",
  "academic_years",
  "subjects",
  "capaian_pembelajaran",
  "tujuan_pembelajaran",
  "class_groups",
  "students",
  "student_enrollments",
  "grade_weight_configs",
  "assessments",
  "assessment_scores",
  "student_subject_summaries",
  "p5_projects",
  "p5_project_targets",
  "p5_student_assessments",
  "extracurriculars",
  "student_extracurriculars",
  "student_attendance",
  "homeroom_notes",
  "report_card_snapshots",
];

const REFERENCE_TABLES = new Set([
  "education_levels",
  "phases",
  "grade_levels",
  "regulation_versions",
  "p5_dimensions",
]);

type ColumnSpec = {
  name: string;
  data_type: string;
  udt_name: string;
  is_nullable: boolean;
  column_default: string | null;
};

type SchemaCatalog = Record<string, ColumnSpec[]>;

function resolveOrderedTables(catalog: SchemaCatalog): string[] {
  const existing = new Set(Object.keys(catalog));
  const ordered = BASE_TABLE_ORDER.filter((t) => existing.has(t));
  for (const extra of Object.keys(catalog).sort()) {
    if (!ordered.includes(extra)) {
      ordered.push(extra);
    }
  }
  return ordered;
}

async function fetchAllTableRows(
  admin: ReturnType<typeof createClient>,
  tableName: string
): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await admin
      .from(tableName)
      .select("*")
      .range(from, from + pageSize - 1);
    if (error) {
      throw new Error(`Gagal membaca tabel "${tableName}": ${error.message}`);
    }
    if (!data || data.length === 0) break;
    out.push(...(data as Record<string, unknown>[]));
    if (data.length < pageSize) break;
  }
  return out;
}

async function getLiveCatalogAndManifest(admin: ReturnType<typeof createClient>) {
  const { data: catalogData, error: catErr } = await admin.rpc("get_backup_schema_catalog");
  if (catErr) {
    throw new Error(`Gagal membaca katalog skema: ${catErr.message}`);
  }
  const catalog = (catalogData ?? {}) as SchemaCatalog;
  const schemaHash = await sha256Hex(JSON.stringify(catalog));

  const { data: manifestRow } = await admin
    .from("app_backup_manifest")
    .select("*")
    .eq("id", "primary")
    .maybeSingle();

  const appVersion = String(manifestRow?.app_version ?? "0.1.0");
  const schemaVersion = Number(manifestRow?.schema_version ?? 22);

  // Jika struktur tabel/kolom berubah dari manifest tersimpan, sinkronkan manifest otomatis
  if (!manifestRow || manifestRow.schema_hash !== schemaHash) {
    await admin.rpc("sync_backup_manifest", {
      p_app_version: appVersion,
      p_schema_version: schemaVersion,
    });
  }

  return {
    app_version: appVersion,
    schema_version: schemaVersion,
    schema_hash: schemaHash,
    catalog,
    ordered_tables: resolveOrderedTables(catalog),
  };
}

function adaptRowToLiveColumns(
  row: Record<string, unknown>,
  liveCols: ColumnSpec[]
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const col of liveCols) {
    if (Object.prototype.hasOwnProperty.call(row, col.name)) {
      out[col.name] = row[col.name];
    } else if (col.is_nullable) {
      out[col.name] = null;
    }
    // Jika kolom baru NOT NULL memiliki default di Postgres, tidak menyertakannya membuat Postgres memakai default otomatis
  }
  return out;
}

async function insertInChunks(
  admin: ReturnType<typeof createClient>,
  tableName: string,
  rows: Record<string, unknown>[],
  onConflict = "id"
) {
  if (rows.length === 0) return;
  const chunkSize = 250;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const { error } = await admin
      .from(tableName)
      .upsert(chunk, { onConflict, ignoreDuplicates: false });
    if (error) {
      throw new Error(`Gagal memulihkan tabel "${tableName}": ${error.message}`);
    }
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Metode tidak diizinkan. Gunakan POST." }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const authHeader = req.headers.get("Authorization") ?? "";
    const jwt = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!jwt) {
      return jsonResponse({ error: "Token otentikasi diperlukan." }, 401);
    }

    const { data: userData, error: userErr } = await admin.auth.getUser(jwt);
    if (userErr || !userData?.user) {
      return jsonResponse({ error: "Sesi tidak valid." }, 401);
    }

    const { data: caller, error: callerErr } = await admin
      .from("users")
      .select("id, username, role, is_active, is_protected")
      .eq("id", userData.user.id)
      .maybeSingle();

    if (callerErr || !caller || !caller.is_active) {
      return jsonResponse({ error: "Akses ditolak. Akun tidak aktif atau tidak ditemukan." }, 403);
    }
    if (caller.role !== "super_admin") {
      return jsonResponse({ error: "Akses ditolak. Fitur ini khusus Akun Utama (Super Admin)." }, 403);
    }

    const body = (await req.json()) as Record<string, unknown>;
    const action = String(body?.action ?? "");

    if (action === "manifest") {
      const info = await getLiveCatalogAndManifest(admin);
      return jsonResponse({
        ok: true,
        ...info,
        checked_at: new Date().toISOString(),
      });
    }

    if (action === "sync_manifest") {
      const appVersion = typeof body.app_version === "string" ? body.app_version.trim() : null;
      const schemaVersion =
        typeof body.schema_version === "number" ? body.schema_version : null;
      const { data: synced, error: syncErr } = await admin.rpc("sync_backup_manifest", {
        p_app_version: appVersion,
        p_schema_version: schemaVersion,
      });
      if (syncErr) throw new Error(syncErr.message);
      return jsonResponse({ ok: true, manifest: synced });
    }

    if (action === "export") {
      const requirePin = body.skip_pin_for_daemon !== true;
      if (requirePin) {
        const pinOk = await verifyPin(body.pin ?? req.headers.get("x-backup-pin"));
        if (!pinOk) {
          return jsonResponse({ error: "PIN keamanan salah." }, 403);
        }
      }

      const info = await getLiveCatalogAndManifest(admin);
      const tablesData: Record<string, Record<string, unknown>[]> = {};
      for (const tbl of info.ordered_tables) {
        tablesData[tbl] = await fetchAllTableRows(admin, tbl);
      }

      return jsonResponse({
        ok: true,
        format: "eraport-wandrone-backup",
        format_version: 1,
        app_version: info.app_version,
        schema_version: info.schema_version,
        schema_hash: info.schema_hash,
        exported_at: new Date().toISOString(),
        ordered_tables: info.ordered_tables,
        catalog: info.catalog,
        tables: tablesData,
      });
    }

    if (action === "preview") {
      const payload = body.payload as Record<string, unknown> | undefined;
      if (!payload || typeof payload !== "object") {
        return jsonResponse({ error: "Payload file backup tidak valid." }, 400);
      }
      const tables = (payload.tables ?? {}) as Record<string, unknown[]>;
      const info = await getLiveCatalogAndManifest(admin);
      const schools = Array.isArray(tables.schools) ? (tables.schools as Record<string, unknown>[]) : [];
      const usersList = Array.isArray(tables.users) ? (tables.users as Record<string, unknown>[]) : [];
      const userById = new Map(usersList.map((u) => [String(u.id ?? ""), u]));
      const students = Array.isArray(tables.students) ? tables.students : [];
      const summaries = Array.isArray(tables.student_subject_summaries)
        ? tables.student_subject_summaries
        : [];

      return jsonResponse({
        ok: true,
        backup_app_version: String(payload.app_version ?? "?"),
        backup_schema_version: Number(payload.schema_version ?? 0),
        live_app_version: info.app_version,
        live_schema_version: info.schema_version,
        schema_match: payload.schema_hash === info.schema_hash,
        exported_at: payload.exported_at ?? null,
        counts: {
          schools: schools.length,
          users: usersList.length,
          students: students.length,
          summaries: summaries.length,
        },
        schools: schools.map((s) => {
          const owner = userById.get(String(s.owner_user_id ?? ""));
          return {
            id: String(s.id ?? ""),
            name: String(s.name ?? "Sekolah Tanpa Nama"),
            npsn: s.npsn ? String(s.npsn) : null,
            owner_name: owner ? String(owner.full_name ?? "") : null,
            username: owner?.username ? String(owner.username) : null,
            email: owner?.email ? String(owner.email) : null,
            role: owner?.role ? String(owner.role) : null,
          };
        }),
      });
    }

    if (action === "restore") {
      const pinOk = await verifyPin(body.pin ?? req.headers.get("x-backup-pin"));
      if (!pinOk) {
        return jsonResponse({ error: "PIN keamanan salah." }, 403);
      }
      if (String(body.confirm_phrase ?? "").trim().toUpperCase() !== "PULIHKAN") {
        return jsonResponse({ error: 'Ketik kata konfirmasi "PULIHKAN" dengan benar.' }, 400);
      }

      const scope = body.scope === "all" ? "all" : "school";
      const schoolId = typeof body.school_id === "string" ? body.school_id.trim() : "";
      if (scope === "school" && !schoolId) {
        return jsonResponse({ error: "Pilih sekolah yang akan dipulihkan." }, 400);
      }

      const payload = body.payload as Record<string, unknown> | undefined;
      const rawTables = (payload?.tables ?? {}) as Record<string, Record<string, unknown>[]>;
      if (!payload || typeof rawTables !== "object") {
        return jsonResponse({ error: "Isi file backup tidak valid." }, 400);
      }

      const info = await getLiveCatalogAndManifest(admin);
      const conflictKeyFor = (tbl: string) => {
        if (tbl === "education_levels" || tbl === "phases") return "code";
        return "id";
      };

      if (scope === "school") {
        const targetSchoolRows = (rawTables.schools ?? []).filter(
          (r) => String(r.id ?? "") === schoolId
        );
        if (targetSchoolRows.length === 0) {
          return jsonResponse({ error: "Data sekolah yang dipilih tidak ada di file backup." }, 404);
        }

        // Pastikan pemilik sekolah ada di public.users (upsert aman jika ada di backup)
        const ownerId = String(targetSchoolRows[0].owner_user_id ?? "");
        const ownerUserRow = (rawTables.users ?? []).find((u) => String(u.id ?? "") === ownerId);
        if (ownerUserRow && info.catalog.users) {
          await insertInChunks(admin, "users", [adaptRowToLiveColumns(ownerUserRow, info.catalog.users)]);
        }

        // Hapus data sekolah target dari tabel anak ke induk
        const reverseSchoolTables = [...SCHOOL_SCOPED_TABLES].reverse();
        for (const tbl of reverseSchoolTables) {
          if (!info.catalog[tbl]) continue;
          if (tbl === "capaian_pembelajaran") {
            const { error } = await admin.from(tbl).delete().eq("school_id", schoolId);
            if (error) throw new Error(`Gagal membersihkan "${tbl}": ${error.message}`);
          } else if (tbl === "schools") {
            const { error } = await admin.from(tbl).delete().eq("id", schoolId);
            if (error) throw new Error(`Gagal membersihkan "${tbl}": ${error.message}`);
          } else {
            const { error } = await admin.from(tbl).delete().eq("school_id", schoolId);
            if (error) throw new Error(`Gagal membersihkan "${tbl}": ${error.message}`);
          }
        }

        // Pulihkan dari induk ke anak
        let restoredRows = 0;
        for (const tbl of SCHOOL_SCOPED_TABLES) {
          const liveCols = info.catalog[tbl];
          if (!liveCols) continue;
          const rows = (rawTables[tbl] ?? [])
            .filter((r) => (tbl === "schools" ? String(r.id ?? "") === schoolId : String(r.school_id ?? "") === schoolId))
            .map((r) => adaptRowToLiveColumns(r, liveCols));
          await insertInChunks(admin, tbl, rows, conflictKeyFor(tbl));
          restoredRows += rows.length;
        }

        return jsonResponse({
          ok: true,
          scope: "school",
          school_id: schoolId,
          restored_rows: restoredRows,
          app_version: info.app_version,
        });
      }

      // scope === "all"
      // Hapus seluruh data tenant dari anak ke induk (tabel referensi nasional dipertahankan & di-upsert)
      const reverseAll = [...info.ordered_tables].reverse();
      for (const tbl of reverseAll) {
        if (REFERENCE_TABLES.has(tbl)) continue;
        if (tbl === "users") {
          // Jangan hapus akun super_admin yang sedang mengeksekusi agar sesi tetap utuh
          const { error } = await admin.from("users").delete().neq("id", caller.id);
          if (error) throw new Error(`Gagal membersihkan "${tbl}": ${error.message}`);
          continue;
        }
        if (tbl === "capaian_pembelajaran") {
          const { error } = await admin.from(tbl).delete().not("school_id", "is", null);
          if (error) throw new Error(`Gagal membersihkan "${tbl}": ${error.message}`);
          continue;
        }
        const firstCol = info.catalog[tbl]?.[0]?.name ?? "id";
        const { error } = await admin.from(tbl).delete().not(firstCol, "is", null);
        if (error) {
          throw new Error(`Gagal membersihkan "${tbl}": ${error.message}`);
        }
      }

      // Pastikan semua auth.users yang dirujuk public.users ada di Auth Supabase
      const backupUsers = rawTables.users ?? [];
      if (backupUsers.length > 0) {
        const { data: authList } = await admin.auth.admin.listUsers({ perPage: 1000 });
        const existingAuthIds = new Set((authList?.users ?? []).map((u) => u.id));
        for (const u of backupUsers) {
          const uid = String(u.id ?? "");
          if (!uid || existingAuthIds.has(uid)) continue;
          const email = String(u.email ?? `${uid}@restore.eraport.local`);
          await admin.auth.admin
            .createUser({
              id: uid,
              email,
              email_confirm: true,
              user_metadata: {
                full_name: u.full_name ?? "Pengguna",
                username: u.username ?? null,
              },
            })
            .catch(() => {});
        }
      }

      // Upsert seluruh tabel dari induk ke anak dengan adaptasi kolom otomatis
      let totalRestored = 0;
      for (const tbl of info.ordered_tables) {
        const liveCols = info.catalog[tbl];
        if (!liveCols) continue;
        const rows = (rawTables[tbl] ?? []).map((r) => adaptRowToLiveColumns(r, liveCols));
        await insertInChunks(admin, tbl, rows, conflictKeyFor(tbl));
        totalRestored += rows.length;
      }

      return jsonResponse({
        ok: true,
        scope: "all",
        restored_rows: totalRestored,
        app_version: info.app_version,
      });
    }

    return jsonResponse({ error: `Aksi "${action}" tidak dikenal.` }, 400);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : "Terjadi kesalahan pada layanan backup." },
      500
    );
  }
});
