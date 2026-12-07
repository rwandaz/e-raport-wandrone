import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Filter, Search, XCircle } from "lucide-react";
import type { GradebookImportPreviewData, GradebookImportPreviewRow } from "../types";
import { ModalDialog } from "./ModalDialog";

interface GradebookImportPreviewModalProps {
  open: boolean;
  preview: GradebookImportPreviewData | null;
  subjectName: string;
  classNameLabel?: string;
  busy?: boolean;
  onClose: () => void;
  onConfirm: (params: {
    selectedRows: GradebookImportPreviewRow[];
    totalRows: number;
    errorMessages: string[];
    skippedCount: number;
  }) => void | Promise<void>;
}

export function GradebookImportPreviewModal({
  open,
  preview,
  subjectName,
  classNameLabel,
  busy = false,
  onClose,
  onConfirm,
}: GradebookImportPreviewModalProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "new" | "changed" | "same" | "error"
  >("all");
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!open || !preview) return;
    setSearchQuery("");
    setStatusFilter("all");
    const next = new Set<string>();
    for (const r of preview.rows) {
      if (r.status === "new" || r.status === "changed") {
        next.add(r.rowKey);
      }
    }
    setSelectedKeys(next);
  }, [open, preview]);

  const counts = useMemo(() => {
    const out = { total: 0, newCount: 0, changed: 0, same: 0, error: 0 };
    if (!preview) return out;
    out.total = preview.rows.length;
    for (const r of preview.rows) {
      if (r.status === "new") out.newCount++;
      else if (r.status === "changed") out.changed++;
      else if (r.status === "same") out.same++;
      else out.error++;
    }
    return out;
  }, [preview]);

  const filteredRows = useMemo(() => {
    if (!preview) return [] as GradebookImportPreviewRow[];
    const q = searchQuery.trim().toLowerCase();
    return preview.rows.filter((row) => {
      if (statusFilter !== "all" && row.status !== statusFilter) return false;
      if (q) {
        const hay = `${row.studentName} ${row.nisn ?? ""} ${row.errorReason ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [preview, statusFilter, searchQuery]);

  const selectedRows = useMemo(() => {
    if (!preview) return [] as GradebookImportPreviewRow[];
    return preview.rows.filter(
      (r) => r.status !== "error" && Boolean(r.studentEnrollmentId) && selectedKeys.has(r.rowKey)
    );
  }, [preview, selectedKeys]);

  const errorMessages = useMemo(() => {
    if (!preview) return [] as string[];
    return preview.rows
      .filter((r) => r.status === "error")
      .map((r) => `Baris ${r.rowIndex} (${r.studentName}): ${r.errorReason || "Data tidak valid."}`);
  }, [preview]);

  const toggleRow = (rowKey: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(rowKey)) next.delete(rowKey);
      else next.add(rowKey);
      return next;
    });
  };

  const selectAllVisible = () => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      for (const r of filteredRows) {
        if (r.status !== "error" && r.studentEnrollmentId) {
          next.add(r.rowKey);
        }
      }
      return next;
    });
  };

  const clearAllVisible = () => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      for (const r of filteredRows) {
        next.delete(r.rowKey);
      }
      return next;
    });
  };

  if (!preview) return null;

  const validTotal = counts.newCount + counts.changed + counts.same;

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      busy={busy}
      maxWidthClass="max-w-5xl"
      title="Review & Filter Impor Buku Nilai"
      subtitle={`File: ${preview.fileName} • Mapel: ${subjectName}${classNameLabel ? ` • Kelas: ${classNameLabel}` : ""}`}
    >
      <div className="space-y-4">
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-700">
          <span className="font-semibold">Kolom Penilaian Cocok ({preview.matchedColumns.length}): </span>
          {preview.matchedColumns.map((c) => `${c.title} (${c.category})`).join(", ")}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="text-[11px] font-medium text-slate-500">Total Baris</div>
            <div className="text-lg font-bold text-[#0A0E16]">{counts.total}</div>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2">
            <div className="text-[11px] font-medium text-emerald-700">Skor Baru</div>
            <div className="text-lg font-bold text-emerald-800">{counts.newCount}</div>
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
            <div className="text-[11px] font-medium text-amber-700">Ada Perubahan</div>
            <div className="text-lg font-bold text-amber-800">{counts.changed}</div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="text-[11px] font-medium text-slate-500">Sama / Error</div>
            <div className="text-lg font-bold text-slate-700">
              {counts.same} / <span className={counts.error > 0 ? "text-rose-600" : ""}>{counts.error}</span>
            </div>
          </div>
          <div className="rounded-lg border border-[#0F766E]/30 bg-[#0F766E]/5 px-3 py-2">
            <div className="text-[11px] font-medium text-[#0F766E]">Dipilih Disimpan</div>
            <div className="text-lg font-bold text-[#0F766E]">{selectedRows.length}</div>
          </div>
        </div>

        {counts.error > 0 && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-rose-900">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              Ada <strong>{counts.error}</strong> baris bermasalah yang otomatis dilewati saat penyimpanan.
            </div>
          </div>
        )}

        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 mr-1">
              <Filter className="w-3.5 h-3.5 text-[#0F766E]" />
              Filter Data:
            </div>

            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama siswa atau NISN..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as "all" | "new" | "changed" | "same" | "error")
              }
              className="text-xs rounded-md border border-slate-300 bg-white px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30"
            >
              <option value="all">Semua Status ({counts.total})</option>
              <option value="new">Skor Baru ({counts.newCount})</option>
              <option value="changed">Ada Perubahan ({counts.changed})</option>
              <option value="same">Sama ({counts.same})</option>
              <option value="error">Error ({counts.error})</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/80 text-xs">
            <span className="text-slate-600">
              Menampilkan <strong>{filteredRows.length}</strong> dari {counts.total} siswa
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={selectAllVisible}
                disabled={busy}
                className="px-2.5 py-1 rounded border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 font-medium inline-flex items-center gap-1"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Pilih Semua Tampil
              </button>
              <button
                type="button"
                onClick={clearAllVisible}
                disabled={busy}
                className="px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 font-medium inline-flex items-center gap-1"
              >
                <XCircle className="w-3.5 h-3.5" />
                Lewati Semua Tampil
              </button>
            </div>
          </div>
        </div>

        <div className="max-h-[46vh] overflow-auto rounded-lg border border-slate-200">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-slate-100 sticky top-0 z-10 text-slate-700">
              <tr className="border-b border-slate-200">
                <th className="px-3 py-2 text-center w-10">Pilih</th>
                <th className="px-3 py-2 text-center w-14">Absen</th>
                <th className="px-3 py-2 text-left w-52">Nama Siswa / NISN</th>
                <th className="px-3 py-2 text-left">Ringkasan Perubahan Skor</th>
                <th className="px-3 py-2 text-center w-28">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    Tidak ada baris Buku Nilai yang cocok dengan filter saat ini.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const isErr = row.status === "error" || !row.studentEnrollmentId;
                  const checked = !isErr && selectedKeys.has(row.rowKey);
                  const changedScores = row.scores.filter((s) => s.changed);
                  return (
                    <tr
                      key={row.rowKey}
                      className={
                        isErr
                          ? "bg-rose-50/40 text-rose-900"
                          : checked
                          ? "bg-emerald-50/30 hover:bg-emerald-50/60"
                          : "hover:bg-slate-50"
                      }
                    >
                      <td className="px-3 py-2 text-center">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={isErr || busy}
                          onChange={() => toggleRow(row.rowKey)}
                          className="h-4 w-4 accent-[#0F766E] rounded cursor-pointer disabled:cursor-not-allowed"
                        />
                      </td>
                      <td className="px-3 py-2 text-center text-slate-600 font-mono">
                        {row.attendanceNumber ?? `B${row.rowIndex}`}
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-semibold text-[#0A0E16]">{row.studentName}</div>
                        {row.nisn && (
                          <div className="text-[11px] text-slate-500">NISN {row.nisn}</div>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {isErr ? (
                          <span className="text-rose-700 font-medium">{row.errorReason}</span>
                        ) : changedScores.length === 0 ? (
                          <span className="text-slate-400">Semua kolom sama dengan skor tersimpan</span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {changedScores.map((s) => (
                              <span
                                key={s.assessmentId}
                                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-mono text-slate-700"
                              >
                                <span className="font-sans font-semibold text-slate-800">
                                  {s.title}:
                                </span>
                                <span className="text-slate-400">{s.oldScore ?? "-"}</span>
                                <span>→</span>
                                <span className="font-bold text-[#0F766E]">
                                  {s.newScore ?? "kosong"}
                                </span>
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2 text-center">
                        {row.status === "new" && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-100 text-emerald-800">
                            Baru
                          </span>
                        )}
                        {row.status === "changed" && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-100 text-amber-800">
                            Berubah ({row.changedCount})
                          </span>
                        )}
                        {row.status === "same" && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600">
                            Sama
                          </span>
                        )}
                        {row.status === "error" && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-rose-100 text-rose-800">
                            Error
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
          <div className="text-xs text-slate-600">
            Skor Buku Nilai belum disimpan sebelum Anda menekan tombol konfirmasi. Terpilih{" "}
            <strong>{selectedRows.length}</strong> dari {validTotal} siswa valid.
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() =>
                void onConfirm({
                  selectedRows,
                  totalRows: preview.rows.length,
                  errorMessages,
                  skippedCount: Math.max(0, validTotal - selectedRows.length),
                })
              }
              disabled={busy || selectedRows.length === 0}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#0F766E] text-white hover:bg-[#0D655E] disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {busy
                ? "Menyimpan Impor..."
                : `Konfirmasi & Simpan Impor (${selectedRows.length} Siswa)`}
            </button>
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}
