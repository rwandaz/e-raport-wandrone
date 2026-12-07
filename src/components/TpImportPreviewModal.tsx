import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Filter, Search, XCircle } from "lucide-react";
import type { TpImportPreviewData, TpImportPreviewRow } from "../types";
import { ModalDialog } from "./ModalDialog";

interface TpImportPreviewModalProps {
  open: boolean;
  preview: TpImportPreviewData | null;
  subjectName: string;
  gradeLabel: string;
  targetGradeNumber?: number | null;
  activeSemester: number;
  busy?: boolean;
  onClose: () => void;
  onConfirm: (selectedRows: TpImportPreviewRow[]) => void | Promise<void>;
}

export function TpImportPreviewModal({
  open,
  preview,
  subjectName,
  gradeLabel,
  targetGradeNumber,
  activeSemester,
  busy = false,
  onClose,
  onConfirm,
}: TpImportPreviewModalProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [semesterFilter, setSemesterFilter] = useState<"all" | "1" | "2">("all");
  const [tingkatFilter, setTingkatFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "new" | "duplicate">("all");
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());

  const distinctTingkats = useMemo(() => {
    if (!preview) return [] as number[];
    const set = new Set<number>();
    for (const r of preview.rows) {
      if (typeof r.tingkat === "number" && Number.isFinite(r.tingkat)) {
        set.add(r.tingkat);
      }
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [preview]);

  useEffect(() => {
    if (!open || !preview) return;
    setSearchQuery("");
    setSemesterFilter("all");
    setStatusFilter("all");

    const hasTargetGradeRows =
      typeof targetGradeNumber === "number" &&
      distinctTingkats.includes(targetGradeNumber);
    const defaultTingkat =
      distinctTingkats.length > 1 && hasTargetGradeRows
        ? String(targetGradeNumber)
        : "all";
    setTingkatFilter(defaultTingkat);

    const nextSelected = new Set<string>();
    for (const row of preview.rows) {
      if (row.isDuplicate) continue;
      if (
        defaultTingkat !== "all" &&
        String(row.tingkat ?? "") !== defaultTingkat
      ) {
        continue;
      }
      nextSelected.add(row.rowKey);
    }
    setSelectedKeys(nextSelected);
  }, [open, preview, targetGradeNumber, distinctTingkats]);

  const counts = useMemo(() => {
    if (!preview) return { total: 0, fresh: 0, dup: 0 };
    let fresh = 0;
    let dup = 0;
    for (const r of preview.rows) {
      if (r.isDuplicate) dup++;
      else fresh++;
    }
    return { total: preview.rows.length, fresh, dup };
  }, [preview]);

  const filteredRows = useMemo(() => {
    if (!preview) return [] as TpImportPreviewRow[];
    const q = searchQuery.trim().toLowerCase();
    return preview.rows.filter((row) => {
      if (tingkatFilter !== "all" && String(row.tingkat ?? "") !== tingkatFilter) {
        return false;
      }
      if (semesterFilter !== "all" && String(row.semester) !== semesterFilter) {
        return false;
      }
      if (statusFilter === "new" && row.isDuplicate) return false;
      if (statusFilter === "duplicate" && !row.isDuplicate) return false;
      if (q) {
        const hay = `${row.description} ${row.tpCode} ${row.fase ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [preview, tingkatFilter, semesterFilter, statusFilter, searchQuery]);

  const selectedRows = useMemo(() => {
    if (!preview) return [] as TpImportPreviewRow[];
    return preview.rows.filter((r) => !r.isDuplicate && selectedKeys.has(r.rowKey));
  }, [preview, selectedKeys]);

  const otherGradeCount = useMemo(() => {
    if (!preview || typeof targetGradeNumber !== "number") return 0;
    return preview.rows.filter(
      (r) => typeof r.tingkat === "number" && r.tingkat !== targetGradeNumber
    ).length;
  }, [preview, targetGradeNumber]);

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
        if (!r.isDuplicate) next.add(r.rowKey);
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

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      busy={busy}
      maxWidthClass="max-w-5xl"
      title="Review & Filter Impor TP dari Excel"
      subtitle={`File: ${preview.fileName} • Target: ${subjectName} (${gradeLabel}, Semester aktif ${activeSemester})`}
    >
      <div className="space-y-4">
        {/* Ringkasan */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="text-[11px] font-medium text-slate-500">Total di File</div>
            <div className="text-lg font-bold text-[#0A0E16]">{counts.total}</div>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2">
            <div className="text-[11px] font-medium text-emerald-700">TP Baru</div>
            <div className="text-lg font-bold text-emerald-800">{counts.fresh}</div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="text-[11px] font-medium text-slate-500">Sudah Ada (Duplikat)</div>
            <div className="text-lg font-bold text-slate-700">{counts.dup}</div>
          </div>
          <div className="rounded-lg border border-[#0F766E]/30 bg-[#0F766E]/5 px-3 py-2">
            <div className="text-[11px] font-medium text-[#0F766E]">Dipilih Disimpan</div>
            <div className="text-lg font-bold text-[#0F766E]">{selectedRows.length}</div>
          </div>
        </div>

        {/* Peringatan tingkat kelas jika ada TP tingkat lain di file */}
        {otherGradeCount > 0 && typeof targetGradeNumber === "number" && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              File ini memuat <strong>{otherGradeCount}</strong> TP dengan kolom Tingkat berbeda dari{" "}
              <strong>{gradeLabel}</strong>. Gunakan filter Tingkat di bawah untuk memastikan hanya TP tingkat yang sesuai yang Anda centang.
            </div>
          </div>
        )}

        {/* Toolbar Filter */}
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 mr-1">
              <Filter className="w-3.5 h-3.5 text-[#0F766E]" />
              Filter Data:
            </div>

            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari deskripsi TP atau kode..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30"
              />
            </div>

            {distinctTingkats.length > 0 && (
              <select
                value={tingkatFilter}
                onChange={(e) => setTingkatFilter(e.target.value)}
                className="text-xs rounded-md border border-slate-300 bg-white px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30"
              >
                <option value="all">Semua Tingkat ({preview.rows.length})</option>
                {distinctTingkats.map((t) => (
                  <option key={t} value={String(t)}>
                    Kelas {t}
                  </option>
                ))}
              </select>
            )}

            <select
              value={semesterFilter}
              onChange={(e) => setSemesterFilter(e.target.value as "all" | "1" | "2")}
              className="text-xs rounded-md border border-slate-300 bg-white px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30"
            >
              <option value="all">Semua Semester</option>
              <option value="1">Semester 1 (Ganjil)</option>
              <option value="2">Semester 2 (Genap)</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as "all" | "new" | "duplicate")}
              className="text-xs rounded-md border border-slate-300 bg-white px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30"
            >
              <option value="all">Semua Status ({counts.total})</option>
              <option value="new">TP Baru ({counts.fresh})</option>
              <option value="duplicate">Duplikat ({counts.dup})</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/80 text-xs">
            <span className="text-slate-600">
              Menampilkan <strong>{filteredRows.length}</strong> dari {counts.total} TP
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

        {/* Tabel Review */}
        <div className="max-h-[48vh] overflow-auto rounded-lg border border-slate-200">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-slate-100 sticky top-0 z-10 text-slate-700">
              <tr className="border-b border-slate-200">
                <th className="px-3 py-2 text-center w-10">Pilih</th>
                <th className="px-3 py-2 text-left w-20">Kode</th>
                <th className="px-3 py-2 text-center w-24">Tingkat / Fase</th>
                <th className="px-3 py-2 text-center w-20">Sem</th>
                <th className="px-3 py-2 text-left">Deskripsi Tujuan Pembelajaran</th>
                <th className="px-3 py-2 text-center w-28">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    Tidak ada TP yang cocok dengan filter saat ini.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const checked = !row.isDuplicate && selectedKeys.has(row.rowKey);
                  return (
                    <tr
                      key={row.rowKey}
                      className={
                        row.isDuplicate
                          ? "bg-slate-50/70 text-slate-400"
                          : checked
                          ? "bg-emerald-50/30 hover:bg-emerald-50/60"
                          : "hover:bg-slate-50"
                      }
                    >
                      <td className="px-3 py-2 text-center">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={row.isDuplicate || busy}
                          onChange={() => toggleRow(row.rowKey)}
                          className="h-4 w-4 accent-[#0F766E] rounded cursor-pointer disabled:cursor-not-allowed"
                        />
                      </td>
                      <td className="px-3 py-2 font-mono font-semibold text-slate-700">
                        {row.tpCode}
                      </td>
                      <td className="px-3 py-2 text-center text-slate-600">
                        {row.tingkat ? `Kls ${row.tingkat}` : "-"}
                        {row.fase ? ` (${row.fase})` : ""}
                      </td>
                      <td className="px-3 py-2 text-center font-medium text-slate-700">
                        Sem {row.semester}
                      </td>
                      <td className="px-3 py-2 text-slate-800 leading-relaxed">
                        {row.description}
                      </td>
                      <td className="px-3 py-2 text-center">
                        {row.isDuplicate ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-200 text-slate-600">
                            Duplikat
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-100 text-emerald-800">
                            TP Baru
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

        {/* Footer Konfirmasi */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
          <div className="text-xs text-slate-600">
            Data belum disimpan sebelum Anda menekan tombol konfirmasi.{" "}
            {counts.fresh > 0 && (
              <span>
                Terpilih <strong>{selectedRows.length}</strong> TP baru untuk ditambahkan.
              </span>
            )}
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
              onClick={() => void onConfirm(selectedRows)}
              disabled={busy || selectedRows.length === 0}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#0F766E] text-white hover:bg-[#0D655E] disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {busy
                ? "Menyimpan Impor..."
                : `Konfirmasi & Simpan Impor (${selectedRows.length} TP)`}
            </button>
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}
