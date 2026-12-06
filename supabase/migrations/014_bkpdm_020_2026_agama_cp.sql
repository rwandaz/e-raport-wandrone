-- ============================================================================
-- MIGRATION 014: SINKRONISASI CP PENDIDIKAN AGAMA & BUDI PEKERTI (SK BKPDM 020/2026)
-- Memperbarui dan melengkapi Capaian Pembelajaran (CP) SD/MI untuk 6 mapel
-- Pendidikan Agama (PAI, PAK, PAKAT, PAH, PAB, PAKH) Fase A, B, dan C sesuai
-- Keputusan Kepala BKPDM Kemendikdasmen Nomor 020 Tahun 2026 tentang Perubahan
-- atas Keputusan Kepala BSKAP Nomor 046/H/KR/2025.
-- ============================================================================

INSERT INTO public.regulation_versions (
    id, code, title, issuing_body, effective_date, scope_note, document_url, is_active
) VALUES (
    'reg-bkpdm-020-2026',
    'BKPDM-020-2026',
    'Keputusan Kepala BKPDM Kemendikdasmen Nomor 020 Tahun 2026 tentang Perubahan atas Keputusan Kepala BSKAP Nomor 046/H/KR/2025',
    'BKPDM Kemendikdasmen',
    '2026-06-11',
    'Perubahan terbatas khusus untuk Capaian Pembelajaran Pendidikan Agama dan Budi Pekerti.',
    'https://kurikulum.kemendikdasmen.go.id',
    TRUE
)
ON CONFLICT (id) DO UPDATE SET
    code = EXCLUDED.code,
    title = EXCLUDED.title,
    issuing_body = EXCLUDED.issuing_body,
    effective_date = EXCLUDED.effective_date,
    scope_note = EXCLUDED.scope_note,
    document_url = EXCLUDED.document_url,
    is_active = TRUE;

-- Hapus stub lama PAK Fase B & C dari seed 002 yang sebelumnya terpotong/tidak berurutan
-- (tujuan_pembelajaran.cp_id memakai ON DELETE SET NULL sehingga TP yang sudah dibuat tetap aman).
DELETE FROM public.capaian_pembelajaran
WHERE school_id IS NULL
  AND id IN (
      'cp-046-sd-b-pak-01', 'cp-046-mi-b-pak-01',
      'cp-046-sd-b-pak-02', 'cp-046-mi-b-pak-02',
      'cp-046-sd-c-pak-01', 'cp-046-mi-c-pak-01',
      'cp-046-sd-c-pak-02', 'cp-046-mi-c-pak-02'
  );

