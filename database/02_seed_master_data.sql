-- ============================================================================
-- DATA MASTER REGULASI, JENJANG, FASE, P5 & CONTOH SANDBOX DEMO
-- ============================================================================

-- 1. Master Jenjang Pendidikan (Mendukung Sekolah Umum & Madrasah)
INSERT INTO education_levels (code, name, min_grade, max_grade, ministry) VALUES
('PAUD', 'Pendidikan Anak Usia Dini (TK/KB)', 0, 0, 'KEMENDIKDASMEN'),
('SD',   'Sekolah Dasar', 1, 6, 'KEMENDIKDASMEN'),
('SMP',  'Sekolah Menengah Pertama', 7, 9, 'KEMENDIKDASMEN'),
('SMA',  'Sekolah Menengah Atas', 10, 12, 'KEMENDIKDASMEN'),
('SMK',  'Sekolah Menengah Kejuruan', 10, 12, 'KEMENDIKDASMEN'),
('MI',   'Madrasah Ibtidaiyah', 1, 6, 'KEMENAG'),
('MTs',  'Madrasah Tsanawiyah', 7, 9, 'KEMENAG'),
('MA',   'Madrasah Aliyah', 10, 12, 'KEMENAG')
ON CONFLICT (code) DO NOTHING;

-- 2. Master Fase Kurikulum Merdeka
INSERT INTO phases (code, name, description) VALUES
('FONDASI', 'Fase Fondasi', 'Jenjang PAUD / RA (usia dini sebelum SD)'),
('A', 'Fase A', 'Umumnya untuk Kelas 1 dan 2 SD/MI'),
('B', 'Fase B', 'Umumnya untuk Kelas 3 dan 4 SD/MI'),
('C', 'Fase C', 'Umumnya untuk Kelas 5 dan 6 SD/MI'),
('D', 'Fase D', 'Umumnya untuk Kelas 7, 8, dan 9 SMP/MTs'),
('E', 'Fase E', 'Umumnya untuk Kelas 10 SMA/SMK/MA'),
('F', 'Fase F', 'Umumnya untuk Kelas 11 dan 12 SMA/SMK/MA')
ON CONFLICT (code) DO NOTHING;

-- 3. Master Tingkat Kelas per Jenjang & Fase
INSERT INTO grade_levels (education_level_code, phase_code, grade_number, label) VALUES
('PAUD', 'FONDASI', 0, 'TK / PAUD'),
('SD', 'A', 1, 'Kelas 1'), ('SD', 'A', 2, 'Kelas 2'),
('SD', 'B', 3, 'Kelas 3'), ('SD', 'B', 4, 'Kelas 4'),
('SD', 'C', 5, 'Kelas 5'), ('SD', 'C', 6, 'Kelas 6'),
('SMP', 'D', 7, 'Kelas VII'), ('SMP', 'D', 8, 'Kelas VIII'), ('SMP', 'D', 9, 'Kelas IX'),
('SMA', 'E', 10, 'Kelas X'), ('SMA', 'F', 11, 'Kelas XI'), ('SMA', 'F', 12, 'Kelas XII'),
('SMK', 'E', 10, 'Kelas X'), ('SMK', 'F', 11, 'Kelas XI'), ('SMK', 'F', 12, 'Kelas XII'),
('MI', 'A', 1, 'Kelas 1'), ('MI', 'A', 2, 'Kelas 2'),
('MI', 'B', 3, 'Kelas 3'), ('MI', 'B', 4, 'Kelas 4'),
('MI', 'C', 5, 'Kelas 5'), ('MI', 'C', 6, 'Kelas 6'),
('MTs', 'D', 7, 'Kelas VII'), ('MTs', 'D', 8, 'Kelas VIII'), ('MTs', 'D', 9, 'Kelas IX'),
('MA', 'E', 10, 'Kelas X'), ('MA', 'F', 11, 'Kelas XI'), ('MA', 'F', 12, 'Kelas XII')
ON CONFLICT (education_level_code, grade_number) DO NOTHING;

-- 4. Master Versi Regulasi Capaian Pembelajaran Resmi
INSERT INTO regulation_versions (code, title, issuing_body, effective_date, scope_note, document_url, is_active) VALUES
(
    'BSKAP-046-2025',
    'Keputusan Kepala BSKAP Nomor 046/H/KR/2025 tentang Capaian Pembelajaran pada PAUD, Jenjang Pendidikan Dasar, dan Jenjang Pendidikan Menengah',
    'BSKAP Kemendikdasmen',
    '2025-07-16',
    'Acuan CP resmi untuk mata pelajaran umum pada PAUD, SD, SMP, SMA, SMK (menggantikan SK BSKAP 032/H/KR/2024).',
    'https://kurikulum.kemendikdasmen.go.id',
    TRUE
),
(
    'BKPDM-020-2026',
    'Keputusan Kepala BKPDM Kemendikdasmen Nomor 020 Tahun 2026 tentang Perubahan atas Keputusan Kepala BSKAP Nomor 046/H/KR/2025',
    'BKPDM Kemendikdasmen',
    '2026-06-11',
    'Perubahan terbatas khusus untuk Capaian Pembelajaran Mata Pelajaran Pendidikan Agama dan Budi Pekerti (Islam, Kristen, Katolik, Hindu, Buddha, Khonghucu).',
    'https://kurikulum.kemendikdasmen.go.id',
    TRUE
),
(
    'PENDIS-9941-2025',
    'Keputusan Dirjen Pendis Nomor 9941 Tahun 2025 tentang Capaian Pembelajaran PAI dan Bahasa Arab pada Madrasah',
    'Ditjen Pendis Kementerian Agama',
    '2025-11-28',
    'Acuan CP khusus mapel PAI (Al-Quran Hadis, Akidah Akhlak, Fikih, SKI) dan Bahasa Arab untuk RA, MI, MTs, MA/MAK.',
    'https://pendis.kemenag.go.id',
    TRUE
)
ON CONFLICT (code) DO NOTHING;

