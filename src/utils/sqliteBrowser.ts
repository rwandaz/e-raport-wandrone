import initSqlJs, { type SqlJsStatic } from "sql.js";

let sqlJsPromise: Promise<SqlJsStatic> | null = null;

async function getSqlJs(): Promise<SqlJsStatic> {
  if (!sqlJsPromise) {
    sqlJsPromise = initSqlJs({
      locateFile: (file) => `${import.meta.env.BASE_URL}${file}`,
    });
  }
  return sqlJsPromise;
}

export interface BackupColumnSpec {
  name: string;
  data_type: string;
  udt_name: string;
  is_nullable: boolean;
  column_default: string | null;
}

export interface BackupPayload {
  format: string;
  format_version: number;
  app_version: string;
  schema_version: number;
  schema_hash: string;
  exported_at: string;
  ordered_tables: string[];
  catalog: Record<string, BackupColumnSpec[]>;
  tables: Record<string, Record<string, unknown>[]>;
}

function sanitizeId(name: string): string {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) {
    throw new Error(`Nama tabel/kolom tidak valid: "${name}"`);
  }
  return `"${name}"`;
}

function toSqliteVal(val: unknown): string | number | null {
  if (val === undefined || val === null) return null;
  if (typeof val === "boolean") return val ? 1 : 0;
  if (typeof val === "number") return Number.isFinite(val) ? val : null;
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
}

function fromSqliteVal(val: unknown, spec?: BackupColumnSpec): unknown {
  if (val === null || val === undefined) return null;
  if (!spec) return val;
  const dt = String(spec.data_type || "").toLowerCase();
  const udt = String(spec.udt_name || "").toLowerCase();
  if (dt === "boolean" || udt === "bool") {
    return val === 1 || val === true || val === "1" || val === "true";
  }
  if (dt === "jsonb" || dt === "json" || dt === "array" || udt.startsWith("_")) {
    if (typeof val === "string") {
      try {
        return JSON.parse(val);
      } catch {
        return val;
      }
    }
  }
  return val;
}

function inferColType(spec?: BackupColumnSpec): string {
  if (!spec) return "TEXT";
  const dt = String(spec.data_type || "").toLowerCase();
  if (dt === "boolean" || dt === "smallint" || dt === "integer" || dt === "bigint") {
    return "INTEGER";
  }
  if (dt === "numeric" || dt === "real" || dt === "double precision") {
    return "REAL";
  }
  return "TEXT";
}

