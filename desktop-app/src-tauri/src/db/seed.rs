use crate::db::hash_password;
use crate::error::AppResult;
use rusqlite::{params, Connection};
use serde::Deserialize;

#[derive(Deserialize)]
struct CpSeedItem {
    id: String,
    edu: String,
    phase: String,
    scode: String,
    sname: String,
    elem: String,
    cp_code: String,
    desc: String,
    sort: i64,
}

fn seed_cp_catalog(conn: &Connection) -> AppResult<()> {
    let cp_count: i64 =
        conn.query_row("SELECT COUNT(*) FROM capaian_pembelajaran", [], |r| r.get(0))?;
    if cp_count >= 100 {
        return Ok(());
    }

    let items: Vec<CpSeedItem> = serde_json::from_str(include_str!("cp_046_2025.json"))
        .expect("invalid cp_046_2025.json");
    let tx = conn.unchecked_transaction()?;
    {
        let mut stmt = tx.prepare_cached(
            "INSERT OR IGNORE INTO capaian_pembelajaran
             (id, regulation_version_id, education_level_code, phase_code, subject_code, subject_name, element_name, cp_code, description, sort_order)
             VALUES (?1, 'reg-bskap-046-2025', ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        )?;
        for item in items {
            stmt.execute(params![
                item.id,
                item.edu,
                item.phase,
                item.scode,
                item.sname,
                item.elem,
                item.cp_code,
                item.desc,
                item.sort
            ])?;
        }
    }
    tx.commit()?;
    Ok(())
}

pub fn seed_master_and_defaults(conn: &Connection) -> AppResult<()> {
    // Pastikan tidak ada status mode demo tersisa pada database lama
    let _ = conn.execute(
        "UPDATE schools SET is_demo = 0 WHERE is_demo = 1",
        [],
    );
    let _ = conn.execute(
        "UPDATE schools SET name = 'Satuan Pendidikan' WHERE name = 'SD Negeri Demo Nusantara'",
        [],
    );
    let _ = conn.execute(
        "UPDATE users SET full_name = 'Operator Sekolah', email = 'operator@sekolah.local'
         WHERE email = 'operator.demo@sdnnusantara.sch.id'",
        [],
    );

    let already_seeded: i64 =
        conn.query_row("SELECT COUNT(*) FROM education_levels", [], |r| r.get(0))?;
    if already_seeded > 0 {
        seed_cp_catalog(conn)?;
        return Ok(());
    }

    let levels = [
        ("PAUD", "Pendidikan Anak Usia Dini (TK/KB)", 0, 0, "KEMENDIKDASMEN"),
        ("SD", "Sekolah Dasar", 1, 6, "KEMENDIKDASMEN"),
        ("SMP", "Sekolah Menengah Pertama", 7, 9, "KEMENDIKDASMEN"),
        ("SMA", "Sekolah Menengah Atas", 10, 12, "KEMENDIKDASMEN"),
        ("SMK", "Sekolah Menengah Kejuruan", 10, 12, "KEMENDIKDASMEN"),
        ("MI", "Madrasah Ibtidaiyah", 1, 6, "KEMENAG"),
        ("MTs", "Madrasah Tsanawiyah", 7, 9, "KEMENAG"),
        ("MA", "Madrasah Aliyah", 10, 12, "KEMENAG"),
    ];
    for (code, name, min_g, max_g, ministry) in levels {
        conn.execute(
            "INSERT OR IGNORE INTO education_levels (code, name, min_grade, max_grade, ministry)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![code, name, min_g, max_g, ministry],
        )?;
    }

    let phases = [
        ("FONDASI", "Fase Fondasi", "Jenjang PAUD / RA (usia dini sebelum SD)"),
        ("A", "Fase A", "Umumnya untuk Kelas 1 dan 2 SD/MI"),
        ("B", "Fase B", "Umumnya untuk Kelas 3 dan 4 SD/MI"),
        ("C", "Fase C", "Umumnya untuk Kelas 5 dan 6 SD/MI"),
        ("D", "Fase D", "Umumnya untuk Kelas 7, 8, dan 9 SMP/MTs"),
        ("E", "Fase E", "Umumnya untuk Kelas 10 SMA/SMK/MA"),
        ("F", "Fase F", "Umumnya untuk Kelas 11 dan 12 SMA/SMK/MA"),
    ];
    for (code, name, desc) in phases {
        conn.execute(
            "INSERT OR IGNORE INTO phases (code, name, description) VALUES (?1, ?2, ?3)",
            params![code, name, desc],
        )?;
    }

    let grades = [
        ("PAUD", "FONDASI", 0, "TK / PAUD"),
        ("SD", "A", 1, "Kelas 1"),
        ("SD", "A", 2, "Kelas 2"),
        ("SD", "B", 3, "Kelas 3"),
        ("SD", "B", 4, "Kelas 4"),
        ("SD", "C", 5, "Kelas 5"),
        ("SD", "C", 6, "Kelas 6"),
        ("SMP", "D", 7, "Kelas VII"),
        ("SMP", "D", 8, "Kelas VIII"),
        ("SMP", "D", 9, "Kelas IX"),
        ("SMA", "E", 10, "Kelas X"),
        ("SMA", "F", 11, "Kelas XI"),
        ("SMA", "F", 12, "Kelas XII"),
        ("SMK", "E", 10, "Kelas X"),
        ("SMK", "F", 11, "Kelas XI"),
        ("SMK", "F", 12, "Kelas XII"),
        ("MI", "A", 1, "Kelas 1"),
        ("MI", "A", 2, "Kelas 2"),
        ("MI", "B", 3, "Kelas 3"),
        ("MI", "B", 4, "Kelas 4"),
        ("MI", "C", 5, "Kelas 5"),
        ("MI", "C", 6, "Kelas 6"),
        ("MTs", "D", 7, "Kelas VII"),
        ("MTs", "D", 8, "Kelas VIII"),
        ("MTs", "D", 9, "Kelas IX"),
        ("MA", "E", 10, "Kelas X"),
        ("MA", "F", 11, "Kelas XI"),
        ("MA", "F", 12, "Kelas XII"),
    ];
    for (edu, phase, num, label) in grades {
        conn.execute(
            "INSERT OR IGNORE INTO grade_levels (education_level_code, phase_code, grade_number, label)
             VALUES (?1, ?2, ?3, ?4)",
            params![edu, phase, num, label],
        )?;
    }

    let regs = [
        (
            "reg-bskap-046-2025",
            "BSKAP-046-2025",
            "Keputusan Kepala BSKAP Nomor 046/H/KR/2025 tentang Capaian Pembelajaran pada PAUD, Jenjang Pendidikan Dasar, dan Jenjang Pendidikan Menengah",
            "BSKAP Kemendikdasmen",
            "2025-07-16",
            "Acuan CP resmi untuk mata pelajaran umum pada PAUD, SD, SMP, SMA, SMK.",
            "https://kurikulum.kemendikdasmen.go.id",
        ),
        (
            "reg-bkpdm-020-2026",
            "BKPDM-020-2026",
            "Keputusan Kepala BKPDM Kemendikdasmen Nomor 020 Tahun 2026 tentang Perubahan atas Keputusan Kepala BSKAP Nomor 046/H/KR/2025",
            "BKPDM Kemendikdasmen",
            "2026-06-11",
            "Perubahan terbatas khusus untuk Capaian Pembelajaran Pendidikan Agama dan Budi Pekerti.",
            "https://kurikulum.kemendikdasmen.go.id",
        ),
        (
            "reg-pendis-9941-2025",
            "PENDIS-9941-2025",
            "Keputusan Dirjen Pendis Nomor 9941 Tahun 2025 tentang Capaian Pembelajaran PAI dan Bahasa Arab pada Madrasah",
            "Ditjen Pendis Kementerian Agama",
            "2025-11-28",
            "Acuan CP khusus mapel PAI dan Bahasa Arab untuk RA, MI, MTs, MA/MAK.",
            "https://pendis.kemenag.go.id",
        ),
    ];
    for (id, code, title, body, eff, note, url) in regs {
        conn.execute(
            "INSERT OR IGNORE INTO regulation_versions (id, code, title, issuing_body, effective_date, scope_note, document_url, is_active)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 1)",
            params![id, code, title, body, eff, note, url],
        )?;
    }

    seed_cp_catalog(conn)?;

    let p5_dims = [
        ("p5-b-01", "P5-B-01", "Beriman, Bertakwa kepada Tuhan YME, dan Berakhlak Mulia", "Akhlak kepada alam", "Menjaga lingkungan alam sekitar", "B", "Terbiasa memahami tindakan-tindakan yang ramah dan tidak ramah lingkungan serta membiasakan diri untuk berperilaku ramah lingkungan."),
        ("p5-b-02", "P5-B-02", "Berkebinekaan Global", "Mengenal dan menghargai budaya", "Mendalami budaya dan identitas budaya", "B", "Mengidentifikasi dan mendeskripsikan ide-ide tentang dirinya dan berbagai kelompok di lingkungan sekitarnya."),
        ("p5-b-03", "P5-B-03", "Bergotong Royong", "Kolaborasi", "Kerja sama", "B", "Menampilkan tindakan yang sesuai dengan harapan dan tujuan kelompok."),
        ("p5-b-04", "P5-B-04", "Mandiri", "Regulasi diri", "Percaya diri, tangguh, dan adaptif", "B", "Tetap bertahan mengerjakan tugas ketika dihadapkan dengan tantangan dan berusaha menyesuaikan strateginya."),
        ("p5-b-05", "P5-B-05", "Bernalar Kritis", "Memperoleh dan memproses informasi dan gagasan", "Mengajukan pertanyaan", "B", "Mengajukan pertanyaan untuk mengidentifikasi suatu permasalahan dan mengonfirmasi pemahaman terhadap suatu permasalahan."),
        ("p5-b-06", "P5-B-06", "Kreatif", "Menghasilkan karya dan tindakan yang orisinal", "Menghasilkan karya dan tindakan yang orisinal", "B", "Mengeksplorasi dan mengekspresikan pikiran dan/atau perasaannya sesuai dengan minat dan kesukaannya dalam bentuk karya."),
    ];
    for (id, code, dim, elem, sub, phase, target) in p5_dims {
        conn.execute(
            "INSERT OR IGNORE INTO p5_dimensions
             (id, code, dimension_name, element_name, sub_element_name, phase_code, target_description)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![id, code, dim, elem, sub, phase, target],
        )?;
    }

    // Profil sekolah default lokal (bukan mode demo)
    let school_id = "11111111-1111-1111-1111-111111111111";
    conn.execute(
        "INSERT OR IGNORE INTO schools
         (id, npsn, name, education_level_code, email, phone, address, village, district, city, province, postal_code, principal_name, principal_nip, is_demo, is_active)
         VALUES (?1, '', 'Satuan Pendidikan', 'SD', '', '',
                 '-', '', '', '-', '-', '',
                 '', '', 0, 1)",
        params![school_id],
    )?;

    // Akun pengelola lokal default (tanpa form login)
    let user_id = "22222222-2222-2222-2222-222222222222";
    let local_hash = hash_password("erapor-local")?;
    conn.execute(
        "INSERT OR IGNORE INTO users (id, username, email, password_hash, full_name, nip, is_active)
         VALUES (?1, 'operator', 'operator@sekolah.local', ?2, 'Operator Sekolah', '', 1)",
        params![user_id, local_hash],
    )?;

    conn.execute(
        "INSERT OR IGNORE INTO school_memberships (id, school_id, user_id, role, is_active)
         VALUES ('22222222-3333-4444-5555-666666666661', ?1, ?2, 'school_operator', 1)",
        params![school_id, user_id],
    )?;

    let ay_id = "33333333-3333-3333-3333-333333333333";
    conn.execute(
        "INSERT OR IGNORE INTO academic_years
         (id, school_id, year_label, semester, start_date, end_date, midterm_report_date, final_report_date, is_active)
         VALUES (?1, ?2, '2026/2027', 1, '2026-07-13', '2026-12-18', '2026-10-09', '2026-12-18', 1)",
        params![ay_id, school_id],
    )?;

    let subjects = [
        ("sub-sd-pai", "PAI", "Pendidikan Agama Islam dan Budi Pekerti", "PAI", "AGAMA", 1),
        ("sub-sd-ppkn", "PPKN", "Pendidikan Pancasila", "Pancasila", "UMUM", 2),
        ("sub-sd-bind", "BIND", "Bahasa Indonesia", "B. Indo", "UMUM", 3),
        ("sub-sd-mtk", "MTK", "Matematika", "MTK", "UMUM", 4),
        ("sub-sd-ipas", "IPAS", "Ilmu Pengetahuan Alam dan Sosial", "IPAS", "UMUM", 5),
        ("sub-sd-pjok", "PJOK", "Pendidikan Jasmani, Olahraga, dan Kesehatan", "PJOK", "UMUM", 6),
        ("sub-sd-sbd", "SBD", "Seni dan Budaya", "Seni", "UMUM", 7),
        ("sub-sd-bing", "BING", "Bahasa Inggris", "B. Ing", "UMUM", 8),
    ];
    for (sid, code, name, short, grp, ord) in subjects {
        conn.execute(
            "INSERT OR IGNORE INTO subjects (id, school_id, code, name, short_name, subject_group, education_level_code, sort_order, is_active)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'SD', ?7, 1)",
            params![sid, school_id, code, name, short, grp, ord],
        )?;
    }

    conn.execute(
        "INSERT OR IGNORE INTO extracurriculars (id, school_id, name, is_active) VALUES
         ('eks-pramuka', ?1, 'Pramuka', 1),
         ('eks-pmr', ?1, 'PMR / UKS', 1)",
        params![school_id],
    )?;

    Ok(())
}
