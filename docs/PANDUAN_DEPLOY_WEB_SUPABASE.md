# Panduan Deploy Versi Web (`eraport.wandrone.web.id`) & Supabase

## 1. Setup Project Supabase (Akun Baru / Upgrade Existing)
1. Buat project baru di akun Supabase terpisah (atau buka project existing untuk upgrade).
2. Jalankan SQL migrasi berikut secara berurutan melalui **SQL Editor** (atau Supabase MCP/CLI):
   - `supabase/migrations/001_eraport_supabase_multitenant.sql`
   - `supabase/migrations/002_seed_master_and_cp.sql`
   - `supabase/migrations/003_grant_data_api_privileges.sql`
   - `supabase/migrations/004_username_support_and_login.sql`
   - `supabase/migrations/005_grant_service_role.sql`
   - `supabase/migrations/006_individual_teacher_and_kokurikuler.sql`
   - `supabase/migrations/007_erapor_sd_compatibility.sql`
   - `supabase/migrations/008_custom_cp_mandiri.sql`
   - `supabase/migrations/009_exclude_non_homeroom_default_subjects.sql`
   - `supabase/migrations/010_audit_security_integrity_and_curriculum_fixes.sql` *(idempoten; wajib dijalankan saat upgrade untuk perbaikan RLS, integritas tenant, tahun ajaran aktif atomik, rubrik kokurikuler 4-tingkat `MB/SB/BSH/SAB`, dan CP SD SK BSKAP 046/2025)*
   - `supabase/migrations/011_feature_flags_and_user_controls.sql`
   - `supabase/migrations/012_add_admin_role.sql`
   - `supabase/migrations/013_grade_processing_assessments.sql`
   - `supabase/migrations/014_bkpdm_020_2026_agama_cp.sql`
   - `supabase/migrations/015_integrity_triggers_and_snapshot_fixes.sql`
   - *(Lanjutkan menjalankan migrasi terbaru `016` s.d. `025_app_visitor_and_usage_stats.sql` secara berurutan; migrasi `025` mengaktifkan statistik pengunjung & penggunaan aplikasi khusus Admin).*
3. Buka **Authentication → Providers → Email** dan matikan **Confirm email** agar pengguna yang mendaftar sendiri langsung aktif dan langsung login.
4. Deploy (atau redeploy setelah update) Edge Function `supabase/functions/admin-users/index.ts` (Supabase otomatis menyuntikkan `SUPABASE_URL` dan `SUPABASE_SERVICE_ROLE_KEY` di lingkungan server Edge Functions).
5. Daftarkan akun admin pertama via halaman Daftar, lalu jadikan `super_admin` sekali melalui SQL Editor:
   ```sql
   UPDATE public.users SET role = 'super_admin' WHERE email = 'email_admin_anda@domain.com';
   ```
6. Jika menggunakan fitur **Sinkronisasi Langsung ke E-Raport Dapodik**, muat ulang (reload) ekstensi Chrome **WanDrone Bridge (E-Raport ↔ E-Raport Dapodik)** terbaru dari `public/extensions/wandrone-erapor-bridge.zip` atau folder `extension/`.

## 2. Pengaturan GitHub Repository & GitHub Pages
1. Pastikan tidak ada file `.env` atau `.db` yang ter-commit, lalu ubah visibilitas repo `rwandaz/e-raport-wandrone` menjadi **Public**.
2. Di **Settings → Secrets and variables → Actions → Variables**, tambahkan:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. Di **Settings → Pages**:
   - **Source**: pilih **GitHub Actions**.
   - **Custom domain**: isi `eraport.wandrone.web.id` lalu centang **Enforce HTTPS** setelah DNS aktif.

## 3. Pengaturan DNS Domain `wandrone.web.id`
Tambahkan 1 record DNS pada panel pengelola domain `wandrone.web.id`:
- **Type**: `CNAME`
- **Name / Host**: `eraport`
- **Target / Value**: `rwandaz.github.io`
- *(Jika memakai Cloudflare, atur Proxy ke **DNS only** terlebih dahulu sampai SSL GitHub Pages terbit).*