export async function buildSqliteBytesFromBackupPayload(
  payload: BackupPayload,
  triggerSource = "web-manual"
): Promise<Uint8Array> {
  const SQL = await getSqlJs();
  const db = new SQL.Database();
  try {
    db.run(`
      CREATE TABLE IF NOT EXISTS _backup_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);

    const orderedTables =
      Array.isArray(payload.ordered_tables) && payload.ordered_tables.length > 0
        ? payload.ordered_tables
        : Object.keys(payload.tables || {});

    const schools = Array.isArray(payload.tables?.schools) ? payload.tables.schools : [];
    const users = Array.isArray(payload.tables?.users) ? payload.tables.users : [];
    const students = Array.isArray(payload.tables?.students) ? payload.tables.students : [];
    const summaries = Array.isArray(payload.tables?.student_subject_summaries)
      ? payload.tables.student_subject_summaries
      : [];

    const metaEntries: Record<string, string> = {
      format: payload.format || "eraport-wandrone-backup",
      format_version: String(payload.format_version || 1),
      app_version: payload.app_version || "0.1.0",
      schema_version: String(payload.schema_version || 22),
      schema_hash: payload.schema_hash || "",
      exported_at: payload.exported_at || new Date().toISOString(),
      trigger_source: triggerSource,
      ordered_tables_json: JSON.stringify(orderedTables),
      catalog_json: JSON.stringify(payload.catalog || {}),
      counts_json: JSON.stringify({
        schools: schools.length,
        users: users.length,
        students: students.length,
        summaries: summaries.length,
      }),
    };

    for (const [k, v] of Object.entries(metaEntries)) {
      db.run("INSERT OR REPLACE INTO _backup_meta (key, value) VALUES (?, ?)", [k, v]);
    }

    for (const tblName of orderedTables) {
      const rows = Array.isArray(payload.tables?.[tblName]) ? payload.tables[tblName] : [];
      const colSpecs = Array.isArray(payload.catalog?.[tblName]) ? payload.catalog[tblName] : [];
      let colNames = colSpecs.map((c) => c.name);
      if (colNames.length === 0 && rows.length > 0) {
        colNames = Object.keys(rows[0]);
      }
      if (colNames.length === 0) continue;

      const colDefs = colNames.map((name) => {
        const spec = colSpecs.find((c) => c.name === name);
        return `${sanitizeId(name)} ${inferColType(spec)}`;
      });

      db.run(`CREATE TABLE IF NOT EXISTS ${sanitizeId(tblName)} (${colDefs.join(", ")});`);
      if (rows.length > 0) {
        const quotedCols = colNames.map((c) => sanitizeId(c)).join(", ");
        const placeholders = colNames.map(() => "?").join(", ");
        const sql = `INSERT INTO ${sanitizeId(tblName)} (${quotedCols}) VALUES (${placeholders})`;
        for (const row of rows) {
          db.run(
            sql,
            colNames.map((c) => toSqliteVal(row[c]))
          );
        }
      }
    }

    return db.export();
  } finally {
    db.close();
  }
}

export async function parseSqliteBackupBytes(bytes: Uint8Array): Promise<BackupPayload> {
  const SQL = await getSqlJs();
  const db = new SQL.Database(bytes);
  try {
    const metaExec = db.exec("SELECT key, value FROM _backup_meta");
    if (!metaExec.length) {
      throw new Error("File .db bukan file backup E-Raport WanDrone APP.");
    }
    const meta: Record<string, string> = {};
    for (const row of metaExec[0].values) {
      meta[String(row[0])] = String(row[1]);
    }
    if (meta.format !== "eraport-wandrone-backup") {
      throw new Error("Format file .db tidak dikenali.");
    }

    const orderedTables: string[] = meta.ordered_tables_json
      ? JSON.parse(meta.ordered_tables_json)
      : [];
    const catalog: Record<string, BackupColumnSpec[]> = meta.catalog_json
      ? JSON.parse(meta.catalog_json)
      : {};

    const tablesRes = db.exec(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name != '_backup_meta'"
    );
    const existingSet = new Set<string>(
      tablesRes.length ? tablesRes[0].values.map((r) => String(r[0])) : []
    );
    const finalOrder = orderedTables.filter((t) => existingSet.has(t));
    for (const t of existingSet) {
      if (!finalOrder.includes(t)) finalOrder.push(t);
    }

    const tables: Record<string, Record<string, unknown>[]> = {};
    for (const tblName of finalOrder) {
      const colSpecs = catalog[tblName] || [];
      const specByName = new Map(colSpecs.map((c) => [c.name, c]));
      const res = db.exec(`SELECT * FROM ${sanitizeId(tblName)}`);
      if (!res.length) {
        tables[tblName] = [];
        continue;
      }
      const { columns, values } = res[0];
      tables[tblName] = values.map((vals) => {
        const obj: Record<string, unknown> = {};
        columns.forEach((col, i) => {
          obj[col] = fromSqliteVal(vals[i], specByName.get(col));
        });
        return obj;
      });
    }

    return {
      format: meta.format,
      format_version: Number(meta.format_version || 1),
      app_version: meta.app_version || "0.1.0",
      schema_version: Number(meta.schema_version || 22),
      schema_hash: meta.schema_hash || "",
      exported_at: meta.exported_at || new Date().toISOString(),
      ordered_tables: finalOrder,
      catalog,
      tables,
    };
  } finally {
    db.close();
  }
}
