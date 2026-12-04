import { useEffect, useState } from "react";
import { Database, HardDriveDownload, ShieldCheck } from "lucide-react";
import { api } from "../api/tauri";
import type { AuditLogItem } from "../types";

export function SyncAndBackupPage({ onRefresh }: { onRefresh: () => void }) {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  async function loadAll() {
    const al = await api.listAuditLogs();
    setLogs(al);
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleBackup() {
    const path = await api.backupSqliteDb();
    if (path) {
      setMsg(`Backup database SQLite berhasil disimpan ke: ${path}`);
      await loadAll();
      onRefresh();
    }
  }

  return (
    <div className="space-y-6 max-w-6xl">
      {msg && (
        <div className="rounded-lg bg-teal-50 border border-teal-200 px-4 py-3 text-sm text-teal-900">
          {msg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-lg border border-wan-line p-5 space-y-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 font-display font-bold text-lg text-wan-ink mb-2">
              <Database className="w-5 h-5 text-wan-tealDeep" />
              <h3>Backup Database Lokal (SQLite)</h3>
            </div>
            <p className="text-xs text-wan-slate leading-relaxed">
              Aplikasi saat ini beroperasi penuh dalam mode <strong>Offline Desktop</strong>.
              Seluruh data siswa, TP, nilai intrakurikuler, projek P5, dan snapshot rapor tersimpan
              dalam satu berkas database SQLite lokal. Lakukan backup berkala ke folder aman atau
              flashdisk sekolah.
            </p>
            <div className="mt-4 rounded-md bg-wan-mist border border-wan-line p-3 flex items-center gap-2 text-xs text-wan-tealDeep font-medium">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Data aman tersimpan lokal tanpa ketergantungan koneksi cloud.</span>
            </div>
          </div>

          <button
            onClick={handleBackup}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-wan-teal hover:bg-wan-tealHover active:bg-wan-tealDown text-wan-ink px-4 py-2.5 text-sm font-semibold transition-colors"
          >
            <HardDriveDownload className="w-4 h-4" /> Ekspor Backup Database (.db)
          </button>
        </div>

        <div className="bg-white rounded-lg border border-wan-line overflow-hidden">
          <div className="px-4 py-3 border-b border-wan-line bg-wan-mist font-display font-bold text-base text-wan-ink">
            Audit Log Aktivitas Lokal ({logs.length})
          </div>
          <div className="max-h-80 overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="bg-wan-mist/70 text-wan-slate border-b border-wan-line">
                <tr>
                  <th className="px-3 py-2 text-left">Pengguna</th>
                  <th className="px-3 py-2 text-left">Aksi</th>
                  <th className="px-3 py-2 text-left">Tabel</th>
                  <th className="px-3 py-2 text-left">Waktu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-wan-line">
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-3 py-6 text-center text-wan-slate">
                      Belum ada catatan aktivitas lokal.
                    </td>
                  </tr>
                ) : (
                  logs.map((l) => (
                    <tr key={l.id}>
                      <td className="px-3 py-2">{l.user_name || "-"}</td>
                      <td className="px-3 py-2 font-semibold text-wan-ink">{l.action}</td>
                      <td className="px-3 py-2 font-mono">{l.table_name}</td>
                      <td className="px-3 py-2 font-mono text-wan-slate">
                        {l.created_at.slice(0, 19).replace("T", " ")}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
