# Panduan Deploy Versi Web (`eraport.wandrone.web.id`) & Supabase

## 1. Setup Project Supabase (Akun Baru)
1. Buat project baru di akun Supabase terpisah.
2. Jalankan SQL berikut secara berurutan melalui **SQL Editor** (atau Supabase MCP/CLI):
   - `supabase/migrations/001_eraport_supabase_multitenant.sql`
   - `supabase/migrations/002_seed_master_and_cp.sql`
3. Buka **Authentication → Providers → Email** dan matikan **Confirm email** agar pengguna yang mendaftar sendiri langsung aktif dan langsung login.
4. Deploy Edge Function `supabase/functions/admin-users/index.ts` (Supabase otomatis menyuntikkan `SUPABASE_URL` dan `SUPABASE_SERVICE_ROLE_KEY` di lingkungan server Edge Functions).
5. Daftarkan akun admin pertama via halaman Daftar, lalu jadikan `super_admin` sekali melalui SQL Editor:
   ```sql
   UPDATE public.users SET role = 'super_admin' WHERE email = 'email_admin_anda@domain.com';
   ```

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