-- 5. Master Contoh Dimensi P5 / Kokurikuler (Contoh Fase B)
INSERT INTO p5_dimensions (code, dimension_name, element_name, sub_element_name, phase_code, target_description) VALUES
('P5-B-01', 'Beriman, Bertakwa kepada Tuhan YME, dan Berakhlak Mulia', 'Akhlak kepada alam', 'Menjaga lingkungan alam sekitar', 'B', 'Terbiasa memahami tindakan-tindakan yang ramah dan tidak ramah lingkungan serta membiasakan diri untuk berperilaku ramah lingkungan.'),
('P5-B-02', 'Berkebinekaan Global', 'Mengenal dan menghargai budaya', 'Mendalami budaya dan identitas budaya', 'B', 'Mengidentifikasi dan mendeskripsikan ide-ide tentang dirinya dan berbagai kelompok di lingkungan sekitarnya.'),
('P5-B-03', 'Bergotong Royong', 'Kolaborasi', 'Kerja sama', 'B', 'Menampilkan tindakan yang sesuai dengan harapan dan tujuan kelompok.'),
('P5-B-04', 'Mandiri', 'Regulasi diri', 'Percaya diri, tangguh, dan adaptif', 'B', 'Tetap bertahan mengerjakan tugas ketika dihadapkan dengan tantangan dan berusaha menyesuaikan strateginya.'),
('P5-B-05', 'Bernalar Kritis', 'Memperoleh dan memproses informasi dan gagasan', 'Mengajukan pertanyaan', 'B', 'Mengajukan pertanyaan untuk mengidentifikasi suatu permasalahan dan mengonfirmasi pemahaman terhadap suatu permasalahan.'),
('P5-B-06', 'Kreatif', 'Menghasilkan karya dan tindakan yang orisinal', 'Menghasilkan karya dan tindakan yang orisinal', 'B', 'Mengeksplorasi dan mengekspresikan pikiran dan/atau perasaannya sesuai dengan minat dan kesukaannya dalam bentuk karya.')
ON CONFLICT (code) DO NOTHING;

-- 6. Contoh Sandbox Sekolah Demo Terisolasi (Untuk Pengujian Aplikasi)
INSERT INTO schools (
    id, npsn, name, education_level_code, email, phone, address, city, province,
    principal_name, principal_nip, is_demo, is_active
) VALUES (
    '11111111-1111-1111-1111-111111111111',
    '00000001',
    'SDN Demo Nusantara',
    'SD',
    'demo@sdnnusantara.sch.id',
    '021-5550123',
    'Jl. Pendidikan Merdeka No. 1',
    'Kota Bandung',
    'Jawa Barat',
    'Drs. Budi Santoso, M.Pd.',
    '197001011995031001',
    TRUE,
    TRUE
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO users (id, email, password_hash, full_name, nip, is_active) VALUES (
    '22222222-2222-2222-2222-222222222222',
    'operator.demo@sdnnusantara.sch.id',
    '$2b$12$REPLACE_WITH_REAL_BCRYPT_HASH_BEFORE_PRODUCTION',
    'Operator Demo Sekolah',
    '198505122010011002',
    TRUE
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO school_memberships (school_id, user_id, role) VALUES (
    '11111111-1111-1111-1111-111111111111',
    '22222222-2222-2222-2222-222222222222',
    'school_operator'
)
ON CONFLICT (school_id, user_id, role) DO NOTHING;

INSERT INTO academic_years (
    id, school_id, year_label, semester, start_date, end_date,
    midterm_report_date, final_report_date, is_active
) VALUES (
    '33333333-3333-3333-3333-333333333333',
    '11111111-1111-1111-1111-111111111111',
    '2026/2027',
    1,
    '2026-07-13',
    '2026-12-18',
    '2026-10-09',
    '2026-12-18',
    TRUE
)
ON CONFLICT (school_id, year_label, semester) DO NOTHING;

INSERT INTO subjects (school_id, code, name, short_name, subject_group, education_level_code, sort_order) VALUES
('11111111-1111-1111-1111-111111111111', 'PAI',  'Pendidikan Agama Islam dan Budi Pekerti', 'PAI', 'AGAMA', 'SD', 1),
('11111111-1111-1111-1111-111111111111', 'PPKN', 'Pendidikan Pancasila', 'Pancasila', 'UMUM', 'SD', 2),
('11111111-1111-1111-1111-111111111111', 'BIND', 'Bahasa Indonesia', 'B. Indo', 'UMUM', 'SD', 3),
('11111111-1111-1111-1111-111111111111', 'MTK',  'Matematika', 'MTK', 'UMUM', 'SD', 4),
('11111111-1111-1111-1111-111111111111', 'IPAS', 'Ilmu Pengetahuan Alam dan Sosial', 'IPAS', 'UMUM', 'SD', 5),
('11111111-1111-1111-1111-111111111111', 'PJOK', 'Pendidikan Jasmani, Olahraga, dan Kesehatan', 'PJOK', 'UMUM', 'SD', 6),
('11111111-1111-1111-1111-111111111111', 'SBD',  'Seni dan Budaya', 'Seni', 'UMUM', 'SD', 7),
('11111111-1111-1111-1111-111111111111', 'BING', 'Bahasa Inggris', 'B. Ing', 'UMUM', 'SD', 8)
ON CONFLICT (school_id, code) DO NOTHING;
