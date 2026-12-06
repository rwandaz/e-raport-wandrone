import { useEffect, useId } from "react";
import { HelpCircle, X } from "lucide-react";
import type { PageId } from "../types";

export const PAGE_HELP_GUIDES: Record<
  PageId,
  {
    title: string;
    summary: string;
    steps: string[];
    tip?: string;
  }
> = {
  dashboard: {
    title: "Panduan Dashboard Rapor Guru SD",
    summary: "Pantau progres kelengkapan data kelas, nilai, kokurikuler, ekstrakurikuler, hingga arsip rapor semester dalam satu layar.",
    steps: [
      "Pastikan Profil Guru & Kelas serta Data Siswa sudah terisi pada kartu ringkasan.",
      "Ikuti daftar Panduan Alur Penyusunan Rapor dari nomor 1 sampai 5 secara berurutan.",
      "Klik tombol Kerjakan pada langkah mana pun untuk langsung menuju menu terkait.",
    ],
  },
  school: {
    title: "Panduan Profil Guru, Sekolah & Kelas Aktif",
    summary: "Atur identitas Anda sebagai wali kelas dan kop sekolah dasar untuk cetakan rapor.",
    steps: [
      "Isi Nama Wali Kelas, NIP (jika ada), lalu pilih Tingkat Kelas SD (1–6) dan Label Kelas (misal: 6B).",
      "Lengkapi Nama Sekolah, NPSN, Alamat, dan Nama/NIP Kepala Sekolah untuk tanda tangan rapor.",
      "Klik Simpan; Fase A/B/C akan terdeteksi otomatis di menu CP & TP serta Input Nilai.",
    ],
  },
  academic_years: {
    title: "Panduan Tahun Ajaran & Kunci Rapor",
    summary: "Kelola paket tahun ajaran (Semester 1 & 2), semester aktif, tanggal pembagian rapor, dan penguncian nilai.",
    steps: [
      "Gunakan form di atas untuk menambah Paket 1 Tahun Ajaran (otomatis membuat Semester 1 & Semester 2) lalu aktifkan semester berjalan.",
      "Gunakan tombol Kunci Nilai jika seluruh nilai sudah final agar tidak berubah saat cetak.",
      "Tahun ajaran atau semester non-aktif dapat dihapus menggunakan ikon tempat sampah jika sudah tidak dipakai.",
    ],
  },
  students: {
    title: "Panduan Daftar Peserta Didik",
    summary: "Kelola daftar siswa di kelas aktif Anda secara manual, Template Excel, atau langsung dari file E-Daport Dapodik.",
    steps: [
      "Klik '+ Tambah Siswa' untuk mengisi biodata siswa satu per satu.",
      "Untuk impor atau ekspor massal, buka menu 'Impor / Ekspor' di kanan atas untuk memilih 'Impor dari E-Daport Dapodik (.xlsx)', 'Impor Excel Template (.xlsx)', 'Ekspor Data Siswa', atau 'Unduh Template Kosong'.",
      "Pastikan NISN terisi akurat agar pencocokan nilai saat ekspor ke E-Daport Dapodik berjalan otomatis.",
    ],
  },
  subjects: {
    title: "Panduan Mata Pelajaran",
    summary: "Atur daftar mata pelajaran yang diajarkan di kelas Anda lengkap dengan kode Dapodik.",
    steps: [
      "Gunakan panel Template Mata Pelajaran SD di samping kanan untuk menambahkan mata pelajaran umum/projek dalam 1 klik (template otomatis hilang bila mata pelajaran sudah ada).",
      "Atau ketik Kode, Kode Dapodik (opsional), Nama Mata Pelajaran, dan Kelompok pada form di sebelah kiri.",
    ],
  },
  cp_tp: {
    title: "Panduan CP & TP (Satu Arah)",
    summary: "Susun Tujuan Pembelajaran (TP) dari Capaian Pembelajaran resmi maupun CP mandiri, maksimal 100 karakter agar kompatibel dengan E-Daport Dapodik.",
    steps: [
      "Pilih Mata Pelajaran melalui dropdown di atas. Pantau indikator progres mata pelajaran mana yang sudah/belum memiliki TP.",
      "Masuk ke tab 'Susun TP dari CP' (atau jelajahi terlebih dahulu di 'Eksplorasi Katalog CP'), pilih/buat CP lalu klik Buat Draf TP dan Simpan.",
      "Klik baris TP di 'Daftar TP Tersimpan' untuk melihat rumusan TP beserta CP asalnya, atau ubah dan hapus langsung dari tabel.",
    ],
    tip: "Jika Anda memilih CP dari Fase yang berbeda dengan kelas aktif Anda, aplikasi akan memberi peringatan konfirmasi terlebih dahulu.",
  },
  input_nilai: {
    title: "Panduan Input & Pengolahan Nilai Intrakurikuler",
    summary: "Masukkan nilai rapor siswa secara langsung di tab Nilai Akhir Rapor, atau olah terlebih dahulu dari nilai harian/sumatif di tab Olah Nilai Sumatif (opsional).",
    steps: [
      "Tab Nilai Akhir Rapor (Default): Pilih mata pelajaran, isi nilai 0–100, centang TP Optimal (T) dan TP Perlu Peningkatan (R) (nilai 100 cukup T tanpa R), lalu klik Simpan Semua Nilai.",
      "Tab Olah Nilai Sumatif (Opsional): Klik 'Buat Kolom dari TP' atau 'Tambah Penilaian' untuk mengisi nilai SLM (per TP), STS, SAS, maupun Formatif (hanya pantauan, tidak masuk angka rapor).",
      "Atur rumus (Rata-rata Sumatif atau Pembobotan) dan acuan interval KKTP, lalu klik 'Terapkan ke Nilai Akhir Rapor' agar nilai akhir & rekomendasi T/R terisi otomatis. Anda juga dapat mencetak Daftar Nilai A4 atau mengunduh Excel Buku Nilai.",
    ],
    tip: "Keterangan singkatan: TP = Tujuan Pembelajaran, SLM = Sumatif Lingkup Materi, STS = Sumatif Tengah Semester, SAS = Sumatif Akhir Semester, KKTP = Kriteria Ketercapaian TP, T = Tercapai Optimal, R = Perlu Peningkatan.",
  },
  kokurikuler: {
    title: "Panduan Kokurikuler SD (8 Dimensi)",
    summary: "Catat kegiatan kokurikuler berdasarkan 8 Dimensi Profil Lulusan Panduan Kemendikdasmen 2025/2026.",
    steps: [
      "Buat kegiatan kokurikuler baru dengan memilih Bentuk Kegiatan, Tema, Nama Kegiatan, serta Dimensi fokusnya.",
      "Isi capaian rubrik setiap siswa (MB / SB / BSH / SAB) dan deskripsi perkembangan yang terlihat.",
      "Jangan lupa klik Simpan Asesmen Kokurikuler setelah mengisi tabel.",
    ],
  },
  ekstrakurikuler: {
    title: "Panduan Nilai Ekstrakurikuler",
    summary: "Kelola master kegiatan ekstrakurikuler sekolah dan catat predikat keaktifan siswa.",
    steps: [
      "Tambahkan nama ekstrakurikuler jika belum ada pada panel Master Ekstrakurikuler.",
      "Pilih Nama Siswa, Ekstrakurikuler, Predikat, dan Keterangan lalu klik Simpan Nilai Ekstrakurikuler.",
    ],
  },
  kehadiran: {
    title: "Panduan Kehadiran & Catatan Wali Kelas",
    summary: "Catat jumlah hari Sakit, Izin, Alpa, Catatan Wali Kelas, serta Status Kenaikan/Kelulusan.",
    steps: [
      "Isi angka ketidakhadiran (0 atau lebih) dan catatan perkembangan siswa pada masing-masing baris.",
      "Pada Semester 2 (Genap), pilih Status Kenaikan Kelas atau Kelulusan (Kelas 6).",
      "Klik Simpan Kehadiran & Catatan untuk memperbarui cetakan rapor.",
    ],
  },
  rapor_semester: {
    title: "Panduan Rapor Akhir Semester (SAS)",
    summary: "Pratinjau, finalisasi arsip, dan cetak rapor PDF siap tanda tangan 3 pihak.",
    steps: [
      "Pilih nama siswa pada dropdown untuk meninjau seluruh bagian A–E rapor.",
      "Buka menu 'Finalisasi & Massal' untuk memfinalisasi arsip siswa aktif, memfinalisasi seluruh siswa, atau mencetak semua rapor sekaligus.",
      "Klik 'Cetak / PDF' untuk mencetak atau menyimpan rapor siswa yang sedang tampil sebagai PDF A4.",
    ],
  },
  rekap_nilai: {
    title: "Panduan Rekapitulasi Nilai Kelas (Leger)",
    summary: "Lihat perbandingan nilai seluruh mata pelajaran, rata-rata kelas, dan peringkat otomatis siswa.",
    steps: [
      "Siswa yang belum memiliki nilai sama sekali ditandai '-' dan belum masuk peringkat.",
      "Klik Unduh Excel Leger untuk menyimpan rekap bergaris rapi, atau Cetak Leger.",
    ],
  },
  buku_induk: {
    title: "Panduan Buku Induk Peserta Didik",
    summary: "Lacak riwayat nilai rata-rata, kehadiran, dan status finalisasi rapor siswa lintas semester.",
    steps: [
      "Pilih nama siswa pada dropdown di atas untuk melihat rekam jejak akademik per semester.",
    ],
  },
  erapor_live_sync: {
    title: "Panduan Sinkronisasi Live 2-Tab",
    summary: "Tarik dan kirim data langsung antara E-Raport WanDrone dan Tab E-Daport Dapodik (localhost atau Radmin VPN) di latar belakang dengan proteksi konflik & riwayat 20 langkah.",
    steps: [
      "Pasang Ekstensi WanDrone Bridge (.zip) 1 kali melalui tombol Panduan Pasang lalu klik Refresh.",
      "Login 1 kali di Tab E-Daport Dapodik sebelah (boleh tetap di dashboard tanpa bolak-balik pindah menu).",
      "Di E-Raport WanDrone, pilih tab Ambil Data, Kirim Data, atau Cek Kesesuaian Data, pilih jenis data (dan mapel jika TP/Nilai), lalu periksa pratinjau sebelum Simpan/Kirim.",
    ],
    tip: "Semua prasyarat seperti kunci semester, sesi tab, kecocokan mapel, dan kelengkapan siswa saling mengunci otomatis agar data aman dari salah kirim.",
  },
  erapor_export: {
    title: "Panduan E-Daport Dapodik (Ekspor Siap Unggah)",
    summary: "Unduh file Excel TP, Nilai, Ekstrakurikuler, Kehadiran, dan Rekap Kokurikuler yang kompatibel 100% dengan E-Daport Dapodik Kemendikdasmen.",
    steps: [
      "Bagian 1 (TP): Klik langsung Unduh pada setiap mata pelajaran untuk mendapatkan file f_tp_*.xlsx (maksimal 100 karakter, siap unggah ke /tujuan_pembelajaran).",
      "Bagian 2 (Nilai): Unduh dulu template kosong f_nilai_*.xlsx dari menu Import Nilai E-Daport Dapodik, unggah di sini untuk otomatis terisi Nilai & T/R sesuai UUID Dapodik, lalu unduh hasilnya.",
      "Bagian 3–5 (Ekstrakurikuler, Absensi/Catatan, & Kokurikuler SD): Unduh Excel/ZIP atau gunakan tombol Salin 1-klik untuk memindahkan data dengan cepat.",
    ],
  },
  admin_users: {
    title: "Panduan Manajemen Akun Pengguna",
    summary: "Kelola akun pengguna web E-Raport WanDrone (Admin mengelola akun Guru; Super Admin mengelola Guru, Admin, dan Super Admin).",
    steps: [
      "Gunakan filter Peran (Guru / Admin / Super Admin untuk Super Admin) dan Status (Aktif / Non-aktif) untuk menyaring daftar akun.",
      "Admin dapat mereset sandi, menonaktifkan/mengaktifkan, atau menghapus akun Guru. Super Admin juga dapat menambah Admin/Super Admin atau mengubah peran akun (kecuali Super Admin utama dan akun sendiri).",
    ],
  },
  admin_features: {
    title: "Panduan Manajemen Rilis Fitur (Super Admin)",
    summary: "Atur fitur uji coba (seperti Sinkronisasi Live) agar dirilis atau disembunyikan untuk Super Admin, Admin, maupun Pengguna (Guru).",
    steps: [
      "Semua fitur uji coba otomatis disembunyikan untuk seluruh akun (termasuk Super Admin dan Admin) hingga Anda aktifkan di halaman ini.",
      "Pilih fitur yang dikelola, lalu tambahkan/sembunyikan sekaligus berdasarkan kelompok peran (Super Admin, Admin, Pengguna/Guru, atau Semua Akun) maupun per individu di daftar bawah.",
    ],
  },
  admin_maintenance: {
    title: "Panduan Pemeliharaan & Diagnostik Sistem (Super Admin)",
    summary: "Alat khusus Super Admin untuk memetakan struktur menu, form, input, dan endpoint E-Daport Dapodik.",
    steps: [
      "Pastikan Tab E-Daport Dapodik terbuka dan login di browser yang sama.",
      "Klik Jalankan Diagnosa E-Daport Dapodik untuk mengumpulkan struktur menu & form teknis (tanpa mengambil password atau nilai sensitif siswa), lalu salin hasilnya untuk penyesuaian integrasi.",
    ],
  },
};

