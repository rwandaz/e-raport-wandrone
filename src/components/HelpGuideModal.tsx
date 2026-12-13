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
      "Pastikan kartu ringkasan Kelas Aktif, Peserta Didik, Mata Pelajaran, dan Tujuan Pembelajaran sudah terisi.",
      "Ikuti daftar Panduan Alur Penyusunan Rapor dari nomor 1 sampai 5 secara berurutan.",
      "Klik tombol Kerjakan pada langkah mana pun untuk langsung menuju menu terkait.",
    ],
  },
  school: {
    title: "Panduan Profil Guru, Sekolah & Kelas Aktif",
    summary: "Atur identitas Anda sebagai wali kelas dan kop sekolah dasar untuk cetakan rapor.",
    steps: [
      "Isi Nama Wali Kelas / Guru, NIP (jika ada), lalu pilih Tingkat Kelas SD (1–6) dan Nama Kelas / Rombongan Belajar (misal: 6B).",
      "Lengkapi Nama Sekolah, NPSN, Alamat, dan Nama/NIP Kepala Sekolah untuk tanda tangan rapor.",
      "Klik Simpan Profil Guru & Sekolah; Fase A/B/C akan terdeteksi otomatis di menu CP & TP serta Input Nilai.",
    ],
  },
  academic_years: {
    title: "Panduan Tahun Ajaran & Kunci Rapor",
    summary: "Kelola paket tahun ajaran (Semester 1 & 2), semester aktif, tanggal pembagian rapor, dan penguncian nilai.",
    steps: [
      "Klik tombol Buat Paket untuk menambah Paket 1 Tahun Ajaran (otomatis membuat Semester 1 & Semester 2) lalu aktifkan semester berjalan.",
      "Klik tombol Terbuka/Terkunci pada kolom Kunci Nilai Semester jika seluruh nilai sudah final agar tidak berubah saat cetak (bisa dibuka kembali kapan saja).",
      "Tahun ajaran atau semester non-aktif dapat dihapus menggunakan tombol Hapus jika sudah tidak dipakai.",
    ],
  },
  students: {
    title: "Panduan Daftar Peserta Didik",
    summary: "Kelola daftar siswa di kelas aktif Anda secara manual, Template Excel, atau langsung dari file E-Raport Dapodik.",
    steps: [
      "Klik '+ Tambah Siswa' untuk mengisi biodata siswa satu per satu.",
      "Untuk impor atau ekspor massal, buka menu 'Impor / Ekspor' di kanan atas untuk memilih 'Impor dari E-Raport Dapodik (.xlsx)', 'Impor Excel Template (.xlsx)', 'Ekspor Data Siswa', atau 'Unduh Template Kosong'.",
      "Pastikan NISN terisi akurat agar pencocokan nilai saat ekspor ke E-Raport Dapodik berjalan otomatis.",
    ],
  },
  subjects: {
    title: "Panduan Mata Pelajaran",
    summary: "Atur daftar mata pelajaran yang diajarkan di kelas Anda lengkap dengan kode Dapodik.",
    steps: [
      "Klik tombol Template untuk menambahkan mata pelajaran SD umum dalam 1 klik (tombol otomatis hilang bila seluruh template sudah ditambahkan).",
      "Atau klik Tambah Mapel untuk mengisi Kode, Kode Dapodik (opsional), Nama Mata Pelajaran, dan Kelompok, serta gunakan toggle status Aktif/Non-aktif pada tabel.",
    ],
  },
  cp_tp: {
    title: "Panduan CP & TP",
    summary: "Susun Tujuan Pembelajaran (TP) dari Capaian Pembelajaran resmi maupun CP mandiri, maksimal 100 karakter agar kompatibel dengan E-Raport Dapodik.",
    steps: [
      "Pilih Mata Pelajaran melalui dropdown di atas. Pantau indikator mapel mana yang belum memiliki TP.",
      "Buka tab Susun TP (atau jelajahi terlebih dahulu di Katalog CP), pilih/buat CP lalu klik Buat Draf TP & Lanjut ke Tahap 2, kemudian Simpan TP ke Daftar.",
      "Klik baris TP di Daftar TP untuk melihat rumusan TP beserta CP asalnya, atau ubah dan hapus langsung dari tabel.",
    ],
    tip: "Jika Anda memilih CP dari Fase yang berbeda dengan kelas aktif Anda, aplikasi akan memberi peringatan konfirmasi terlebih dahulu.",
  },
  input_nilai: {
    title: "Panduan Input & Pengolahan Nilai Intrakurikuler",
    summary: "Masukkan nilai rapor siswa secara langsung di tab Nilai Akhir, atau olah terlebih dahulu dari nilai harian/sumatif di tab Olah Sumatif (opsional).",
    steps: [
      "Tab Nilai Akhir (Default): Pilih mata pelajaran, isi nilai 0–100, centang TP Optimal (T) dan TP Perlu Peningkatan (R) (nilai 100 cukup T tanpa R), lalu klik Simpan.",
      "Tab Olah Sumatif (Opsional): Klik Penilaian (atau Buat Kolom Otomatis dari TP di menu Excel & Cetak) untuk mengisi nilai SLM (per TP), STS, SAS, maupun Formatif (hanya pantauan, tidak masuk angka rapor).",
      "Atur rumus (Rata-rata Sumatif atau Pembobotan) dan acuan interval KKTP, lalu klik Terapkan ke Nilai Akhir dan tekan Simpan. Anda juga dapat mencetak Daftar Nilai A4 atau mengunduh Excel Buku Nilai.",
    ],
    tip: "Keterangan singkatan: TP = Tujuan Pembelajaran, SLM = Sumatif Lingkup Materi, STS = Sumatif Tengah Semester, SAS = Sumatif Akhir Semester, KKTP = Kriteria Ketercapaian TP, T = Tercapai Optimal, R = Perlu Peningkatan.",
  },
  kokurikuler: {
    title: "Panduan Kokurikuler SD (8 Dimensi)",
    summary: "Catat kegiatan kokurikuler berdasarkan 8 Dimensi Profil Lulusan Panduan Kemendikdasmen 2025/2026.",
    steps: [
      "Buat kegiatan kokurikuler baru dengan memilih Bentuk Kegiatan, Tema, Nama Kegiatan, serta Dimensi fokusnya.",
      "Isi capaian rubrik setiap siswa sesuai skala e-Rapor SD Dapodik: SB = 1 (Berkembang), BSH = 2 (Cakap), SAB = 3 (Mahir), dan MB diisi manual jika belum tercapai.",
      "Jangan lupa klik Simpan Asesmen Kokurikuler setelah mengisi tabel.",
    ],
  },
  ekstrakurikuler: {
    title: "Panduan Nilai Ekstrakurikuler",
    summary: "Kelola master kegiatan ekstrakurikuler sekolah dan catat predikat keaktifan siswa secara massal.",
    steps: [
      "Jika jenis ekstrakurikuler belum ada, buka menu Ekskul lalu pilih Tambah Jenis Ekskul.",
      "Pilih jenis ekstrakurikuler, isi Predikat dan Keterangan tiap siswa pada tabel (atau gunakan isi massal di bagian atas tabel), lalu klik Simpan.",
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
    title: "Panduan Rapor Akhir Semester",
    summary: "Pratinjau, finalisasi arsip, dan cetak rapor PDF siap tanda tangan 3 pihak.",
    steps: [
      "Pilih nama siswa pada dropdown untuk meninjau Rapor Nilai maupun Sampul & Biodata.",
      "Buka menu 'Finalisasi & Massal' untuk memfinalisasi arsip siswa aktif, memfinalisasi seluruh siswa, mencetak semua rapor, serta memperbarui atau membatalkan arsip finalisasi (selama Kunci Semester dalam keadaan terbuka).",
      "Klik 'Cetak / PDF' untuk mencetak atau menyimpan rapor siswa yang sedang tampil sebagai PDF A4.",
    ],
  },
  rekap_nilai: {
    title: "Panduan Rekapitulasi Nilai Kelas (Leger)",
    summary: "Lihat perbandingan nilai seluruh mata pelajaran, rata-rata kelas, dan peringkat otomatis siswa.",
    steps: [
      "Siswa yang belum memiliki nilai sama sekali ditandai '-' dan belum masuk peringkat.",
      "Klik Unduh Excel untuk menyimpan rekap bergaris rapi, atau Cetak A4 untuk mencetak leger.",
    ],
  },
  buku_induk: {
    title: "Panduan Buku Induk Peserta Didik",
    summary: "Lacak riwayat nilai rata-rata, kehadiran, dan status finalisasi rapor siswa lintas semester.",
    steps: [
      "Pilih nama siswa pada dropdown di atas untuk melihat rekam jejak akademik per semester.",
    ],
  },
  pusat_download: {
    title: "Panduan Pusat Download Dokumen",
    summary: "Buka pratinjau penuh (layar penuh di tab baru) untuk setiap berkas Excel (.xlsx) dan PDF (.pdf) dengan nama file otomatis sesuai dokumen, siswa, mata pelajaran, kelas, dan semester.",
    steps: [
      "Pilih nama siswa langsung di bagian atas kelompok Dokumen Rapor & Kesiswaan (untuk Rapor, Sampul & Biodata, dan Buku Induk individu), atau pilih mata pelajaran di kelompok Dokumen Per Mata Pelajaran.",
      "Gunakan kotak pencarian atau filter format (Semua / PDF / Excel / Pedoman & Arsip) untuk menemukan berkas dengan cepat.",
      "Klik Buka Pratinjau untuk membuka pratinjau layar penuh di tab baru; Anda juga dapat mengganti siswa, mata pelajaran, atau tahun ajaran langsung dari dropdown di tab pratinjau sebelum mengunduh.",
    ],
    tip: "File PDF yang ditampilkan di tab pratinjau adalah berkas persis yang akan tersimpan ke perangkat Anda, dan pratinjau Excel menyesuaikan lebar kolom & tinggi baris aslinya.",
  },
  erapor_live_sync: {
    title: "Panduan Sinkronisasi Live 2-Tab",
    summary: "Tarik dan kirim data langsung antara E-Raport WanDrone dan Tab E-Raport Dapodik (localhost, LAN, Radmin VPN, atau HTTPS) di latar belakang dengan proteksi konflik & riwayat 20 langkah.",
    steps: [
      "Pasang Ekstensi WanDrone Bridge (.zip) 1 kali melalui tombol Lihat Panduan Pasang lalu klik Refresh Halaman Ini.",
      "Login 1 kali di Tab E-Raport Dapodik sebelah (boleh tetap di dashboard tanpa bolak-balik pindah menu).",
      "Di E-Raport WanDrone, pilih tab Ambil Data, Kirim Data, atau Cek Kesesuaian Data, pilih jenis data (dan mapel jika TP/Nilai), lalu periksa pratinjau sebelum Simpan/Kirim.",
    ],
    tip: "Semua prasyarat seperti kunci semester, sesi tab, kecocokan mapel, dan kelengkapan siswa saling mengunci otomatis agar data aman dari salah kirim.",
  },
  erapor_export: {
    title: "Panduan E-Raport Dapodik (Export Manual & Salin Terpandu)",
    summary: "Ikuti alur terpandu 5 langkah untuk mengunduh file Excel resmi (TP, Nilai, Ekstrakurikuler) dan menyalin cepat Absensi, Catatan Wali Kelas, serta Kokurikuler ke E-Raport Dapodik.",
    steps: [
      "Langkah 1 (TP): Unduh langsung file f_tp__*.xlsx lalu unggah ke menu /tujuan_pembelajaran di E-Raport Dapodik terlebih dahulu sebelum Nilai.",
      "Langkah 2 (Nilai): Setelah TP masuk Dapodik, unduh template kosong f_nilai_*.xlsx dari /import_nil_rapor Dapodik, muat sekali di sini (tersimpan otomatis di browser), pastikan seluruh baris Valid, lalu unduh & unggah kembali ke Dapodik.",
      "Langkah 3 (Ekstrakurikuler): Pastikan peserta ekskul sudah ada di Dapodik, muat f_nilai_ekskulwalas_*.xlsx sekali di sini, lalu unduh & import ke /input_nilai_ekskulwalas.",
      "Langkah 4–5 (Absensi, Catatan & Kokurikuler SD): Tidak memakai import Excel di Dapodik — gunakan tombol Salin (Copas) 1-klik lalu simpan di E-Raport Dapodik.",
    ],
  },
  account_settings: {
    title: "Panduan Pengaturan Akun",
    summary: "Kelola identitas login (Username, Email, No. HP), kata sandi, sesi perangkat lain, dan status akun Anda.",
    steps: [
      "Pada tab Identitas Login, ubah Username, Email, atau Nomor HP lalu klik Simpan Identitas Akun (minimal Email atau Nomor HP harus terisi).",
      "Pada tab Keamanan & Sesi, ganti kata sandi secara berkala atau keluarkan sesi login di perangkat/browser lain.",
      "Pada tab Status & Hapus Akun, Anda dapat mengunduh cadangan data sekolah (.json), menonaktifkan akun sementara, atau menghapus akun secara permanen.",
    ],
  },
  admin_stats: {
    title: "Panduan Statistik Pengunjung & Pengguna Aplikasi",
    summary: "Pantau trafik pengunjung web (halaman login hingga menu aktif), pengguna online, pertumbuhan pendaftaran, serta adopsi data sekolah khusus Admin.",
    steps: [
      "Pilih rentang waktu (7H, 14H, 30H, atau 90H) di kanan atas untuk melihat tren harian pengunjung, sesi login vs tamu, dan pendaftaran akun baru.",
      "Periksa daftar Menu Paling Sering Dikunjungi, perangkat/browser pengunjung, serta tabel Aktivitas Pengguna Terbaru dan Pendaftaran Akun Terbaru.",
    ],
  },
  admin_users: {
    title: "Panduan Manajemen Akun Pengguna",
    summary: "Kelola akun pengguna web E-Raport WanDrone (Admin mengelola akun Guru; Super Admin mengelola Guru, Admin, dan Super Admin).",
    steps: [
      "Gunakan filter Peran dan Status (Aktif / Non-aktif) untuk menyaring daftar akun.",
      "Admin dapat mereset sandi, menonaktifkan/mengaktifkan, atau menghapus akun Guru. Super Admin juga dapat mengubah peran akun antara Guru, Admin, atau Super Admin (kecuali Super Admin utama dan akun sendiri).",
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
    summary: "Alat khusus Super Admin untuk memetakan struktur menu, form, input, dan endpoint E-Raport Dapodik.",
    steps: [
      "Pastikan Tab E-Raport Dapodik terbuka dan login di browser yang sama.",
      "Klik Jalankan Diagnosa E-Raport Dapodik untuk mengumpulkan struktur menu & form teknis (tanpa mengambil password atau nilai sensitif siswa), lalu salin hasilnya untuk penyesuaian integrasi.",
    ],
  },
  admin_backup: {
    title: "Panduan Backup & Restore Database (Akun Utama)",
    summary: "Buat salinan database lengkap (.db) yang dapat dipakai di Backup Server maupun E-Raport Offline, atau pulihkan data dengan konfirmasi berlapis.",
    steps: [
      "Klik Backup & Download Database (.db) lalu ikuti konfirmasi berlapis dan masukkan PIN keamanan.",
      "Untuk Restore Manual, pilih file .db, tentukan cakupan (1 Sekolah saja atau Seluruh Database), setujui pembuatan cadangan darurat otomatis, lalu masukkan PIN dan ketik PULIHKAN.",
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
