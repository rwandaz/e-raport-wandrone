use crate::db::{enqueue_outbox, new_uuid, now_iso, record_audit_log, DbState};
use crate::error::{AppError, AppResult};
use crate::models::TujuanPembelajaran;
use rusqlite::params;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::HashMap;
use tauri::State;

#[derive(Debug, Deserialize)]
pub struct GenerateTpInput {
    pub academic_year_id: String,
    pub subject_id: String,
    pub cp_id: Option<String>,
    pub custom_cp_text: Option<String>,
    pub grade_level_ids: Vec<i64>,
    pub semester_mode: String, // "SEMESTER_1" | "SEMESTER_2" | "AUTO_SPLIT"
    pub max_chars: Option<usize>,
    pub style: Option<String>, // "RAPOR" | "ATP"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GeneratedTpItem {
    pub tp_code: String,
    pub grade_level_id: i64,
    pub grade_label: String,
    pub target_semester: i64,
    pub competency: String,
    pub taxonomy_level: String,
    pub material_scope: String,
    pub description: String,
    pub char_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GeneratedTpPreview {
    pub source_cp_code: Option<String>,
    pub source_element: Option<String>,
    pub source_text: String,
    pub items: Vec<GeneratedTpItem>,
}

#[derive(Debug, Deserialize)]
pub struct BatchTpInput {
    pub academic_year_id: String,
    pub subject_id: String,
    pub grade_level_id: i64,
    pub cp_id: Option<String>,
    pub tp_code: String,
    pub description: String,
    pub target_semester: i64,
}

const KKO_TAXONOMY: &[(&str, &str)] = &[
    ("mengingat", "C1 Mengingat"),
    ("menyebutkan", "C1 Mengingat"),
    ("mengenal", "C1 Mengingat"),
    ("mengenali", "C1 Mengingat"),
    ("melafalkan", "C1 Mengingat"),
    ("menghafal", "C1 Mengingat"),
    ("membaca", "C2 Memahami"),
    ("memahami", "C2 Memahami"),
    ("memiliki", "C2 Memahami"),
    ("menjelaskan", "C2 Memahami"),
    ("mengidentifikasi", "C2 Memahami"),
    ("mengklasifikasikan", "C2 Memahami"),
    ("mengelompokkan", "C2 Memahami"),
    ("membedakan", "C2 Memahami"),
    ("menceritakan", "C2 Memahami"),
    ("menyimpulkan", "C2 Memahami"),
    ("menafsirkan", "C2 Memahami"),
    ("mendeskripsikan", "C2 Memahami"),
    ("menguraikan", "C2 Memahami"),
    ("menunjukkan", "C2 Memahami"),
    ("menemukan", "C2 Memahami"),
    ("mengamati", "C2 Memahami"),
    ("menyimak", "C2 Memahami"),
    ("memirsa", "C2 Memahami"),
    ("menerapkan", "C3 Menerapkan"),
    ("mengimplementasikan", "C3 Menerapkan"),
    ("menggunakan", "C3 Menerapkan"),
    ("melakukan", "C3 Menerapkan"),
    ("mempraktikkan", "C3 Menerapkan"),
    ("menghitung", "C3 Menerapkan"),
    ("mengukur", "C3 Menerapkan"),
    ("menentukan", "C3 Menerapkan"),
    ("menyelesaikan", "C3 Menerapkan"),
    ("mengurutkan", "C3 Menerapkan"),
    ("menyortir", "C3 Menerapkan"),
    ("menyajikan", "C3 Menerapkan"),
    ("mendemonstrasikan", "C3 Menerapkan"),
    ("melaksanakan", "C3 Menerapkan"),
    ("membiasakan", "Sikap/Karakter"),
    ("meneladani", "Sikap/Karakter"),
    ("menghargai", "Sikap/Karakter"),
    ("menghormati", "Sikap/Karakter"),
    ("menjaga", "Sikap/Karakter"),
    ("melestarikan", "Sikap/Karakter"),
    ("berpartisipasi", "Sikap/Karakter"),
    ("bersikap", "Sikap/Karakter"),
    ("menyadari", "Sikap/Karakter"),
    ("menganalisis", "C4 Menganalisis"),
    ("menganalisa", "C4 Menganalisis"),
    ("membandingkan", "C4 Menganalisis"),
    ("mengaitkan", "C4 Menganalisis"),
    ("menghubungkan", "C4 Menganalisis"),
    ("menyelidiki", "C4 Menganalisis"),
    ("menguji", "C4 Menganalisis"),
    ("mengolah", "C4 Menganalisis"),
    ("mengeksplorasi", "C4 Menganalisis"),
    ("mengevaluasi", "C5 Mengevaluasi"),
    ("menilai", "C5 Mengevaluasi"),
    ("merefleksikan", "C5 Mengevaluasi"),
    ("mengkritisi", "C5 Mengevaluasi"),
    ("membuktikan", "C5 Mengevaluasi"),
    ("mempertahankan", "C5 Mengevaluasi"),
    ("merumuskan", "C6 Mencipta"),
    ("merancang", "C6 Mencipta"),
    ("menciptakan", "C6 Mencipta"),
    ("membuat", "C6 Mencipta"),
    ("menyusun", "C6 Mencipta"),
    ("mengembangkan", "C6 Mencipta"),
    ("menghasilkan", "C6 Mencipta"),
    ("mengonstruksi", "C6 Mencipta"),
    ("menulis", "Keterampilan"),
    ("berbicara", "Keterampilan"),
    ("menyampaikan", "Keterampilan"),
    ("mempresentasikan", "Keterampilan"),
    ("mengomunikasikan", "Keterampilan"),
    ("mengkomunikasikan", "Keterampilan"),
    ("merespons", "Keterampilan"),
    ("menjawab", "Keterampilan"),
    ("menanggapi", "Keterampilan"),
    ("menggambar", "Keterampilan"),
    ("memainkan", "Keterampilan"),
    ("menyanyikan", "Keterampilan"),
];

fn lookup_kko(word: &str) -> Option<(&'static str, &'static str)> {
    let clean = word
        .trim_matches(|c: char| !c.is_alphabetic())
        .to_lowercase();
    KKO_TAXONOMY
        .iter()
        .find(|(verb, _)| *verb == clean)
        .copied()
}

fn strip_cp_preamble(raw: &str) -> String {
    let mut text = raw
        .replace('\n', " ")
        .replace('\r', " ")
        .replace('●', "; ")
        .replace('•', "; ");
    while text.contains("  ") {
        text = text.replace("  ", " ");
    }
    let mut trimmed = text.trim().to_string();

    let lower = trimmed.to_lowercase();
    if let Some(pos) = lower.find("sebagai berikut.") {
        trimmed = trimmed[pos + "sebagai berikut.".len()..].trim().to_string();
    } else if let Some(pos) = lower.find("sebagai berikut:") {
        trimmed = trimmed[pos + "sebagai berikut:".len()..].trim().to_string();
    }

    // Remove Contoh: ... blocks that bloat TP sentences
    if let Some(pos) = trimmed.find("Contoh:") {
        let before = trimmed[..pos].trim();
        if before.len() > 25 {
            trimmed = before.to_string();
        }
    }
    trimmed
}

fn strip_subject_prefix(clause: &str) -> String {
    let prefixes = [
        "peserta didik mampu ",
        "peserta didik dapat ",
        "peserta didik ",
        "murid mampu ",
        "murid dapat ",
        "murid ",
        "siswa mampu ",
        "siswa dapat ",
        "mampu ",
        "dapat ",
    ];
    let mut current = clause.trim().to_string();
    loop {
        let lower = current.to_lowercase();
        let mut matched = false;
        for p in prefixes {
            if lower.starts_with(p) {
                current = current[p.len()..].trim().to_string();
                matched = true;
                break;
            }
        }
        if !matched {
            break;
        }
    }
    current
}

fn split_clauses_smart(text: &str) -> Vec<String> {
    // First pass: split on sentence terminators and semicolons
    let primary: Vec<String> = text
        .split(['.', ';'])
        .map(|s| s.trim())
        .filter(|s| s.split_whitespace().count() >= 3)
        .map(|s| s.to_string())
        .collect();

    let mut result = Vec::new();
    for seg in primary {
        // Second pass: split on ", serta ", ", dan ", " serta ", " dan " only when
        // both sides have substantial content and the right side starts with a KKO
        let tokens: Vec<&str> = seg.split_whitespace().collect();
        let mut start_idx = 0usize;
        for i in 0..tokens.len() {
            let tok_clean = tokens[i]
                .trim_matches(|c: char| !c.is_alphabetic())
                .to_lowercase();
            let prev_ends_comma = i > 0 && tokens[i - 1].ends_with(',');
            let is_conj = tok_clean == "serta" || (tok_clean == "dan" && prev_ends_comma);

            if is_conj && i - start_idx >= 4 && i + 1 < tokens.len() {
                let next_clean = strip_subject_prefix(&tokens[i + 1..].join(" "));
                let first_next = next_clean.split_whitespace().next().unwrap_or("");
                if lookup_kko(first_next).is_some() && next_clean.split_whitespace().count() >= 3 {
                    let left = tokens[start_idx..i].join(" ").trim_end_matches(',').trim().to_string();
                    if left.split_whitespace().count() >= 3 {
                        result.push(left);
                        start_idx = i + 1;
                    }
                }
            }
        }
        let tail = tokens[start_idx..].join(" ").trim().to_string();
        if tail.split_whitespace().count() >= 3 {
            result.push(tail);
        }
    }

    if result.is_empty() && !text.trim().is_empty() {
        result.push(text.trim().to_string());
    }
    result
}

fn extract_competency_and_scope(clause: &str) -> (String, String, String) {
    let clean = strip_subject_prefix(clause);
    let words: Vec<&str> = clean.split_whitespace().collect();
    if words.is_empty() {
        return ("Memahami".into(), "C2 Memahami".into(), clean);
    }

    let mut verbs: Vec<String> = Vec::new();
    let mut taxonomy = "C2 Memahami";
    let mut idx = 0usize;

    while idx < words.len() {
        let w = words[idx];
        let w_clean = w.trim_matches(|c: char| !c.is_alphabetic()).to_lowercase();
        if let Some((verb, tax)) = lookup_kko(&w_clean) {
            if verbs.is_empty() {
                taxonomy = tax;
            }
            verbs.push(verb.to_string());
            idx += 1;
            // Allow chained verbs like "membaca, menulis, dan membandingkan"
            if idx < words.len() {
                let next_lower = words[idx].to_lowercase();
                if next_lower == "dan" || next_lower == "serta" || next_lower == "atau" {
                    if idx + 1 < words.len() && lookup_kko(words[idx + 1]).is_some() {
                        idx += 1;
                        continue;
                    }
                } else if w.ends_with(',') && lookup_kko(words[idx]).is_some() {
                    continue;
                }
            }
            break;
        } else {
            break;
        }
    }

    if verbs.is_empty() {
        let first = words[0].trim_matches(|c: char| !c.is_alphabetic());
        let scope = words[1..].join(" ");
        return (
            capitalize_first(first),
            "Kompetensi Umum".into(),
            if scope.is_empty() { clean.clone() } else { scope },
        );
    }

    let comp = verbs
        .iter()
        .map(|v| capitalize_first(v))
        .collect::<Vec<_>>()
        .join(", ");
    let scope = words[idx..].join(" ").trim().to_string();
    let final_scope = if scope.is_empty() { clean.clone() } else { scope };

    (comp, taxonomy.to_string(), final_scope)
}

fn capitalize_first(s: &str) -> String {
    let mut chars = s.chars();
    match chars.next() {
        None => String::new(),
        Some(first) => first.to_uppercase().collect::<String>() + chars.as_str(),
    }
}

fn lowercase_first(s: &str) -> String {
    let mut chars = s.chars();
    match chars.next() {
        None => String::new(),
        Some(first) => first.to_lowercase().collect::<String>() + chars.as_str(),
    }
}

fn truncate_cleanly(text: &str, max_chars: usize) -> String {
    let cleaned = text.trim().trim_end_matches(['.', ';', ',']).trim();
    if cleaned.chars().count() <= max_chars {
        return cleaned.to_string();
    }
    let slice: String = cleaned.chars().take(max_chars).collect();
    let cut_pos = slice
        .rfind(|c: char| c == ' ' || c == ',')
        .unwrap_or(slice.len());
    let mut truncated = slice[..cut_pos].trim().trim_end_matches([',', ';']).trim().to_string();

    // Avoid ending on dangling Indonesian prepositions/conjunctions
    let dangling = ["di", "ke", "dari", "yang", "dan", "serta", "atau", "dengan", "pada", "untuk", "dalam", "sebagai"];
    loop {
        let last_word = truncated.split_whitespace().last().unwrap_or("").to_lowercase();
        if dangling.contains(&last_word.as_str()) {
            if let Some(pos) = truncated.rfind(' ') {
                truncated = truncated[..pos].trim().trim_end_matches(',').trim().to_string();
                continue;
            }
        }
        break;
    }
    truncated
}

fn format_tp_sentence(clause: &str, style: &str, max_chars: usize) -> String {
    let clean = strip_subject_prefix(clause);
    if style == "ATP" {
        let base = format!("Peserta didik mampu {}", lowercase_first(&clean));
        let clipped = truncate_cleanly(&base, max_chars.saturating_sub(1));
        format!("{}.", clipped)
    } else {
        let base = capitalize_first(&clean);
        truncate_cleanly(&base, max_chars)
    }
}

pub fn generate_tp_items_from_text(
    cp_text: &str,
    subject_code: &str,
    grades: &[(i64, i64, String)], // (grade_level_id, grade_number, label)
    existing_max_seq: &HashMap<i64, usize>,
    semester_mode: &str,
    max_chars: usize,
    style: &str,
) -> Vec<GeneratedTpItem> {
    let normalized = strip_cp_preamble(cp_text);
    let clauses = split_clauses_smart(&normalized);
    if grades.is_empty() || clauses.is_empty() {
        return Vec::new();
    }

    let n_clauses = clauses.len();
    let n_grades = grades.len();
    let mut seq_counters: HashMap<i64, usize> = existing_max_seq.clone();
    let mut items = Vec::with_capacity(n_clauses);

    // Track per-grade counts to split Semester 1 & 2 cleanly in AUTO_SPLIT mode
    let mut per_grade_slots: Vec<Vec<usize>> = vec![Vec::new(); n_grades];
    for idx in 0..n_clauses {
        let g_idx = (idx * n_grades) / n_clauses;
        per_grade_slots[g_idx.min(n_grades - 1)].push(idx);
    }

    for (g_idx, slot_indices) in per_grade_slots.iter().enumerate() {
        let (grade_id, grade_num, grade_label) = &grades[g_idx];
        let slot_len = slot_indices.len();

        for (pos_in_grade, &clause_idx) in slot_indices.iter().enumerate() {
            let clause = &clauses[clause_idx];
            let (competency, taxonomy_level, material_scope) = extract_competency_and_scope(clause);
            let description = format_tp_sentence(clause, style, max_chars);

            let target_semester = match semester_mode {
                "SEMESTER_2" => 2,
                "AUTO_SPLIT" => {
                    if slot_len <= 1 {
                        if g_idx % 2 == 0 { 1 } else { 2 }
                    } else if pos_in_grade < slot_len.div_ceil(2) {
                        1
                    } else {
                        2
                    }
                }
                _ => 1,
            };

            let next_seq = seq_counters.entry(*grade_id).or_insert(0);
            *next_seq += 1;
            let tp_code = format!("TP.{}.{}.{}", subject_code, grade_num, *next_seq);
            let char_count = description.chars().count();

            items.push(GeneratedTpItem {
                tp_code,
                grade_level_id: *grade_id,
                grade_label: grade_label.clone(),
                target_semester,
                competency,
                taxonomy_level,
                material_scope,
                description,
                char_count,
            });
        }
    }

    items
}

#[tauri::command]
pub fn generate_tp_from_cp(
    state: State<'_, DbState>,
    input: GenerateTpInput,
) -> AppResult<GeneratedTpPreview> {
    let session = state.require_session()?;
    if input.grade_level_ids.is_empty() {
        return Err(AppError::Validation(
            "Pilih minimal satu kelas target untuk generate TP".into(),
        ));
    }

    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;

    let subject_code: String = conn
        .query_row(
            "SELECT code FROM subjects WHERE id = ?1 AND school_id = ?2",
            params![input.subject_id, session.school_id],
            |r| r.get(0),
        )
        .map_err(|_| AppError::Validation("Mata pelajaran tidak ditemukan".into()))?;

    let mut source_cp_code: Option<String> = None;
    let mut source_element: Option<String> = None;
    let mut cp_desc = String::new();

    if let Some(ref cp_id) = input.cp_id {
        if !cp_id.trim().is_empty() {
            let row: (String, String, String) = conn
                .query_row(
                    "SELECT cp_code, element_name, description FROM capaian_pembelajaran WHERE id = ?1",
                    params![cp_id],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                )
                .map_err(|_| AppError::Validation("Capaian Pembelajaran tidak ditemukan".into()))?;
            source_cp_code = Some(row.0);
            source_element = Some(row.1);
            cp_desc = row.2;
        }
    }

    if let Some(ref custom) = input.custom_cp_text {
        if !custom.trim().is_empty() {
            cp_desc = custom.trim().to_string();
        }
    }

    if cp_desc.trim().is_empty() {
        return Err(AppError::Validation(
            "Pilih CP Induk atau masukkan teks CP terlebih dahulu".into(),
        ));
    }

    let mut grades: Vec<(i64, i64, String)> = Vec::new();
    for gid in &input.grade_level_ids {
        if let Ok(g) = conn.query_row(
            "SELECT id, grade_number, label FROM grade_levels WHERE id = ?1",
            params![gid],
            |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?, r.get::<_, String>(2)?)),
        ) {
            grades.push(g);
        }
    }
    grades.sort_by_key(|g| g.1);

    if grades.is_empty() {
        return Err(AppError::Validation("Kelas target tidak valid".into()));
    }

    let mut existing_max_seq: HashMap<i64, usize> = HashMap::new();
    for (gid, _, _) in &grades {
        let mut stmt = conn.prepare(
            "SELECT tp_code FROM tujuan_pembelajaran
             WHERE school_id = ?1 AND academic_year_id = ?2 AND subject_id = ?3 AND grade_level_id = ?4",
        )?;
        let codes: Vec<String> = stmt
            .query_map(
                params![session.school_id, input.academic_year_id, input.subject_id, gid],
                |r| r.get(0),
            )?
            .collect::<Result<Vec<_>, _>>()?;
        let mut max_n = 0usize;
        for c in codes {
            if let Some(last) = c.rsplit('.').next() {
                if let Ok(n) = last.parse::<usize>() {
                    if n > max_n {
                        max_n = n;
                    }
                }
            }
        }
        existing_max_seq.insert(*gid, max_n);
    }

    let max_chars = input.max_chars.unwrap_or(140).clamp(60, 300);
    let style = input.style.as_deref().unwrap_or("RAPOR");
    let items = generate_tp_items_from_text(
        &cp_desc,
        &subject_code,
        &grades,
        &existing_max_seq,
        &input.semester_mode,
        max_chars,
        style,
    );

    Ok(GeneratedTpPreview {
        source_cp_code,
        source_element,
        source_text: cp_desc,
        items,
    })
}