-- Upsert seluruh CP SD & MI Pendidikan Agama dan Budi Pekerti sesuai BKPDM-020-2026.
-- ID lama (cp-046-...) dipertahankan untuk elemen 1-to-1 agar relasi TP tetap terjaga.
WITH agama_cp (
    sd_id, mi_id, phase_code, subject_code, subject_name,
    element_name, cp_code, description, sort_order
) AS (
    VALUES
    -- ========================================================================
    -- 1. PENDIDIKAN AGAMA ISLAM DAN BUDI PEKERTI (PAI) — Lampiran I (1.1)
    -- ========================================================================
    ('cp-046-sd-a-pai-01', 'cp-046-mi-a-pai-01', 'A', 'PAI', 'Pendidikan Agama Islam dan Budi Pekerti', 'Al-Qur''an Hadis', 'CP-A-PAI-01',
     'Membaca dan membedakan huruf hijaiah berharakat, huruf hijaiah bersambung; menghafal Surah al-Fātiḥah, beberapa surah pendek Al-Qur''an, dan hadis tentang kebersihan.', 0),
    ('cp-046-sd-a-pai-02', 'cp-046-mi-a-pai-02', 'A', 'PAI', 'Pendidikan Agama Islam dan Budi Pekerti', 'Akidah', 'CP-A-PAI-02',
     'Menjelaskan dan meyakini rukun iman, iman kepada Allah Swt., beberapa asmaulhusna, dan iman kepada malaikat.', 1),
    ('cp-046-sd-a-pai-03', 'cp-046-mi-a-pai-03', 'A', 'PAI', 'Pendidikan Agama Islam dan Budi Pekerti', 'Akhlak', 'CP-A-PAI-03',
     'Menerapkan akhlak terhadap Allah Swt. dengan menyucikan dan memuji-Nya, dan akhlak terhadap diri sendiri.', 3),
    ('cp-046-sd-a-pai-04', 'cp-046-mi-a-pai-04', 'A', 'PAI', 'Pendidikan Agama Islam dan Budi Pekerti', 'Fikih', 'CP-A-PAI-04',
     'Menerapkan rukun Islam, syahadatain, tata cara bersuci, salat fardu, zikir dan berdoa setelah salat.', 5),
    ('cp-046-sd-a-pai-05', 'cp-046-mi-a-pai-05', 'A', 'PAI', 'Pendidikan Agama Islam dan Budi Pekerti', 'Sejarah Peradaban Islam', 'CP-A-PAI-05',
     'Menceritakan kisah keteladanan beberapa nabi dan rasul.', 7),

    ('cp-046-sd-b-pai-01', 'cp-046-mi-b-pai-01', 'B', 'PAI', 'Pendidikan Agama Islam dan Budi Pekerti', 'Al-Qur''an Hadis', 'CP-B-PAI-01',
     'Membaca, menulis, dan membedakan huruf hijaiah bersambung; menghafal dan menjelaskan beberapa surah pendek, hadis tentang kewajiban salat dan menjaga hubungan baik dengan sesama.', 8),
    ('cp-046-sd-b-pai-02', 'cp-046-mi-b-pai-02', 'B', 'PAI', 'Pendidikan Agama Islam dan Budi Pekerti', 'Akidah', 'CP-B-PAI-02',
     'Menjelaskan dan meyakini sifat-sifat Allah Swt., iman kepada kitab-kitab Allah Swt., beberapa asmaulhusna, dan iman kepada rasul-rasul Allah Swt.', 9),
    ('cp-046-sd-b-pai-03', 'cp-046-mi-b-pai-03', 'B', 'PAI', 'Pendidikan Agama Islam dan Budi Pekerti', 'Akhlak', 'CP-B-PAI-03',
     'Menerapkan akhlak terhadap Allah Swt. dengan berbaik sangka kepada-Nya, akhlak terhadap orang tua, keluarga, dan guru.', 11),
    ('cp-046-sd-b-pai-04', 'cp-046-mi-b-pai-04', 'B', 'PAI', 'Pendidikan Agama Islam dan Budi Pekerti', 'Fikih', 'CP-B-PAI-04',
     'Menerapkan azan dan ikamah, salat jumat dan salat sunah; menjelaskan balig dan tanggung jawab yang menyertainya (taklīf).', 13),
    ('cp-046-sd-b-pai-05', 'cp-046-mi-b-pai-05', 'B', 'PAI', 'Pendidikan Agama Islam dan Budi Pekerti', 'Sejarah Peradaban Islam', 'CP-B-PAI-05',
     'Menceritakan dan menjelaskan kisah Nabi Muhammad saw. sebelum dan sesudah menjadi rasul periode Makkah.', 15),

    ('cp-046-sd-c-pai-01', 'cp-046-mi-c-pai-01', 'C', 'PAI', 'Pendidikan Agama Islam dan Budi Pekerti', 'Al-Qur''an Hadis', 'CP-C-PAI-01',
     'Membaca, menulis, dan membedakan huruf hijaiah bersambung; menjelaskan beberapa surah pendek dan hadis tentang berbuat baik kepada orang tua, guru, dan teman.', 16),
    ('cp-046-sd-c-pai-02', 'cp-046-mi-c-pai-02', 'C', 'PAI', 'Pendidikan Agama Islam dan Budi Pekerti', 'Akidah', 'CP-C-PAI-02',
     'Menjelaskan dan meyakini beberapa asmaulhusna, iman kepada hari akhir, iman kepada qadā'' dan qadar.', 17),
    ('cp-046-sd-c-pai-03', 'cp-046-mi-c-pai-03', 'C', 'PAI', 'Pendidikan Agama Islam dan Budi Pekerti', 'Akhlak', 'CP-C-PAI-03',
     'Menerapkan akhlak terhadap Allah Swt. dengan berdoa dan bertawakal kepada-Nya, akhlak terhadap teman, tetangga, non-muslim, hewan, dan tumbuhan.', 19),
    ('cp-046-sd-c-pai-04', 'cp-046-mi-c-pai-04', 'C', 'PAI', 'Pendidikan Agama Islam dan Budi Pekerti', 'Fikih', 'CP-C-PAI-04',
     'Menerapkan puasa wajib dan sunah, makanan minuman yang halal dan haram, zakat, infak, sedekah, dan wakaf.', 21),
    ('cp-046-sd-c-pai-05', 'cp-046-mi-c-pai-05', 'C', 'PAI', 'Pendidikan Agama Islam dan Budi Pekerti', 'Sejarah Peradaban Islam', 'CP-C-PAI-05',
     'Menceritakan kisah Nabi Muhammad saw. periode Madinah dan khulafaurasyidin.', 23),

    -- ========================================================================
    -- 2. PENDIDIKAN AGAMA KRISTEN DAN BUDI PEKERTI (PAK) — Lampiran I (1.2)
    -- ========================================================================
    ('cp-046-sd-a-pak-01', 'cp-046-mi-a-pak-01', 'A', 'PAK', 'Pendidikan Agama Kristen dan Budi Pekerti', 'Allah Berkarya — Allah Pencipta', 'CP-A-PAK-01',
     'Murid memahami Allah menciptakan dirinya sebagai pribadi yang istimewa dan membangun interaksi dengan lingkungan terdekat.', 51),
    ('cp-046-sd-a-pak-02', 'cp-046-mi-a-pak-02', 'A', 'PAK', 'Pendidikan Agama Kristen dan Budi Pekerti', 'Allah Berkarya — Allah Pemelihara', 'CP-A-PAK-02',
     'Murid memahami pemeliharaan Allah pada dirinya melalui kehadiran keluarga.', 52),
    ('cp-020-sd-a-pak-03', 'cp-020-mi-a-pak-03', 'A', 'PAK', 'Pendidikan Agama Kristen dan Budi Pekerti', 'Manusia dan Nilai-nilai Kristiani — Hakikat Manusia', 'CP-A-PAK-03',
     'Murid memahami diri sebagai pribadi yang bertumbuh dan berkembang.', 53),
    ('cp-020-sd-a-pak-04', 'cp-020-mi-a-pak-04', 'A', 'PAK', 'Pendidikan Agama Kristen dan Budi Pekerti', 'Manusia dan Nilai-nilai Kristiani — Nilai-nilai Kristiani', 'CP-A-PAK-04',
     'Murid memahami makna kebaikan, ramah dan sopan di rumah dan di sekolah.', 54),
    ('cp-020-sd-a-pak-05', 'cp-020-mi-a-pak-05', 'A', 'PAK', 'Pendidikan Agama Kristen dan Budi Pekerti', 'Gereja dan Masyarakat Majemuk — Tugas Panggilan Gereja', 'CP-A-PAK-05',
     'Murid memahami keberadaan gereja sebagai wadah berkumpul dan beribadah serta kewajiban berdoa dan memuji Tuhan.', 55),
    ('cp-020-sd-a-pak-06', 'cp-020-mi-a-pak-06', 'A', 'PAK', 'Pendidikan Agama Kristen dan Budi Pekerti', 'Gereja dan Masyarakat Majemuk — Masyarakat Majemuk', 'CP-A-PAK-06',
     'Murid memahami keragaman suku bangsa sebagai anugerah Allah.', 56),
    ('cp-020-sd-a-pak-07', 'cp-020-mi-a-pak-07', 'A', 'PAK', 'Pendidikan Agama Kristen dan Budi Pekerti', 'Alam dan Lingkungan Hidup — Alam Ciptaan Allah', 'CP-A-PAK-07',
     'Murid memahami alam dan lingkungan hidup sebagai ciptaan Allah.', 57),
    ('cp-020-sd-a-pak-08', 'cp-020-mi-a-pak-08', 'A', 'PAK', 'Pendidikan Agama Kristen dan Budi Pekerti', 'Alam dan Lingkungan Hidup — Tanggung Jawab Manusia Terhadap Alam', 'CP-A-PAK-08',
     'Murid memahami tugas memelihara alam dan lingkungan hidup di rumah dan di sekolah.', 58),

    ('cp-020-sd-b-pak-01', 'cp-020-mi-b-pak-01', 'B', 'PAK', 'Pendidikan Agama Kristen dan Budi Pekerti', 'Allah Berkarya — Allah Pencipta', 'CP-B-PAK-01',
     'Murid memahami Allah menciptakan flora dan fauna, serta manusia (perempuan dan laki-laki).', 59),
    ('cp-020-sd-b-pak-02', 'cp-020-mi-b-pak-02', 'B', 'PAK', 'Pendidikan Agama Kristen dan Budi Pekerti', 'Allah Berkarya — Allah Pemelihara', 'CP-B-PAK-02',
     'Murid memahami pemeliharaan Allah pada dirinya dan melalui kehadiran orang-orang di sekitarnya.', 60),
    ('cp-020-sd-b-pak-03', 'cp-020-mi-b-pak-03', 'B', 'PAK', 'Pendidikan Agama Kristen dan Budi Pekerti', 'Allah Berkarya — Allah Penyelamat', 'CP-B-PAK-03',
     'Murid memahami Allah sebagai penyelamat.', 61),
    ('cp-020-sd-b-pak-04', 'cp-020-mi-b-pak-04', 'B', 'PAK', 'Pendidikan Agama Kristen dan Budi Pekerti', 'Allah Berkarya — Allah Pembaru', 'CP-B-PAK-04',
     'Murid mengenal Allah pembaru.', 62),
    ('cp-020-sd-b-pak-05', 'cp-020-mi-b-pak-05', 'B', 'PAK', 'Pendidikan Agama Kristen dan Budi Pekerti', 'Manusia dan Nilai-nilai Kristiani — Hakikat Manusia', 'CP-B-PAK-05',
     'Murid memahami diri sebagai makhluk individu dan sosial yang dapat bergaul dan bekerja sama dengan teman, saudara, dan orang tua.', 63),
    ('cp-020-sd-b-pak-06', 'cp-020-mi-b-pak-06', 'B', 'PAK', 'Pendidikan Agama Kristen dan Budi Pekerti', 'Manusia dan Nilai-nilai Kristiani — Nilai-nilai Kristiani', 'CP-B-PAK-06',
     'Murid memahami sikap disiplin di rumah dan di sekolah.', 64),
    ('cp-020-sd-b-pak-07', 'cp-020-mi-b-pak-07', 'B', 'PAK', 'Pendidikan Agama Kristen dan Budi Pekerti', 'Gereja dan Masyarakat Majemuk — Tugas Panggilan Gereja', 'CP-B-PAK-07',
     'Murid memahami tugas panggilan gereja untuk bersekutu, bersaksi, dan melayani.', 65),
    ('cp-020-sd-b-pak-08', 'cp-020-mi-b-pak-08', 'B', 'PAK', 'Pendidikan Agama Kristen dan Budi Pekerti', 'Gereja dan Masyarakat Majemuk — Masyarakat Majemuk', 'CP-B-PAK-08',
     'Murid memahami keragaman budaya dan agama sebagai anugerah Allah.', 66),
    ('cp-020-sd-b-pak-09', 'cp-020-mi-b-pak-09', 'B', 'PAK', 'Pendidikan Agama Kristen dan Budi Pekerti', 'Alam dan Lingkungan Hidup — Alam Ciptaan Allah', 'CP-B-PAK-09',
     'Murid memahami Allah hadir dalam berbagai fenomena alam.', 67),
    ('cp-020-sd-b-pak-10', 'cp-020-mi-b-pak-10', 'B', 'PAK', 'Pendidikan Agama Kristen dan Budi Pekerti', 'Alam dan Lingkungan Hidup — Tanggung Jawab Manusia Terhadap Alam', 'CP-B-PAK-10',
     'Murid memahami upaya memelihara alam dan lingkungan sekitarnya.', 68),

    ('cp-020-sd-c-pak-01', 'cp-020-mi-c-pak-01', 'C', 'PAK', 'Pendidikan Agama Kristen dan Budi Pekerti', 'Allah Berkarya — Allah Pencipta', 'CP-C-PAK-01',
     'Murid memahami Allah Pencipta berkarya melalui keluarga, sekolah, dan masyarakat.', 69),
    ('cp-020-sd-c-pak-02', 'cp-020-mi-c-pak-02', 'C', 'PAK', 'Pendidikan Agama Kristen dan Budi Pekerti', 'Allah Berkarya — Allah Pemelihara', 'CP-C-PAK-02',
     'Murid memahami Allah memelihara seluruh umat manusia termasuk mereka yang berkebutuhan khusus.', 70),
    ('cp-020-sd-c-pak-03', 'cp-020-mi-c-pak-03', 'C', 'PAK', 'Pendidikan Agama Kristen dan Budi Pekerti', 'Allah Berkarya — Allah Penyelamat', 'CP-C-PAK-03',
     'Murid memahami Allah menyelamatkan manusia melalui Yesus Kristus.', 71),
    ('cp-020-sd-c-pak-04', 'cp-020-mi-c-pak-04', 'C', 'PAK', 'Pendidikan Agama Kristen dan Budi Pekerti', 'Allah Berkarya — Allah Pembaru', 'CP-C-PAK-04',
     'Murid memahami Allah membarui hidup Manusia.', 72),
    ('cp-020-sd-c-pak-05', 'cp-020-mi-c-pak-05', 'C', 'PAK', 'Pendidikan Agama Kristen dan Budi Pekerti', 'Manusia dan Nilai-nilai Kristiani — Hakikat Manusia', 'CP-C-PAK-05',
     'Murid memahami bahwa manusia adalah makhluk terbatas.', 73),
    ('cp-020-sd-c-pak-06', 'cp-020-mi-c-pak-06', 'C', 'PAK', 'Pendidikan Agama Kristen dan Budi Pekerti', 'Manusia dan Nilai-nilai Kristiani — Nilai-nilai Kristiani', 'CP-C-PAK-06',
     'Murid memahami buah Roh dalam interaksi antar sesama.', 74),
    ('cp-020-sd-c-pak-07', 'cp-020-mi-c-pak-07', 'C', 'PAK', 'Pendidikan Agama Kristen dan Budi Pekerti', 'Gereja dan Masyarakat Majemuk — Tugas Panggilan Gereja', 'CP-C-PAK-07',
     'Murid memahami pelayanan terhadap sesama sebagai tanggung jawab orang beriman dalam kehidupan.', 75),
    ('cp-020-sd-c-pak-08', 'cp-020-mi-c-pak-08', 'C', 'PAK', 'Pendidikan Agama Kristen dan Budi Pekerti', 'Gereja dan Masyarakat Majemuk — Masyarakat Majemuk', 'CP-C-PAK-08',
     'Murid memahami hidup rukun dan toleransi dalam masyarakat majemuk.', 76),
    ('cp-020-sd-c-pak-09', 'cp-020-mi-c-pak-09', 'C', 'PAK', 'Pendidikan Agama Kristen dan Budi Pekerti', 'Alam dan Lingkungan Hidup — Alam Ciptaan Allah', 'CP-C-PAK-09',
     'Murid memahami Allah hadir melalui alam ciptaan.', 77),
    ('cp-020-sd-c-pak-10', 'cp-020-mi-c-pak-10', 'C', 'PAK', 'Pendidikan Agama Kristen dan Budi Pekerti', 'Alam dan Lingkungan Hidup — Tanggung Jawab Manusia Terhadap Alam', 'CP-C-PAK-10',
     'Murid memahami tanggung jawab orang beriman dalam memelihara alam dan lingkungan hidup.', 78),

    -- ========================================================================
    -- 3. PENDIDIKAN AGAMA KATOLIK DAN BUDI PEKERTI (PAKAT) — Lampiran I (1.3)
    -- ========================================================================
    ('cp-046-sd-a-pakat-01', 'cp-046-mi-a-pakat-01', 'A', 'PAKAT', 'Pendidikan Agama Katolik dan Budi Pekerti', 'Pribadi murid', 'CP-A-PAKAT-01',
     'Murid memahami dirinya sebagai pribadi yang dicintai Tuhan, memiliki anggota tubuh yang berguna, memahami cara merawat tubuhnya; memahami teman-teman, lingkungan rumah dan sekolah sebagai tempat mengembangkan potensi diri.', 73),
    ('cp-046-sd-a-pakat-02', 'cp-046-mi-a-pakat-02', 'A', 'PAKAT', 'Pendidikan Agama Katolik dan Budi Pekerti', 'Yesus Kristus', 'CP-A-PAKAT-02',
     'Murid memahami bahwa Tuhan menciptakan langit, bumi, dan seluruh isinya; memahami tokoh-tokoh iman di dalam Perjanjian Lama (Nuh, Abraham, Ishak, dan Yakub); memahami kisah kelahiran Tuhan Yesus, kisah tiga orang Majus, masa kanak-kanak Yesus di Nazaret, Yesus dipersembahkan di Bait Allah, dan berada di Bait Allah pada umur 12 tahun.', 75),
    ('cp-046-sd-a-pakat-03', 'cp-046-mi-a-pakat-03', 'A', 'PAKAT', 'Pendidikan Agama Katolik dan Budi Pekerti', 'Gereja', 'CP-A-PAKAT-03',
     'Murid memahami imannya dengan cara membuat tanda salib, berdoa Bapa Kami, Salam Maria, dan Kemuliaan; memahami iman dengan melaksanakan perintah Allah, dan membiasakan diri dengan berdoa pujian, syukur dan permohonan.', 77),
    ('cp-046-sd-a-pakat-04', 'cp-046-mi-a-pakat-04', 'A', 'PAKAT', 'Pendidikan Agama Katolik dan Budi Pekerti', 'Masyarakat', 'CP-A-PAKAT-04',
     'Murid memahami lingkungan keluarga, dan teman-teman, memiliki kebiasaan bekerja sama dengan anggota keluarga dan teman-teman; memahami iman di tengah masyarakat melalui kebiasaan hidup rukun dengan tetangga dan bergotong royong merawat lingkungan.', 79),

    ('cp-046-sd-b-pakat-01', 'cp-046-mi-b-pakat-01', 'B', 'PAKAT', 'Pendidikan Agama Katolik dan Budi Pekerti', 'Pribadi murid', 'CP-B-PAKAT-01',
     'Murid memahami dirinya sebagai pribadi yang tumbuh dan berkembang, mewujudkan iman dengan cara melakukan perbuatan baik; memahami diri sebagai pribadi yang unik, bersyukur dan bersedia mengembangkan keunikan diri bersama orang lain dan lingkungan sekitar.', 81),
    ('cp-046-sd-b-pakat-02', 'cp-046-mi-b-pakat-02', 'B', 'PAKAT', 'Pendidikan Agama Katolik dan Budi Pekerti', 'Yesus Kristus', 'CP-B-PAKAT-02',
     'Murid memahami karya keselamatan Allah melalui tokoh-tokoh Yusuf, Musa, dan Yosua; memahami Sepuluh Perintah Allah sebagai pedoman hidup; memahami bangsa Israel memasuki tanah terjanji, Allah memberkati pemimpin Israel (Samuel, Saul, dan Daud); memahami Yesus sebagai pemenuhan janji Allah yang mewartakan Kerajaan Allah melalui perkataan, perbuatan, dan mukjizat.', 83),
    ('cp-046-sd-b-pakat-03', 'cp-046-mi-b-pakat-03', 'B', 'PAKAT', 'Pendidikan Agama Katolik dan Budi Pekerti', 'Gereja', 'CP-B-PAKAT-03',
     'Murid memahami Sakramen Baptis, Sakramen Ekaristi, dan Sakramen Tobat; mengungkapkan rasa syukur dalam doa pribadi dan doa bersama, mewujudkan makna doa melalui sikap dan tindakan dalam kehidupan sehari-hari.', 85),
    ('cp-046-sd-b-pakat-04', 'cp-046-mi-b-pakat-04', 'B', 'PAKAT', 'Pendidikan Agama Katolik dan Budi Pekerti', 'Masyarakat', 'CP-B-PAKAT-04',
     'Murid mewujudkan imannya di tengah masyarakat melalui kebiasaan menghormati pemimpin masyarakat, menghargai tradisi masyarakat, melestarikan lingkungan alam; mewujudkan rasa hormat terhadap orang tua, menghormati hidup pribadi, menghormati milik orang lain.', 87),

    ('cp-046-sd-c-pakat-01', 'cp-046-mi-c-pakat-01', 'C', 'PAKAT', 'Pendidikan Agama Katolik dan Budi Pekerti', 'Pribadi murid', 'CP-C-PAKAT-01',
     'Murid memahami diri sebagai perempuan atau laki-laki sebagai citra Allah yang sederajat dan saling melengkapi; memahami hak dan kewajiban dirinya sebagai warga negara dan bangga sebagai bangsa Indonesia; memahami diri sebagai warga dunia.', 89),
    ('cp-046-sd-c-pakat-02', 'cp-046-mi-c-pakat-02', 'C', 'PAKAT', 'Pendidikan Agama Katolik dan Budi Pekerti', 'Yesus Kristus', 'CP-C-PAKAT-02',
     'Murid memahami perjuangan tokoh-tokoh Kitab Suci: Daud sebagai pemimpin yang tangguh; Salomo yang bijaksana, dan Ester perempuan pemberani, serta tokoh Maria dan Elisabet yang setia dan berserah kepada Allah; meneladani Yesus yang taat kepada Allah; mengajarkan pengampunan, memanggil orang berdosa; menderita, wafat, dan bangkit; mengutus Roh Kudus untuk menguatkan para rasul, dan orang yang beriman kepada-Nya; memahami perjuangan Nabi Elia yang menobatkan bangsa Israel; Nabi Amos sebagai pejuang keadilan; dan Nabi Yesaya yang menubuatkan kedatangan Juru Selamat; memahami Yesus yang mewartakan kerajaan Allah dengan perkataan dan perbuatan.', 91),
    ('cp-046-sd-c-pakat-03', 'cp-046-mi-c-pakat-03', 'C', 'PAKAT', 'Pendidikan Agama Katolik dan Budi Pekerti', 'Gereja', 'CP-C-PAKAT-03',
     'Murid mewujudkan iman dalam kehidupan sehari-hari, melibatkan diri dalam kehidupan menggereja, sebagai wujud kehidupan bersama yang dijiwai oleh Roh Kudus; memahami gereja yang satu, kudus, katolik, dan apostolik; persekutuan para kudus; pengampunan dosa, kebangkitan badan dan kehidupan kekal.', 93),
    ('cp-046-sd-c-pakat-04', 'cp-046-mi-c-pakat-04', 'C', 'PAKAT', 'Pendidikan Agama Katolik dan Budi Pekerti', 'Masyarakat', 'CP-C-PAKAT-04',
     'Murid memahami pentingnya terlibat aktif dalam pelestarian lingkungan, bersikap jujur, bertindak menurut hati nurani, menegakkan keadilan dalam hidup sehari-hari sebagai orang beriman Kristiani, melakukan dialog antarumat beragama.', 95),

    -- ========================================================================
    -- 4. PENDIDIKAN AGAMA HINDU DAN BUDI PEKERTI (PAH) — Lampiran I (1.4)
    -- ========================================================================
    ('cp-046-sd-a-pah-01', 'cp-046-mi-a-pah-01', 'A', 'PAH', 'Pendidikan Agama Hindu dan Budi Pekerti', 'Kitab Suci Weda', 'CP-A-PAH-01',
     'Mengenali Kitab Rāmāyaṇa dan Kitab Mahābhārata.', 126),
    ('cp-046-sd-a-pah-02', 'cp-046-mi-a-pah-02', 'A', 'PAH', 'Pendidikan Agama Hindu dan Budi Pekerti', 'Śraddhā dan Bhakti', 'CP-A-PAH-02',
     'Memahami Hyang Widhi Wasa sebagai pencipta dan sumber hidup.', 128),
    ('cp-046-sd-a-pah-03', 'cp-046-mi-a-pah-03', 'A', 'PAH', 'Pendidikan Agama Hindu dan Budi Pekerti', 'Susila', 'CP-A-PAH-03',
     'Mengenali Subha Karma dan Asubha Karma, serta Tri Kaya Parisudha.', 130),
    ('cp-046-sd-a-pah-04', 'cp-046-mi-a-pah-04', 'A', 'PAH', 'Pendidikan Agama Hindu dan Budi Pekerti', 'Acara', 'CP-A-PAH-04',
     'Mengenali Dainika Upasana dan sarana persembahyangan.', 132),
    ('cp-046-sd-a-pah-05', 'cp-046-mi-a-pah-05', 'A', 'PAH', 'Pendidikan Agama Hindu dan Budi Pekerti', 'Sejarah Agama Hindu', 'CP-A-PAH-05',
     'Mengenali Kerajaan-kerajaan Hindu di Indonesia.', 134),

    ('cp-046-sd-b-pah-01', 'cp-046-mi-b-pah-01', 'B', 'PAH', 'Pendidikan Agama Hindu dan Budi Pekerti', 'Kitab Suci Weda', 'CP-B-PAH-01',
     'Mengenali Kitab Purāṇa.', 136),
    ('cp-046-sd-b-pah-02', 'cp-046-mi-b-pah-02', 'B', 'PAH', 'Pendidikan Agama Hindu dan Budi Pekerti', 'Śraddhā dan Bhakti', 'CP-B-PAH-02',
     'Memahami Hyang Widhi Wasa sebagai Tri Murti dan Cadu Sakti.', 138),
    ('cp-046-sd-b-pah-03', 'cp-046-mi-b-pah-03', 'B', 'PAH', 'Pendidikan Agama Hindu dan Budi Pekerti', 'Susila', 'CP-B-PAH-03',
     'Menerapkan Ajaran Tri Parartha dan Catur Paramitha.', 140),
    ('cp-046-sd-b-pah-04', 'cp-046-mi-b-pah-04', 'B', 'PAH', 'Pendidikan Agama Hindu dan Budi Pekerti', 'Acara', 'CP-B-PAH-04',
     'Mengenali Hari Suci dan Tempat Suci Agama Hindu sesuai kearifan lokal.', 142),
    ('cp-046-sd-b-pah-05', 'cp-046-mi-b-pah-05', 'B', 'PAH', 'Pendidikan Agama Hindu dan Budi Pekerti', 'Sejarah Agama Hindu', 'CP-B-PAH-05',
     'Mengenali Tokoh Penyebar Agama Hindu di Indonesia.', 144),

    ('cp-046-sd-c-pah-01', 'cp-046-mi-c-pah-01', 'C', 'PAH', 'Pendidikan Agama Hindu dan Budi Pekerti', 'Kitab Suci Weda', 'CP-C-PAH-01',
     'Memahami Kitab Weda Śruti dan Kitab Weda Smṛti.', 146),
    ('cp-046-sd-c-pah-02', 'cp-046-mi-c-pah-02', 'C', 'PAH', 'Pendidikan Agama Hindu dan Budi Pekerti', 'Śraddhā dan Bhakti', 'CP-C-PAH-02',
     'Memahami Bhuana Agung dan Bhuana Alit.', 148),
    ('cp-046-sd-c-pah-03', 'cp-046-mi-c-pah-03', 'C', 'PAH', 'Pendidikan Agama Hindu dan Budi Pekerti', 'Susila', 'CP-C-PAH-03',
     'Menerapkan ajaran Catur Guru dan Catur Asrama.', 150),
    ('cp-046-sd-c-pah-04', 'cp-046-mi-c-pah-04', 'C', 'PAH', 'Pendidikan Agama Hindu dan Budi Pekerti', 'Acara', 'CP-C-PAH-04',
     'Menjelaskan Pañca Yajña dan Manggalaning Yajña.', 152),
    ('cp-046-sd-c-pah-05', 'cp-046-mi-c-pah-05', 'C', 'PAH', 'Pendidikan Agama Hindu dan Budi Pekerti', 'Sejarah Agama Hindu', 'CP-C-PAH-05',
     'Menceritakan Sejarah Perkembangan Agama Hindu di Indonesia.', 154),

    -- ========================================================================
    -- 5. PENDIDIKAN AGAMA BUDDHA DAN BUDI PEKERTI (PAB) — Lampiran I (1.5)
    -- ========================================================================
    ('cp-046-sd-a-pab-01', 'cp-046-mi-a-pab-01', 'A', 'PAB', 'Pendidikan Agama Buddha dan Budi Pekerti', 'Sejarah', 'CP-A-PAB-01',
     'Memadukan pemahaman identitas diri dan keluarga dengan apresiasi terhadap keberagaman identitas dan budaya teman-teman di lingkungan rumah, sekolah, dan rumah ibadah untuk meninjau dan menulis ulang paradigma pluralisme yang inklusif dan harmonis dalam perbedaan identitas dan budaya teman-temannya di lingkungan rumah, sekolah, dan rumah ibadah. Merefleksikan sifat-sifat kehidupan para bodhisattva, para Buddha, murid Buddha, dan tokoh buddhis inspiratif untuk menghasilkan pola pikir dan perilaku dalam menyayangi diri sendiri melalui pemeliharaan kesehatan fisik dan batin yang holistik, serta menemukan budaya komunikasi yang hormat dan bijaksana di lingkungannya berdasarkan kebijaksanaan dari kisah jataka yang dapat diterapkan dalam konteks kehidupan kontemporer.', 196),
    ('cp-046-sd-a-pab-02', 'cp-046-mi-a-pab-02', 'A', 'PAB', 'Pendidikan Agama Buddha dan Budi Pekerti', 'Ritual', 'CP-A-PAB-02',
     'Menyimpulkan identitas agama Buddha dengan keberadaan beragam identitas agama dan kepercayaan lain dalam konteks kelompok sosialnya. Meninjau dan menulis ulang makna simbol-simbol keagamaan Buddha dengan simbol agama dan kepercayaan lain yang ditemukan di lingkungan rumah dan sekolahnya, sehingga dapat membangun pemahaman tentang keragaman.', 198),
    ('cp-046-sd-a-pab-03', 'cp-046-mi-a-pab-03', 'A', 'PAB', 'Pendidikan Agama Buddha dan Budi Pekerti', 'Etika', 'CP-A-PAB-03',
     'Memadukan praktik aturan dan sopan santun dengan prinsip-prinsip pergaulan yang harmonis di lingkungan rumah, sekolah, dan tempat ibadah. Merefleksikan proses musyawarah sederhana untuk mufakat di lingkungan sekolah dengan nilai-nilai empat sifat luhur, hukum karma, dan Pancasila dasar negara, guna merefleksikan perilaku moderat yang mendukung kehidupan bersama.', 200),

    ('cp-046-sd-b-pab-01', 'cp-046-mi-b-pab-01', 'B', 'PAB', 'Pendidikan Agama Buddha dan Budi Pekerti', 'Sejarah', 'CP-B-PAB-01',
     'Menganalisis identitas Buddha Sakyamuni, sebagai dasar keyakinan terhadap Agama Buddha. Mengevaluasi dengan membandingkan secara hormat budaya dan bahasa dalam agama Buddha serta memiliki keterbukaan untuk menghargai perbedaan identitas dan budaya orang lain di lingkungan tempat tinggalnya. Mengadaptasi keteladanan Buddha Sakyamuni dalam menghargai sesama manusia untuk mengkreasi strategi inovatif dalam menyelesaikan masalah pergaulan di lingkungan terdekatnya, lingkungan sekolah dan rumah ibadah.', 202),
    ('cp-046-sd-b-pab-02', 'cp-046-mi-b-pab-02', 'B', 'PAB', 'Pendidikan Agama Buddha dan Budi Pekerti', 'Ritual', 'CP-B-PAB-02',
     'Mengklasifikasi doa Buddhis dalam kegiatan sehari-hari menganalisis keterkaitan mendasar dengan keyakinan kepada Ketuhanan Yang Maha Esa dan Triratna. Mengevaluasi identitas masing-masing aliran atau tradisi dalam agama Buddha dengan membandingkan keunikan dan persamaan nilai-nilainya, dan mensintesis pemahaman satu kesatuan untuk mengkreasi model praktis bersatu dalam perbedaan yang dapat diimplementasikan dalam komunitas yang beragam.', 204),
    ('cp-046-sd-b-pab-03', 'cp-046-mi-b-pab-03', 'B', 'PAB', 'Pendidikan Agama Buddha dan Budi Pekerti', 'Etika', 'CP-B-PAB-03',
     'Merefleksikan nilai-nilai Pancasila Buddhis dengan menganalisis keterkaitan fundamental berlandaskan pada nilai-nilai Hukum Sebab Akibat yang Saling Bergantungan untuk melaksanakan aturan dan sopan santun secara konsisten dan bermakna. Mengevaluasi efektivitas implementasi kesempurnaan (pāramī), sikap tolong menolong antarsesama kemudian mensintesis pendekatan holistik untuk menyelesaikan masalah sosial, kebersihan, dan kelestarian lingkungan secara musyawarah mufakat di rumah, sekolah, dan rumah ibadah yang mengkreasi model kehidupan moderat dan ramah anak di rumah, sekolah, dan rumah ibadah sebagai manifestasi autentik keyakinan terhadap agama Buddha.', 206),

    ('cp-046-sd-c-pab-01', 'cp-046-mi-c-pab-01', 'C', 'PAB', 'Pendidikan Agama Buddha dan Budi Pekerti', 'Sejarah', 'CP-C-PAB-01',
     'Menganalisis strategi Buddha Sakyamuni dalam menghadapi hambatan untuk meraih kesuksesan dan mengadaptasi pendekatan tersebut untuk mengatasi tantangan personal mereka. Mengevaluasi efektivitas cara Buddha Sakyamuni menyelesaikan masalah kehidupan individu dan sosial, kemudian mengkreasi solusi inovatif berdasarkan kebijaksanaan tersebut untuk konteks modern. Mengintegrasikan konsep dasar musyawarah mufakat dalam kehidupan Buddha Sakyamuni dengan mensintesis prinsip tersebut dalam praktik pengambilan keputusan demokratis di lingkungan keluarga, sekolah, dan masyarakat.', 208),
    ('cp-046-sd-c-pab-02', 'cp-046-mi-c-pab-02', 'C', 'PAB', 'Pendidikan Agama Buddha dan Budi Pekerti', 'Ritual', 'CP-C-PAB-02',
     'Menganalisis keragaman upacara puja dan meditasi ketenangan dari berbagai aliran atau tradisi agama Buddha. Merefleksikan sikap bersatu dalam perbedaan dengan berperan serta melakukan dialog moderasi beragama.', 210),
    ('cp-046-sd-c-pab-03', 'cp-046-mi-c-pab-03', 'C', 'PAB', 'Pendidikan Agama Buddha dan Budi Pekerti', 'Etika', 'CP-C-PAB-03',
     'Menganalisis nilai-nilai Buddhadharma, Pancasila Buddhis, dan nilai-nilai Pancasila dasar negara berlandaskan pada nilai-nilai Hukum Sebab Akibat yang Saling Bergantungan. Menerapkan hak dan kewajiban, permasalahan dan solusinya di rumah, sekolah, dan rumah ibadah sebagai dasar keyakinan terhadap agama Buddha, melalui pembelajaran ramah anak serta mencerminkan kehidupan yang moderat.', 212),

    -- ========================================================================
    -- 6. PENDIDIKAN AGAMA KHONGHUCU DAN BUDI PEKERTI (PAKH) — Lampiran I (1.6)
    -- ========================================================================
    ('cp-046-sd-a-pakh-01', 'cp-046-mi-a-pakh-01', 'A', 'PAKH', 'Pendidikan Agama Khonghucu dan Budi Pekerti', 'Sejarah Suci', 'CP-A-PAKH-01',
     'Menjelaskan riwayat dan keluarga Nabi Kǒngzǐ (孔子); menginterpretasikan Kisah Keteladanan Anak Berbakti.', 238),
    ('cp-046-sd-a-pakh-02', 'cp-046-mi-a-pakh-02', 'A', 'PAKH', 'Pendidikan Agama Khonghucu dan Budi Pekerti', 'Kitab Suci', 'CP-A-PAKH-02',
     'Menjelaskan ayat-ayat suci yang terdapat dalam kitab Bakti (Xiàojīng 孝经), Sìshū (四书) dan Wǔjīng (五经) yang berkaitan dengan kisah anak berbakti dan keteladanan Nabi Kǒngzǐ (孔).', 240),
    ('cp-046-sd-a-pakh-03', 'cp-046-mi-a-pakh-03', 'A', 'PAKH', 'Pendidikan Agama Khonghucu dan Budi Pekerti', 'Keimanan', 'CP-A-PAKH-03',
     'Menjelaskan konsep Tiān (天) dalam agama Khonghucu bahwa manusia diciptakan Tiān (天) melalui kedua orang tua; menginterpretasikan peran keberadaan leluhur dalam kehidupan manusia serta Nabi Kǒngzǐ (孔子) sebagai genta rohani Tiān (天), Tiān Zhī Mùduó (天之木铎).', 242),
    ('cp-046-sd-a-pakh-04', 'cp-046-mi-a-pakh-04', 'A', 'PAKH', 'Pendidikan Agama Khonghucu dan Budi Pekerti', 'Tata Ibadah', 'CP-A-PAKH-04',
     'Menerapkan sikap dalam berdoa dan menghormat, sembahyang kepada Tiān (天), Nabi Kǒngzǐ (孔子), dan leluhur serta perlengkapan sembahyang di altar.', 244),
    ('cp-046-sd-a-pakh-05', 'cp-046-mi-a-pakh-05', 'A', 'PAKH', 'Pendidikan Agama Khonghucu dan Budi Pekerti', 'Perilaku Jūnzǐ', 'CP-A-PAKH-05',
     'Menerapkan sikap bakti dan hormat kepada orang tua sebagai wujud hormat kepada Tiān (天), pembiasaan berdoa sebelum maupun sesudah beraktivitas, dan sikap toleransi dengan teman, serta sikap tanggung jawab terhadap kebutuhan diri sendiri.', 246),

    ('cp-046-sd-b-pakh-01', 'cp-046-mi-b-pakh-01', 'B', 'PAKH', 'Pendidikan Agama Khonghucu dan Budi Pekerti', 'Sejarah Suci', 'CP-B-PAKH-01',
     'Menjelaskan tentang watak sejati (xìng 性) menurut pendapat Mèngzǐ (孟子), Zhū Xī (朱熹) sebagai tokoh pembaharuan agama Khonghucu (Rújiào 儒教), keteladanan ibunda Nabi Kǒngzǐ (孔子), ibunda Mèngzǐ (孟子), ibunda Ōuyáng Xiū (欧阳修), dan ibunda Yuè Fēi (岳飛); menginterpretasikan sikap teladan dari murid-murid Nabi Kǒngzǐ (孔子), riwayat Nabi Kǒngzǐ (孔子) sebagai Genta Rohani Tiān (天) (Tiān Zhī Mùduó 天之木铎).', 248),
    ('cp-046-sd-b-pakh-02', 'cp-046-mi-b-pakh-02', 'B', 'PAKH', 'Pendidikan Agama Khonghucu dan Budi Pekerti', 'Kitab Suci', 'CP-B-PAKH-02',
     'Menjelaskan bagian-bagian kitab suci yang pokok (Sìshū 四书) dan yang mendasari (Wǔjīng 五经), ayat dalam kitab Sìshū (四书) yang berkaitan dengan delapan kebajikan (bādé 八德); menginterpretasikan tiga kesukaan yang membawa faedah dan tiga kesukaan yang membawa celaka.', 250),
    ('cp-046-sd-b-pakh-03', 'cp-046-mi-b-pakh-03', 'B', 'PAKH', 'Pendidikan Agama Khonghucu dan Budi Pekerti', 'Keimanan', 'CP-B-PAKH-03',
     'Menjelaskan makna persembahyangan kepada Tiān (天), Nabi Kǒngzǐ (孔子), para suci (shénmíng 神明) dan leluhur, tanda-tanda khusus menjelang wafat Nabi Kǒngzǐ (孔子); menginterpretasikan cita-cita mulia dan semangat belajar Nabi Kǒngzǐ (孔子); menerapkan nilai-nilai delapan keimanan (bāchéngzhēnguī 八诚箴规).', 252),
    ('cp-046-sd-b-pakh-04', 'cp-046-mi-b-pakh-04', 'B', 'PAKH', 'Pendidikan Agama Khonghucu dan Budi Pekerti', 'Tata Ibadah', 'CP-B-PAKH-04',
     'Menjelaskan peralatan dan perlengkapan sembahyang, penataan altar leluhur; menerapkan sikap berdoa (bào xīn bādé 抱心八德), tata cara pelaksanaan ibadah kepada Tiān (天), Nabi Kǒngzǐ (孔子), para suci (shénmíng 神明) dan leluhur di kelenteng/klenteng/bio/miào (庙) dan lǐtáng (礼堂).', 254),
    ('cp-046-sd-b-pakh-05', 'cp-046-mi-b-pakh-05', 'B', 'PAKH', 'Pendidikan Agama Khonghucu dan Budi Pekerti', 'Perilaku Jūnzǐ', 'CP-B-PAKH-05',
     'Menerapkan sikap dan perilaku luhur Nabi Kǒngzǐ (孔子), teladan murid-murid Nabi Kǒngzǐ (孔子), menghargai waktu, berhati-hati, saling mengasihi sesama manusia, perilaku sesuai dengan delapan kebajikan (bādé 八德), mudah bergaul tanpa membedakan, berani mengakui kesalahan dan memperbaiki diri.', 256),

    ('cp-020-sd-c-pakh-01', 'cp-020-mi-c-pakh-01', 'C', 'PAKH', 'Pendidikan Agama Khonghucu dan Budi Pekerti', 'Sejarah Suci', 'CP-C-PAKH-01',
     'Menjelaskan wahyu Tiān (天) yang diterima oleh para nabi dan raja suci, tokoh-tokoh Rújiào (儒教) serta sumbangsih pemikirannya, sejarah perkembangan agama Khonghucu di Indonesia.', 257),
    ('cp-046-sd-c-pakh-02', 'cp-046-mi-c-pakh-02', 'C', 'PAKH', 'Pendidikan Agama Khonghucu dan Budi Pekerti', 'Kitab Suci', 'CP-C-PAKH-02',
     'Menginterpretasikan ayat-ayat dalam kitab Sìshū (四书) dan Wǔjīng (五经) tentang Nabi Kǒngzǐ (孔子) sebagai Tiān Zhī Mùduó (天之木铎), persaudaraan dalam pergaulan, rasa cinta tanah air, empat pantangan sìwù (四勿), dan yang berhubungan dengan konsep sāncái (三才).', 258),
    ('cp-046-sd-c-pakh-03', 'cp-046-mi-c-pakh-03', 'C', 'PAKH', 'Pendidikan Agama Khonghucu dan Budi Pekerti', 'Keimanan', 'CP-C-PAKH-03',
     'Menginterpretasikan bahwa sembahyang adalah pokok dari agama, definisi iman, hukum yīnyáng (阴阳) sebagai dasar hukum alam semesta, konsep Tiga Dasar Kenyataan (sāncái 三才).', 260),
    ('cp-046-sd-c-pakh-04', 'cp-046-mi-c-pakh-04', 'C', 'PAKH', 'Pendidikan Agama Khonghucu dan Budi Pekerti', 'Tata Ibadah', 'CP-C-PAKH-04',
     'Menginterpretasikan hari raya/sembahyang kepada Tiān (天), Nabi Kǒngzǐ (孔子), shénmíng (神明), dan leluhur sebagai wujud kesusilaan (lǐ 礼); menjelaskan perlengkapan dan peralatan sembahyang sehingga menumbuhkan keimanan dan kepribadian luhur.', 262),
    ('cp-046-sd-c-pakh-05', 'cp-046-mi-c-pakh-05', 'C', 'PAKH', 'Pendidikan Agama Khonghucu dan Budi Pekerti', 'Perilaku Jūnzǐ', 'CP-C-PAKH-05',
     'Menerapkan sikap cinta kasih kepada seluruh makhluk ciptaan Tiān (天), cinta tanah air, hidup tepasalira dan harmonis kepada sesama, bakti kepada Tiāndìrén (天地人), prinsip empat pantangan (sìwù 四勿) dan lima hubungan kemasyarakatan (wǔlún 五伦) dalam keseharian.', 264)
),
expanded AS (
    SELECT sd_id AS id, 'SD'::VARCHAR(10) AS education_level_code, phase_code, subject_code, subject_name, element_name, cp_code, description, sort_order
    FROM agama_cp
    UNION ALL
    SELECT mi_id AS id, 'MI'::VARCHAR(10) AS education_level_code, phase_code, subject_code, subject_name, element_name, cp_code, description, sort_order
    FROM agama_cp
)
INSERT INTO public.capaian_pembelajaran (
    id, regulation_version_id, education_level_code, phase_code,
    subject_code, subject_name, element_name, cp_code, description, sort_order
)
SELECT
    id,
    'reg-bkpdm-020-2026',
    education_level_code,
    phase_code,
    subject_code,
    subject_name,
    element_name,
    cp_code,
    description,
    sort_order
FROM expanded
ON CONFLICT (id) DO UPDATE SET
    regulation_version_id = EXCLUDED.regulation_version_id,
    education_level_code  = EXCLUDED.education_level_code,
    phase_code            = EXCLUDED.phase_code,
    subject_code          = EXCLUDED.subject_code,
    subject_name          = EXCLUDED.subject_name,
    element_name          = EXCLUDED.element_name,
    cp_code               = EXCLUDED.cp_code,
    description           = EXCLUDED.description,
    sort_order            = EXCLUDED.sort_order;
