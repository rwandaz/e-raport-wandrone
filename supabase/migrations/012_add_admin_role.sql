-- 012: Membedakan peran admin operasional (admin) dan pemegang kendali penuh (super_admin)

ALTER TABLE public.users
  DROP CONSTRAINT IF EXISTS users_role_check;

ALTER TABLE public.users
  ADD CONSTRAINT users_role_check CHECK (role IN ('super_admin', 'admin', 'user'));

-- Pertahankan akun utama (rwandaz) sebagai super_admin; akun super_admin lain diturunkan ke admin.
UPDATE public.users
SET role = 'admin'
WHERE role = 'super_admin'
  AND LOWER(COALESCE(username, '')) <> 'rwandaz';
