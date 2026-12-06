import { useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  History,
  Loader2,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { triggerExcelDownload } from "../api/webApi";
import { base64ToArrayBuffer } from "../utils/eraporExtensionBridge";
import {
  downloadRestorePointJson,
  MAX_RESTORE_STEPS,
  type RestorePointRecord,
} from "../utils/eraporSyncHistory";
import { ConfirmDialog } from "./ConfirmDialog";

interface SyncHistoryConsoleProps {
  records: RestorePointRecord[];
  activeClassId?: string | null;
  busy?: boolean;
  wandroneLocked?: boolean;
  onRollback: (record: RestorePointRecord) => void | Promise<void>;
  onClearAll: () => void | Promise<void>;
}

export function SyncHistoryConsole({
  records,
  activeClassId = null,
  busy = false,
  wandroneLocked = false,
  onRollback,
  onClearAll,
}: SyncHistoryConsoleProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [downloadErr, setDownloadErr] = useState<string | null>(null);
  const [pendingRollback, setPendingRollback] = useState<{
    record: RestorePointRecord;
    newerStepsCount: number;
  } | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  function handleDownloadEraporRestoreExcel(rec: RestorePointRecord) {
    if (!rec.eraporRollback?.originalTemplateBase64) return;
    setDownloadErr(null);
    try {
      const buf = base64ToArrayBuffer(rec.eraporRollback.originalTemplateBase64);
      triggerExcelDownload(
        buf,
        rec.eraporRollback.fileName || `restore_erapor_langkah_${rec.stepNumber}.xlsx`
      );
    } catch {
      setDownloadErr(
        `File cadangan Excel Langkah #${rec.stepNumber} tidak dapat didekode (kemungkinan terpotong di penyimpanan lokal browser).`
      );
    }
  }

  return (
    <div className="rounded-xl bg-white border border-[#D6DCE5] p-4 sm:p-5 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D6DCE5] pb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#0A0E16] text-[#2DD4BF] flex items-center justify-center shrink-0">
            <History className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-display font-bold text-sm sm:text-base text-wan-ink">
              Konsol Riwayat &amp; Pemulihan (Rollback)
            </h3>
            <p className="text-[11px] text-wan-slate">
              Menyimpan otomatis hingga <strong>{MAX_RESTORE_STEPS} langkah krusial terakhir</strong>{" "}
              agar Anda bisa mengembalikan data jika terjadi kesalahan.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="h-8 inline-flex items-center rounded-full bg-[#CCFBF1] border border-[#2DD4BF] px-3 text-xs font-bold text-[#0F766E]">
            Tersimpan {records.length} / {MAX_RESTORE_STEPS} Langkah
          </span>
          {records.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmClearOpen(true)}
              className="inline-flex items-center gap-1 h-8 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 px-2.5 text-xs font-semibold text-rose-700 disabled:opacity-50"
            >
              {confirmClearOpen && busy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Trash2 className="w-3.5 h-3.5" />
              )}
              {confirmClearOpen && busy ? "Membersihkan..." : "Bersihkan"}
            </button>
          )}
        </div>
      </div>

      {/* Keterangan Indikator Riwayat */}
      <div className="flex flex-wrap gap-3 text-[11px] text-wan-slate bg-[#F3F5F8] border border-[#D6DCE5] rounded-lg px-3 py-2">
        <span>
          <strong>📥 Tarik ke E-Raport WanDrone:</strong> Mengubah data di E-Raport WanDrone; bisa dikembalikan 1-klik.
        </span>
        <span>
          <strong>📤 Kirim ke E-Raport Dapodik:</strong> Mengirim data ke Tab E-Raport Dapodik; nilai lama tersimpan untuk pemulihan.
        </span>
        <span>
          <strong>↩️ Rollback:</strong> Catatan pemulihan yang pernah dijalankan.
        </span>
      </div>

      {downloadErr && (
        <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 flex items-center justify-between gap-2">
          <span>{downloadErr}</span>
          <button
            type="button"
            onClick={() => setDownloadErr(null)}
            className="text-rose-700 font-bold hover:underline"
          >
            Tutup
          </button>
        </div>
      )}

      {records.length === 0 ? (
        <div className="rounded-lg bg-[#F3F5F8] border border-[#D6DCE5] p-5 text-center text-xs text-wan-slate">
          Belum ada riwayat langkah sinkronisasi. Setiap aksi <strong>Ambil (Pull)</strong> atau{" "}
          <strong>Kirim (Push)</strong> akan otomatis tercatat di sini lengkap dengan titik
          pemulihan.
        </div>
      ) : (
        <div className="space-y-2.5">
          {records.map((rec, idx) => {
            const isExpanded = expandedId === rec.id;
            const badgeStyle =
              rec.direction === "pull"
                ? "bg-teal-100 text-teal-900 border-teal-300"
                : rec.direction === "push"
                ? "bg-indigo-100 text-indigo-900 border-indigo-300"
                : "bg-amber-100 text-amber-900 border-amber-300";
            const badgeText =
              rec.direction === "pull"
                ? "📥 Tarik ke E-Raport WanDrone"
                : rec.direction === "push"
                ? "📤 Kirim ke E-Raport Dapodik"
                : "↩️ Rollback";

            return (
              <div
                key={rec.id}
                className="rounded-lg border border-[#D6DCE5] bg-[#F3F5F8]/50 overflow-hidden"
              >
                <div className="p-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="h-6 inline-flex items-center font-mono text-[11px] font-bold rounded bg-[#0A0E16] text-[#2DD4BF] px-2">
                        Langkah #{rec.stepNumber}
                      </span>
                      <span
                        className={`h-6 inline-flex items-center rounded-full border px-2.5 text-[11px] font-bold ${badgeStyle}`}
                      >
                        {badgeText}
                      </span>
                      {activeClassId && rec.classId && rec.classId !== activeClassId && (
                        <span className="h-6 inline-flex items-center rounded-full bg-amber-100 border border-amber-300 text-amber-900 px-2 text-[10px] font-bold">
                          Kelas Lain: {rec.className}
                        </span>
                      )}
                      {rec.rolledBackAt && (
                        <span className="h-6 inline-flex items-center rounded-full bg-slate-200 text-slate-700 px-2 text-[10px] font-bold">
                          Sudah Di-Rollback ({new Date(rec.rolledBackAt).toLocaleTimeString("id-ID")})
                        </span>
                      )}
                      <span className="text-[11px] text-wan-slate">
                        {new Date(rec.createdAt).toLocaleString("id-ID")}
                      </span>
                    </div>

                    <div className="font-bold text-xs sm:text-sm text-wan-ink">
                      {rec.title}
                    </div>
                    <div className="text-xs text-wan-slate">{rec.summary}</div>
                    <div className="text-[11px] text-wan-slate">
                      Kelas: <strong>{rec.className}</strong>
                      {rec.subjectName ? (
                        <>
                          {" "}
                          · Mapel: <strong>{rec.subjectName}</strong>
                        </>
                      ) : null}{" "}
                      · {rec.academicYearLabel} · {rec.eraporOrigin}
                    </div>
                    {!rec.canAutoRollback && rec.rollbackLimitNote && (
                      <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1 mt-1">
                        Catatan: {rec.rollbackLimitNote}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : rec.id)}
                      className="inline-flex items-center gap-1 h-8 rounded-lg border border-[#D6DCE5] bg-white hover:bg-slate-100 px-2.5 text-xs font-semibold text-wan-ink"
                    >
                      {isExpanded ? (
                        <>
                          <ChevronUp className="w-3.5 h-3.5" />
                          Tutup Detail
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-3.5 h-3.5" />
                          Detail ({rec.diffItems.length})
                        </>
                      )}
                    </button>

                    {rec.canAutoRollback && (
                        <button
                          type="button"
                          disabled={
                            busy ||
                            Boolean(rec.rolledBackAt) ||
                            (wandroneLocked && rec.direction === "pull")
                          }
                          title={
                            rec.rolledBackAt
                              ? "Langkah ini sudah pernah di-rollback sebelumnya."
                              : wandroneLocked && rec.direction === "pull"
                              ? "Semester berstatus terkunci — rollback data E-Raport WanDrone dinonaktifkan."
                              : undefined
                          }
                          onClick={() =>
                            setPendingRollback({ record: rec, newerStepsCount: idx })
                          }
                          className="inline-flex items-center gap-1.5 h-8 rounded-lg bg-amber-500 hover:bg-amber-600 text-white px-3 text-xs font-bold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {pendingRollback?.record.id === rec.id && busy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <RotateCcw className="w-3.5 h-3.5" />
                          )}
                          {pendingRollback?.record.id === rec.id && busy
                            ? "Memulihkan..."
                            : rec.rolledBackAt
                            ? "Sudah Di-Rollback"
                            : "Rollback ke Sebelum Ini"}
                        </button>
                    )}

                    {rec.eraporRollback?.originalTemplateBase64 && (
                      <button
                        type="button"
                        onClick={() => handleDownloadEraporRestoreExcel(rec)}
                        className="inline-flex items-center gap-1 h-8 rounded-lg border border-[#0F766E] bg-white hover:bg-[#CCFBF1] px-2.5 text-xs font-semibold text-[#0F766E]"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        Excel Lama
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => downloadRestorePointJson(rec)}
                      className="inline-flex items-center gap-1 h-8 rounded-lg border border-[#D6DCE5] bg-white hover:bg-slate-100 px-2.5 text-xs font-semibold text-wan-ink"
                    >
                      <Download className="w-3.5 h-3.5" />
                      .json
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="border-t border-[#D6DCE5] bg-white p-3">
                    {rec.diffItems.length === 0 ? (
                      <div className="text-xs text-wan-slate">
                        Tidak ada rincian baris yang tercatat pada langkah ini.
                      </div>
                    ) : (
                      <div className="overflow-x-auto max-h-64 overflow-y-auto rounded border border-[#D6DCE5]">
                        <table className="w-full text-xs text-left">
                          <thead className="bg-[#0A0E16] text-[#E8EEF4] sticky top-0">
                            <tr>
                              <th className="px-3 py-1.5">Item / Siswa</th>
                              <th className="px-3 py-1.5">Sebelum Langkah Ini</th>
                              <th className="px-3 py-1.5">Sesudah Langkah Ini</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#D6DCE5]">
                            {rec.diffItems.map((d, i) => (
                              <tr key={i}>
                                <td className="px-3 py-1.5">
                                  <div className="font-semibold text-wan-ink">{d.label}</div>
                                  {d.sublabel && (
                                    <div className="text-[11px] text-wan-slate font-mono">
                                      {d.sublabel}
                                    </div>
                                  )}
                                </td>
                                <td className="px-3 py-1.5 text-wan-slate">{d.beforeText}</td>
                                <td className="px-3 py-1.5 font-semibold text-[#0F766E]">
                                  {d.afterText}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Rollback Confirm Dialog */}
      <ConfirmDialog
        open={pendingRollback !== null}
        title="Konfirmasi Rollback / Restore Data"
        message={
          pendingRollback
            ? `Anda akan mengembalikan kondisi data ke keadaan SEBELUM Langkah #${pendingRollback.record.stepNumber} (${pendingRollback.record.title}).`
            : ""
        }
        details={
          pendingRollback
            ? [
                pendingRollback.record.direction === "pull"
                  ? "Data di aplikasi E-Raport WanDrone (siswa/TP/nilai/kehadiran yang diubah atau ditambah pada langkah tersebut) akan dikembalikan ke kondisi sebelumnya."
                  : pendingRollback.record.dataType === "ekskul"
                  ? "Salinan template Ekstrakurikuler E-Raport Dapodik lama sebelum ditimpa akan dikirim ulang ke Tab E-Raport Dapodik (pastikan Tab E-Raport Dapodik sedang login dan berada pada halaman Import Ekstrakurikuler)."
                  : "Salinan template Nilai E-Raport Dapodik lama sebelum ditimpa akan dikirim ulang ke Tab E-Raport Dapodik (pastikan Tab E-Raport Dapodik sedang login pada halaman Import Nilai mapel terkait).",
                ...(activeClassId &&
                pendingRollback.record.classId &&
                pendingRollback.record.classId !== activeClassId
                  ? [
                      `PERHATIAN: Riwayat ini berasal dari kelas "${pendingRollback.record.className}", berbeda dari kelas yang sedang aktif saat ini.`,
                    ]
                  : []),
                ...(pendingRollback.newerStepsCount > 0
                  ? [
                      `PERHATIAN: Terdapat ${pendingRollback.newerStepsCount} langkah lebih baru setelah titik ini. Rollback tetap aman karena hanya memulihkan bagian yang tersimpan pada titik tersebut.`,
                    ]
                  : []),
                "Proses rollback ini juga akan tercatat sebagai langkah baru di Konsol Riwayat.",
              ]
            : undefined
        }
        confirmLabel="Ya, Rollback Sekarang"
        cancelLabel="Batal"
        tone="warning"
        busy={busy}
        onConfirm={() => {
          if (!pendingRollback) return;
          const rec = pendingRollback.record;
          setPendingRollback(null);
          onRollback(rec);
        }}
        onCancel={() => setPendingRollback(null)}
      />

      {/* Clear History Dialog */}
      <ConfirmDialog
        open={confirmClearOpen}
        title="Bersihkan Semua Riwayat Langkah"
        message="Yakin ingin menghapus seluruh daftar 20 titik pemulihan dari browser ini?"
        details={[
          "Menghapus riwayat tidak mengubah nilai di E-Raport WanDrone maupun di E-Raport Dapodik, tetapi Anda tidak lagi bisa melakukan 1-klik rollback untuk langkah-langkah sebelumnya.",
        ]}
        confirmLabel="Ya, Bersihkan Riwayat"
        cancelLabel="Batal"
        tone="danger"
        busy={busy}
        onConfirm={() => {
          setConfirmClearOpen(false);
          onClearAll();
        }}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </div>
  );
}