export function HelpGuideModal({
  open,
  pageId,
  onClose,
}: {
  open: boolean;
  pageId: PageId;
  onClose: () => void;
}) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;
  const guide = PAGE_HELP_GUIDES[pageId];

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#0A0E16]/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-xl bg-white border border-[#D6DCE5] overflow-hidden shadow-lg">
        <div className="px-5 py-3.5 border-b border-[#232B38] bg-[#0A0E16] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded bg-[#2DD4BF] text-[#0A0E16] flex items-center justify-center shrink-0">
              <HelpCircle className="w-4 h-4" />
            </div>
            <h3 id={titleId} className="font-display font-bold text-sm text-[#E8EEF4]">
              {guide.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-[#9FB0C4] hover:text-[#E8EEF4] hover:bg-[#1E293B] transition-colors"
            aria-label="Tutup panduan"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3.5 text-xs text-wan-slate leading-relaxed overflow-y-auto flex-1">
          <p className="text-wan-ink font-medium">{guide.summary}</p>
          <ol className="space-y-2 list-decimal list-inside">
            {guide.steps.map((s, idx) => (
              <li key={idx} className="leading-relaxed">
                {s}
              </li>
            ))}
          </ol>
          {guide.tip && (
            <div className="rounded bg-amber-50 border border-amber-200 px-3 py-2 text-amber-900">
              <strong>Catatan:</strong> {guide.tip}
            </div>
          )}
        </div>

        <div className="px-5 py-3 bg-wan-mist border-t border-wan-line flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="h-8 rounded bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-4 text-xs font-bold transition-colors"
          >
            Mengerti
          </button>
        </div>
      </div>
    </div>
  );
}
