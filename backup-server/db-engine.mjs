import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

function sanitizeIdentifier(name) {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) {
    throw new Error(`Nama tabel/kolom tidak valid: "${name}"`);
  }
  return `"${name}"`;
}

function toSqliteValue(val) {
  if (val === undefined || val === null) return null;
  if (typeof val === "boolean") return val ? 1 : 0;
  if (typeof val === "number") return Number.isFinite(val) ? val : null;
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
}

function fromSqliteValue(val, colSpec) {
  if (val === null || val === undefined) return null;
  if (!colSpec) return val;
  const dt = String(colSpec.data_type || "").toLowerCase();
  const udt = String(colSpec.udt_name || "").toLowerCase();

  if (dt === "boolean" || udt === "bool") {
    return val === 1 || val === true || val === "1" || val === "true";
  }
  if (
    dt === "jsonb" ||
    dt === "json" ||
    dt === "array" ||
    udt.startsWith("_")
  ) {
    if (typeof val === "string") {
      try {
        return JSON.parse(val);
      } catch {
        return val;
      }
    }
    return val;
  }
  return val;
}

function inferSqliteColumnType(colSpec) {
  if (!colSpec) return "TEXT";
  const dt = String(colSpec.data_type || "").toLowerCase();
  if (dt === "boolean" || dt === "smallint" || dt === "integer" || dt === "bigint") {
    return "INTEGER";
  }
  if (dt === "numeric" || dt === "real" || dt === "double precision") {
    return "REAL";
  }
  return "TEXT";
}

/**
 * Menulis payload backup dari Supabase menjadi 1 file database SQLite (.db) utuh
 * dengan tabel _backup_meta serta seluruh tabel aplikasi secara dinamis.
 */
export function writeSqliteBackupFile(filePath, payload, extraMeta = {}) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.tmp`;
  if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);

  const db = new DatabaseSync(tempPath);
  try {
    db.exec("PRAGMA journal_mode = DELETE;");
    db.exec("BEGIN IMMEDIATE;");

    db.exec(`
      CREATE TABLE IF NOT EXISTS _backup_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);

    const tables = payload.tables || {};
    const catalog = payload.catalog || {};
    const orderedTables = Array.isArray(payload.ordered_tables) && payload.ordered_tables.length > 0
      ? payload.ordered_tables
      : Object.keys(tables);

    const schools = Array.isArray(tables.schools) ? tables.schools : [];
    const students = Array.isArray(tables.students) ? tables.students : [];
    const users = Array.isArray(tables.users) ? tables.users : [];
    const summaries = Array.isArray(tables.student_subject_summaries)
      ? tables.student_subject_summaries
      : [];

    const metaEntries = {
      format: String(payload.format || "eraport-wandrone-backup"),
      format_version: String(payload.format_version || 1),
      app_version: String(payload.app_version || "0.1.0"),
      schema_version: String(payload.schema_version || 22),
      schema_hash: String(payload.schema_hash || ""),
      exported_at: String(payload.exported_at || new Date().toISOString()),
      trigger_source: String(extraMeta.trigger_source || "manual"),
      ordered_tables_json: JSON.stringify(orderedTables),
      catalog_json: JSON.stringify(catalog),
      counts_json: JSON.stringify({
        schools: schools.length,
        users: users.length,
        students: students.length,
        summaries: summaries.length,
      }),
    };

    const insertMeta = db.prepare("INSERT OR REPLACE INTO _backup_meta (key, value) VALUES (?, ?)");
    for (const [k, v] of Object.entries(metaEntries)) {
      insertMeta.run(k, v);
    }

    for (const tblName of orderedTables) {
      const rows = Array.isArray(tables[tblName]) ? tables[tblName] : [];
      const colSpecs = Array.isArray(catalog[tblName]) ? catalog[tblName] : [];

      let colNames = colSpecs.map((c) => c.name);
      if (colNames.length === 0 && rows.length > 0) {
        colNames = Object.keys(rows[0]);
      }
      if (colNames.length === 0) continue;

      const colDefs = colNames.map((colName) => {
        const spec = colSpecs.find((c) => c.name === colName);
        return `${sanitizeIdentifier(colName)} ${inferSqliteColumnType(spec)}`;
      });

      db.exec(`CREATE TABLE IF NOT EXISTS ${sanitizeIdentifier(tblName)} (${colDefs.join(", ")});`);

      if (rows.length > 0) {
        const placeholders = colNames.map(() => "?").join(", ");
        const quotedCols = colNames.map((c) => sanitizeIdentifier(c)).join(", ");
        const stmt = db.prepare(
          `INSERT INTO ${sanitizeIdentifier(tblName)} (${quotedCols}) VALUES (${placeholders})`
        );
        for (const row of rows) {
          const values = colNames.map((c) => toSqliteValue(row[c]));
          stmt.run(...values);
        }
      }
    }

    db.exec("COMMIT;");
  } catch (err) {
    try {
      db.exec("ROLLBACK;");
    } catch {
      // Abaikan jika transaksi belum aktif
    }
    db.close();
    if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    throw err;
  }

  db.close();
  fs.renameSync(tempPath, filePath);
  return inspectSqliteBackupFile(filePath);
}

