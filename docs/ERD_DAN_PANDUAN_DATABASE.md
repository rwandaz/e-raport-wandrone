# Pedoman & Dokumentasi Database E-Rapor Kurikulum Merdeka

Dokumentasi ini menjadi pedoman struktur database untuk membangun aplikasi **E-Rapor Kurikulum Merdeka** multi-jenjang (**PAUD, SD, SMP, SMA, SMK, MI, MTs, MA**) dan multi-tenant (mendukung banyak sekolah/yayasan beserta sandbox demo terisolasi).

## 1. Daftar File di Workspace
- [01_schema_postgresql.sql](file:///r:/RWD/DRONE/PROJECT%20APP%20DRONE/E-RAPORT/database/01_schema_postgresql.sql) — Skema DDL PostgreSQL lengkap (**30 tabel**, **301 kolom**, **81 relasi Foreign Key**, indeks performa, serta constraint validasi).
- [02_seed_master_data.sql](file:///r:/RWD/DRONE/PROJECT%20APP%20DRONE/E-RAPORT/database/02_seed_master_data.sql) — Data awal (*seed*) untuk jenjang, fase A–F, tingkat kelas, versi regulasi resmi (**BSKAP 046/2025**, **BKPDM 020/2026**, **Pendis 9941/2025**), dimensi P5, dan 1 sekolah demo sandbox (`SDN Demo Nusantara`).
- [03_views_laporan.sql](file:///r:/RWD/DRONE/PROJECT%20APP%20DRONE/E-RAPORT/database/03_views_laporan.sql) — 4 SQL View siap pakai untuk output **Rapor Tengah Semester**, **Rapor Semester**, **Buku Induk Siswa**, dan **Rekap Nilai Kelas**.
- [DOKUMENTASI_DATABASE_ERAPOR.xlsx](file:///r:/RWD/DRONE/PROJECT%20APP%20DRONE/E-RAPORT/docs/DOKUMENTASI_DATABASE_ERAPOR.xlsx) — Buku kerja Excel berisi 5 sheet: Ringkasan Tabel, Kamus Data Lengkap (301 kolom), Relasi ERD (81 FK), Pemetaan Fitur/Laporan, dan Referensi Regulasi/Enum.

---

## 2. Diagram Relasi Inti (ERD)

```mermaid
erDiagram
    schools ||--o{ school_memberships : "memiliki"
    users ||--o{ school_memberships : "tergabung"
    education_levels ||--o{ schools : "jenjang"
    education_levels ||--o{ grade_levels : "tingkat"
    phases ||--o{ grade_levels : "fase"

    schools ||--o{ academic_years : "periode"
    schools ||--o{ subjects : "mapel"
    schools ||--o{ students : "biodata"

    academic_years ||--o{ class_groups : "rombel"
    grade_levels ||--o{ class_groups : "tingkat"
    users ||--o{ class_groups : "wali_kelas"

    class_groups ||--o{ student_enrollments : "penempatan"
    students ||--o{ student_enrollments : "riwayat"

    regulation_versions ||--o{ capaian_pembelajaran : "versi_sk"
    capaian_pembelajaran ||--o{ tujuan_pembelajaran : "turunan_opsional"
    subjects ||--o{ tujuan_pembelajaran : "tp_mapel"

    class_groups ||--o{ assessments : "ujian_tugas"
    student_enrollments ||--o{ student_tp_scores : "nilai_tp"
    assessments ||--o{ student_tp_scores : "instrumen"
    tujuan_pembelajaran ||--o{ student_tp_scores : "butir_tp"

    student_enrollments ||--o{ student_subject_summaries : "nilai_rapor"
    student_enrollments ||--o{ p5_student_assessments : "nilai_p5"
    student_enrollments ||--o{ student_extracurriculars : "ekskul"
    student_enrollments ||--o{ student_attendance : "kehadiran"
    student_enrollments ||--o{ homeroom_notes : "catatan_wali"
    student_enrollments ||--o{ report_card_snapshots : "arsip_cetak"
```

---

## 3. Pembagian 7 Domain Tabel

| No | Domain | Tabel | Fungsi Utama |
|---|---|---|---|
| 1 | **Multi-Tenancy & Keamanan** | `schools`, `users`, `school_memberships`, `audit_logs` | Isolasi data per sekolah, RBAC (`super_admin`, `school_operator`, `principal`, `teacher`), dan jejak audit perubahan nilai. |
| 2 | **Struktur Kurikulum & Periode** | `education_levels`, `phases`, `grade_levels`, `academic_years`, `subjects` | Pengaturan jenjang SD–SMA/SMK/Madrasah, fase A–F, tahun ajaran/semester, status kunci rapor, dan daftar mapel. |
| 3 | **Regulasi CP & TP** | `regulation_versions`, `capaian_pembelajaran`, `tujuan_pembelajaran`, `class_tp_plans` | Penyimpanan CP resmi berversi (046/2025, 020/2026, 9941/2025) dan perumusan TP fleksibel per guru/kelas. |
| 4 | **Rombel, Guru & Siswa** | `class_groups`, `teaching_assignments`, `students`, `student_enrollments` | Manajemen kelas, penugasan guru mapel & wali kelas, biodata lengkap Buku Induk, dan riwayat kelas per semester. |
| 5 | **Penilaian & Impor Excel** | `assessments`, `student_tp_scores`, `student_subject_summaries`, `excel_import_logs` | Nilai formatif/sumatif per TP, kalkulasi nilai akhir & deskripsi rapor otomatis + override manual, serta log impor `.xlsx`. |
| 6 | **Kokurikuler, Ekskul & Kehadiran** | `p5_dimensions`, `p5_projects`, `p5_project_targets`, `p5_student_assessments`, `extracurriculars`, `student_extracurriculars`, `student_attendance`, `homeroom_notes` | Projek P5 (`MB`/`SB`/`BSH`/`SAB`), ekstrakurikuler, rekap Sakit/Izin/Alpa, catatan wali kelas, dan keputusan naik kelas/lulus. |
| 7 | **Arsip Cetak & Buku Induk** | `report_card_snapshots` | Snapshot JSON permanen saat rapor difinalisasi agar arsip rapor lama & Buku Induk kebal terhadap perubahan data di masa depan. |

---

## 4. Cara Menjalankan di PostgreSQL / Supabase

Jalankan file SQL secara berurutan pada database baru:

```bash
psql -U postgres -d erapor_db -f database/01_schema_postgresql.sql
psql -U postgres -d erapor_db -f database/02_seed_master_data.sql
psql -U postgres -d erapor_db -f database/03_views_laporan.sql
```

> **Catatan Keamanan Produksi:**
> 1. Ganti nilai `password_hash` placeholder pada `02_seed_master_data.sql` sebelum digunakan di lingkungan publik.
> 2. Jika memakai **Supabase**, aktifkan **Row-Level Security (RLS)** pada seluruh tabel yang memiliki `school_id` agar setiap pengguna hanya dapat mengakses data sekolah tempat ia terdaftar di `school_memberships`.