#[tauri::command]
pub fn batch_upsert_tujuan_pembelajaran(
    state: State<'_, DbState>,
    items: Vec<BatchTpInput>,
) -> AppResult<Vec<TujuanPembelajaran>> {
    let session = state.require_session()?;
    if items.is_empty() {
        return Err(AppError::Validation("Tidak ada TP yang dipilih untuk disimpan".into()));
    }
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let now = now_iso();
    let mut saved = Vec::with_capacity(items.len());

    for item in items {
        let code = item.tp_code.trim();
        let desc = item.description.trim();
        if code.is_empty() || desc.is_empty() {
            continue;
        }
        let id = new_uuid();
        conn.execute(
            "INSERT INTO tujuan_pembelajaran
             (id, school_id, academic_year_id, subject_id, grade_level_id, cp_id, tp_code, description, target_semester, created_by_user_id, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?11)
             ON CONFLICT(school_id, academic_year_id, subject_id, grade_level_id, tp_code) DO UPDATE SET
                cp_id = excluded.cp_id,
                description = excluded.description,
                target_semester = excluded.target_semester,
                updated_at = excluded.updated_at",
            params![
                id,
                session.school_id,
                item.academic_year_id,
                item.subject_id,
                item.grade_level_id,
                item.cp_id,
                code,
                desc,
                item.target_semester,
                session.user_id,
                now,
            ],
        )?;
        let actual_id: String = conn.query_row(
            "SELECT id FROM tujuan_pembelajaran
             WHERE school_id = ?1 AND academic_year_id = ?2 AND subject_id = ?3 AND grade_level_id = ?4 AND tp_code = ?5",
            params![
                session.school_id,
                item.academic_year_id,
                item.subject_id,
                item.grade_level_id,
                code
            ],
            |r| r.get(0),
        )?;

        enqueue_outbox(
            &conn,
            "tujuan_pembelajaran",
            &actual_id,
            "UPSERT",
            &json!({
                "id": actual_id,
                "school_id": session.school_id,
                "academic_year_id": item.academic_year_id,
                "subject_id": item.subject_id,
                "grade_level_id": item.grade_level_id,
                "cp_id": item.cp_id,
                "tp_code": code,
                "description": desc,
                "target_semester": item.target_semester,
                "updated_at": now
            }),
        )?;

        saved.push(TujuanPembelajaran {
            id: actual_id,
            school_id: session.school_id.clone(),
            academic_year_id: item.academic_year_id,
            subject_id: item.subject_id,
            subject_name: None,
            grade_level_id: item.grade_level_id,
            grade_label: None,
            cp_id: item.cp_id,
            tp_code: code.to_string(),
            description: desc.to_string(),
            target_semester: item.target_semester,
            is_active: true,
        });
    }

    record_audit_log(
        &conn,
        Some(&session.school_id),
        Some(&session.user_id),
        "INSERT",
        "tujuan_pembelajaran",
        None,
        Some(&json!({ "batch_count": saved.len() })),
    )?;

    Ok(saved)
}