/**
 * Memeriksa metadata dan integritas file .db tanpa memuat seluruh baris data ke memori.
 */
export function inspectSqliteBackupFile(filePath) {
  const stat = fs.statSync(filePath);
  if (stat.size < 4096) {
    throw new Error("Ukuran file backup terlalu kecil atau rusak.");
  }

  const db = new DatabaseSync(filePath, { readOnly: true });
  try {
    const check = db.prepare("PRAGMA quick_check;").get();
    if (!check || check.quick_check !== "ok") {
      throw new Error("Pemeriksaan integritas SQLite gagal.");
    }

    const metaRows = db.prepare("SELECT key, value FROM _backup_meta").all();
    const meta = {};
    for (const r of metaRows) {
      meta[r.key] = r.value;
    }

    if (meta.format !== "eraport-wandrone-backup") {
      throw new Error("Format file .db bukan file backup E-Raport WanDrone APP.");
    }

    const counts = meta.counts_json ? JSON.parse(meta.counts_json) : {};
    let accounts = [];
    try {
      const hasSchools = db
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='schools'")
        .get();
      const hasUsers = db
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'")
        .get();
      if (hasSchools && hasUsers) {
        const schoolRows = db
          .prepare("SELECT id, owner_user_id, npsn, name, education_level_code FROM schools ORDER BY name")
          .all();
        const userRows = db
          .prepare("SELECT id, email, username, full_name, role FROM users")
          .all();
        const userMap = new Map(userRows.map((u) => [String(u.id), u]));
        accounts = schoolRows.map((s) => {
          const owner = userMap.get(String(s.owner_user_id || "")) || {};
          return {
            school_id: String(s.id || ""),
            school_name: String(s.name || "Sekolah Tanpa Nama"),
            npsn: s.npsn ? String(s.npsn) : null,
            education_level_code: String(s.education_level_code || "SD"),
            user_id: String(s.owner_user_id || ""),
            full_name: String(owner.full_name || s.name || "-"),
            username: owner.username ? String(owner.username) : "",
            email: owner.email ? String(owner.email) : "",
            role: String(owner.role || "user"),
          };
        });
      }
    } catch {
      accounts = [];
    }

    return {
      file_name: path.basename(filePath),
      file_path: filePath,
      size_bytes: stat.size,
      mtime_ms: stat.mtimeMs,
      app_version: meta.app_version || "0.1.0",
      schema_version: Number(meta.schema_version || 22),
      schema_hash: meta.schema_hash || "",
      exported_at: meta.exported_at || new Date(stat.mtimeMs).toISOString(),
      trigger_source: meta.trigger_source || "manual",
      counts: {
        schools: Number(counts.schools || 0),
        users: Number(counts.users || 0),
        students: Number(counts.students || 0),
        summaries: Number(counts.summaries || 0),
      },
      accounts,
      valid: true,
    };
  } finally {
    db.close();
  }
}

/**
 * Membaca seluruh isi file .db menjadi payload JSON terstruktur yang siap dikirim ke Restore API.
 */
export function readSqliteBackupFile(filePath) {
  const summary = inspectSqliteBackupFile(filePath);
  const db = new DatabaseSync(filePath, { readOnly: true });
  try {
    const metaRows = db.prepare("SELECT key, value FROM _backup_meta").all();
    const meta = {};
    for (const r of metaRows) meta[r.key] = r.value;

    const orderedTables = meta.ordered_tables_json ? JSON.parse(meta.ordered_tables_json) : [];
    const catalog = meta.catalog_json ? JSON.parse(meta.catalog_json) : {};

    const existingTablesRows = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name != '_backup_meta'")
      .all();
    const existingSet = new Set(existingTablesRows.map((r) => r.name));
    const tableList = orderedTables.filter((t) => existingSet.has(t));
    for (const t of existingSet) {
      if (!tableList.includes(t)) tableList.push(t);
    }

    const tables = {};
    for (const tblName of tableList) {
      const colSpecs = Array.isArray(catalog[tblName]) ? catalog[tblName] : [];
      const specByName = new Map(colSpecs.map((c) => [c.name, c]));
      const rows = db.prepare(`SELECT * FROM ${sanitizeIdentifier(tblName)}`).all();
      tables[tblName] = rows.map((row) => {
        const parsed = {};
        for (const [k, v] of Object.entries(row)) {
          parsed[k] = fromSqliteValue(v, specByName.get(k));
        }
        return parsed;
      });
    }

    return {
      ...summary,
      format: meta.format,
      format_version: Number(meta.format_version || 1),
      ordered_tables: tableList,
      catalog,
      tables,
    };
  } finally {
    db.close();
  }
}
