import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const ALLOWED_FEATURE_KEYS = new Set(["erapor_live_sync"]);

function normalizeEnabledFeatures(raw: unknown): Record<string, boolean> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, boolean> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (ALLOWED_FEATURE_KEYS.has(key) && typeof val === "boolean") {
      out[key] = val;
    }
  }
  return out;
}

const SYNTHETIC_EMAIL_RE = /@phone\.eraport\.local$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_RE = /^[a-z0-9](?:[a-z0-9._-]{2,30}[a-z0-9])?$/;

function normalizePhone(raw?: string | null): string | null {
  if (!raw) return null;
  let digits = raw.replace(/[^0-9]/g, "");
  if (!digits) return null;
  if (digits.startsWith("0")) digits = "62" + digits.slice(1);
  else if (digits.startsWith("8")) digits = "62" + digits;
  return digits;
}

function normalizeUsername(raw?: string | null): string | null {
  if (raw === undefined || raw === null) return null;
  const cleaned = String(raw).trim().toLowerCase();
  return cleaned || null;
}

function isSyntheticEmail(email?: string | null): boolean {
  return Boolean(email && SYNTHETIC_EMAIL_RE.test(email.trim()));
}

async function findDuplicateUserFieldError(
  admin: ReturnType<typeof createClient>,
  fields: { username?: string | null; phone?: string | null; email?: string | null },
  excludeUserId?: string
): Promise<string | null> {
  if (fields.username) {
    let q = admin.from("users").select("id").ilike("username", fields.username).limit(1);
    if (excludeUserId) q = q.neq("id", excludeUserId);
    const { data, error } = await q;
    if (error) return error.message;
    if (data && data.length > 0) {
      return `Username "@${fields.username}" sudah digunakan akun lain.`;
    }
  }

  if (fields.phone) {
    let q = admin.from("users").select("id").eq("phone", fields.phone).limit(1);
    if (excludeUserId) q = q.neq("id", excludeUserId);
    const { data, error } = await q;
    if (error) return error.message;
    if (data && data.length > 0) {
      return `Nomor HP "${fields.phone}" sudah terdaftar pada akun lain.`;
    }
  }

  if (fields.email) {
    let q = admin.from("users").select("id").ilike("email", fields.email).limit(1);
    if (excludeUserId) q = q.neq("id", excludeUserId);
    const { data, error } = await q;
    if (error) return error.message;
    if (data && data.length > 0) {
      return `Email "${fields.email}" sudah digunakan akun lain.`;
    }
  }

  return null;
}

const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000;

function toJakartaDateKey(isoOrDate: string | Date): string {
  const ms = typeof isoOrDate === "string" ? Date.parse(isoOrDate) : isoOrDate.getTime();
  if (!Number.isFinite(ms)) return "";
  return new Date(ms + JAKARTA_OFFSET_MS).toISOString().slice(0, 10);
}

function buildJakartaDateRange(days: number): string[] {
  const nowJakartaMs = Date.now() + JAKARTA_OFFSET_MS;
  const out: string[] = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    out.push(new Date(nowJakartaMs - i * 86400000).toISOString().slice(0, 10));
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Metode tidak diizinkan. Gunakan POST." }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const authHeader = req.headers.get("Authorization") ?? "";
    const jwt = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!jwt) {
      return jsonResponse({ error: "Token otentikasi diperlukan" }, 401);
    }

    const { data: userData, error: userErr } = await admin.auth.getUser(jwt);
    if (userErr || !userData?.user) {
      return jsonResponse({ error: "Sesi tidak valid" }, 401);
    }

    const { data: caller, error: callerErr } = await admin
      .from("users")
      .select("id, username, role, is_active, is_protected")
      .eq("id", userData.user.id)
      .maybeSingle();

    let resolvedCaller = caller as
      | { id: string; username: string | null; role: string; is_active: boolean; is_protected?: boolean }
      | null;
    if (callerErr && /is_protected/i.test(callerErr.message ?? "")) {
      const fallback = await admin
        .from("users")
        .select("id, username, role, is_active")
        .eq("id", userData.user.id)
        .maybeSingle();
      resolvedCaller = fallback.data;
    } else if (callerErr) {
      return jsonResponse({ error: "Gagal memverifikasi hak akses admin." }, 403);
    }

    if (!resolvedCaller || !resolvedCaller.is_active) {
      return jsonResponse({ error: "Akses ditolak. Akun tidak aktif atau tidak ditemukan." }, 403);
    }

    const isSuperAdmin = resolvedCaller.role === "super_admin";
    const isAdmin = resolvedCaller.role === "admin";
    if (!isSuperAdmin && !isAdmin) {
      return jsonResponse({ error: "Akses ditolak. Hanya Admin atau Super Admin yang diizinkan." }, 403);
    }
    const isPrimaryAdmin =
      Boolean(resolvedCaller.is_protected) ||
      (resolvedCaller.is_protected === undefined &&
        String(resolvedCaller.username ?? "").toLowerCase() === "rwandaz");

    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return jsonResponse({ error: "Format payload JSON tidak valid." }, 400);
    }
    const action = String(body?.action ?? "");

    if (action === "list") {
      const pageSize = 1000;
      const allUsers: {
        id: string;
        email: string;
        username: string | null;
        phone: string | null;
        full_name: string;
        role: string;
        is_active: boolean;
        enabled_features: Record<string, boolean> | null;
        last_login_at: string | null;
        created_at: string;
      }[] = [];
      for (let from = 0; ; from += pageSize) {
        let query = admin
          .from("users")
          .select("id, email, username, phone, full_name, role, is_active, enabled_features, last_login_at, created_at")
          .order("created_at", { ascending: false })
          .range(from, from + pageSize - 1);
        if (!isSuperAdmin) {
          query = query.eq("role", "user");
        }
        const { data: chunk, error } = await query;
        if (error) return jsonResponse({ error: error.message }, 400);
        if (!chunk || chunk.length === 0) break;
        allUsers.push(...chunk);
        if (chunk.length < pageSize) break;
      }

      const schoolMap = new Map<string, { name: string; education_level_code: string }>();
      for (let from = 0; ; from += pageSize) {
        const { data: schChunk } = await admin
          .from("schools")
          .select("owner_user_id, name, education_level_code")
          .range(from, from + pageSize - 1);
        if (!schChunk || schChunk.length === 0) break;
        schChunk.forEach((s) => {
          schoolMap.set(s.owner_user_id, {
            name: s.name,
            education_level_code: s.education_level_code,
          });
        });
        if (schChunk.length < pageSize) break;
      }

      const merged = allUsers.map((u) => {
        const sch = schoolMap.get(u.id);
        return {
          ...u,
          enabled_features: normalizeEnabledFeatures(u.enabled_features),
          school_name: sch?.name ?? "-",
          education_level_code: sch?.education_level_code ?? "-",
        };
      });
      return jsonResponse({ users: merged });
    }

    if (action === "create") {
      const fullName = String(body.full_name ?? "").trim();
      const rawEmail = String(body.email ?? "").trim().toLowerCase();
      const rawUsername = String(body.username ?? "").trim().toLowerCase() || null;
      const phone = normalizePhone(body.phone as string | null | undefined);
      const password = String(body.password ?? "");
      const schoolName = String(body.school_name ?? "Satuan Pendidikan").trim() || "Satuan Pendidikan";
      const eduLevel = String(body.education_level_code ?? "SD").trim().toUpperCase();
      const rawRole = String(body.role ?? "user").trim();
      const role = rawRole === "super_admin" || rawRole === "admin" ? rawRole : "user";
      if (!isSuperAdmin && role !== "user") {
        return jsonResponse(
          { error: "Hanya Super Admin yang dapat membuat akun Admin atau Super Admin." },
          403
        );
      }

      if (!fullName || password.trim().length < 6 || password.length > 72 || (!rawEmail && !phone)) {
        return jsonResponse(
          { error: "Nama lengkap, email/no. telepon, dan sandi (6–72 karakter) wajib diisi." },
          400
        );
      }
      if (rawUsername && !USERNAME_RE.test(rawUsername)) {
        return jsonResponse(
          {
            error:
              "Username harus 4–32 karakter huruf kecil, angka, titik, garis bawah, atau tanda hubung (tanpa spasi/@).",
          },
          400
        );
      }
      if (rawEmail && (isSyntheticEmail(rawEmail) || !EMAIL_RE.test(rawEmail))) {
        return jsonResponse({ error: "Format email tidak valid." }, 400);
      }
      if (phone && (phone.length < 9 || phone.length > 16)) {
        return jsonResponse({ error: "Nomor HP tidak valid (minimal 9 digit)." }, 400);
      }

      const authEmail = rawEmail || `${phone}@phone.eraport.local`;

      const dupErr = await findDuplicateUserFieldError(admin, {
        username: rawUsername,
        phone,
        email: authEmail,
      });
      if (dupErr) {
        return jsonResponse({ error: dupErr }, 400);
      }

      const { data: created, error: createErr } = await admin.auth.admin.createUser({
        email: authEmail,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: fullName,
          username: rawUsername,
          phone,
          school_name: schoolName,
          education_level_code: eduLevel,
        },
      });
      if (createErr || !created?.user) {
        const msg = createErr?.message ?? "Gagal membuat akun";
        if (/database error saving new user/i.test(msg)) {
          return jsonResponse(
            {
              error:
                "Gagal menyimpan user baru di database (trigger pendaftaran). Pastikan migrasi 018/021 sudah dijalankan di Supabase.",
            },
            400
          );
        }
        return jsonResponse({ error: msg }, 400);
      }

      if (role !== "user") {
        const { error: roleErr } = await admin
          .from("users")
          .update({ role })
          .eq("id", created.user.id);
        if (roleErr) {
          // Rollback agar tidak menyisakan akun yatim dengan peran yang salah
          await admin.auth.admin.deleteUser(created.user.id).catch(() => {});
          return jsonResponse({ error: `Gagal mengatur peran admin: ${roleErr.message}` }, 400);
        }
      }
      return jsonResponse({ id: created.user.id, email: authEmail });
    }

    if (action === "update") {
      const targetId = String(body.user_id ?? "");
      if (!targetId) return jsonResponse({ error: "user_id wajib diisi" }, 400);

      let { data: targetUser, error: tgtErr } = await admin
        .from("users")
        .select("id, email, username, phone, role, enabled_features, is_protected")
        .eq("id", targetId)
        .maybeSingle();
      if (tgtErr && /is_protected/i.test(tgtErr.message ?? "")) {
        const fb = await admin
          .from("users")
          .select("id, email, username, phone, role, enabled_features")
          .eq("id", targetId)
          .maybeSingle();
        targetUser = fb.data as typeof targetUser;
        tgtErr = fb.error;
      }
      if (tgtErr) return jsonResponse({ error: tgtErr.message }, 400);

      if (!targetUser) {
        return jsonResponse({ error: "Pengguna tidak ditemukan." }, 404);
      }

      const targetIsPrimary =
        Boolean((targetUser as { is_protected?: boolean }).is_protected) ||
        ((targetUser as { is_protected?: boolean }).is_protected === undefined &&
          String(targetUser.username ?? "").toLowerCase() === "rwandaz");
      if (targetIsPrimary && !isPrimaryAdmin) {
        return jsonResponse(
          { error: "Akun utama dilindungi dan tidak dapat diubah oleh admin lain." },
          403
        );
      }
      if (!isSuperAdmin && targetUser.role !== "user") {
        return jsonResponse(
          { error: "Admin hanya dapat mengelola akun Guru (Pengguna biasa), bukan Admin atau Super Admin." },
          403
        );
      }
      if (targetId === resolvedCaller.id && body.is_active === false) {
        return jsonResponse({ error: "Tidak dapat menonaktifkan akun Anda sendiri." }, 400);
      }
      if (targetId === resolvedCaller.id && body.role !== undefined && body.role !== resolvedCaller.role) {
        return jsonResponse({ error: "Tidak dapat mengubah peran akun Anda sendiri." }, 400);
      }

      const updates: Record<string, unknown> = {};
      if (body.full_name !== undefined) {
        const trimmedName = String(body.full_name).trim();
        if (!trimmedName) {
          return jsonResponse({ error: "Nama lengkap tidak boleh kosong." }, 400);
        }
        updates.full_name = trimmedName;
      }

      if (body.username !== undefined) {
        const nextUsername = normalizeUsername(body.username as string | null | undefined);
        if (nextUsername && !USERNAME_RE.test(nextUsername)) {
          return jsonResponse(
            {
              error:
                "Username harus 4–32 karakter huruf kecil, angka, titik, garis bawah, atau tanda hubung (tanpa spasi/@).",
            },
            400
          );
        }
        if (nextUsername) {
          const dupErrMsg = await findDuplicateUserFieldError(
            admin,
            { username: nextUsername },
            targetId
          );
          if (dupErrMsg) return jsonResponse({ error: dupErrMsg }, 400);
        }
        updates.username = nextUsername;
      }

      const phoneProvided = body.phone !== undefined;
      const emailProvided = body.email !== undefined;
      const nextPhone = phoneProvided
        ? normalizePhone(body.phone as string | null | undefined)
        : (targetUser as { phone?: string | null }).phone ?? null;

      if (phoneProvided) {
        if (nextPhone && (nextPhone.length < 9 || nextPhone.length > 16)) {
          return jsonResponse({ error: "Nomor HP tidak valid (minimal 9 digit)." }, 400);
        }
        if (nextPhone) {
          const dupErrMsg = await findDuplicateUserFieldError(
            admin,
            { phone: nextPhone },
            targetId
          );
          if (dupErrMsg) return jsonResponse({ error: dupErrMsg }, 400);
        }
        updates.phone = nextPhone;
      }

      if (phoneProvided || emailProvided) {
        const currentEmail = String((targetUser as { email?: string | null }).email ?? "")
          .trim()
          .toLowerCase();
        const rawEmailClean = emailProvided ? String(body.email ?? "").trim().toLowerCase() : "";
        if (emailProvided && rawEmailClean) {
          if (isSyntheticEmail(rawEmailClean) || !EMAIL_RE.test(rawEmailClean)) {
            return jsonResponse({ error: "Format email tidak valid." }, 400);
          }
        }

        const targetRealEmail = emailProvided
          ? rawEmailClean
          : !isSyntheticEmail(currentEmail)
          ? currentEmail
          : "";

        if (!targetRealEmail && !nextPhone) {
          return jsonResponse(
            { error: "Minimal salah satu dari Email atau Nomor HP wajib diisi." },
            400
          );
        }

        const nextAuthEmail = targetRealEmail || `${nextPhone}@phone.eraport.local`;
        if (nextAuthEmail !== currentEmail) {
          const dupErrMsg = await findDuplicateUserFieldError(
            admin,
            { email: nextAuthEmail },
            targetId
          );
          if (dupErrMsg) return jsonResponse({ error: dupErrMsg }, 400);

          const { error: authEmailErr } = await admin.auth.admin.updateUserById(targetId, {
            email: nextAuthEmail,
            email_confirm: true,
          });
          if (authEmailErr) {
            return jsonResponse(
              { error: `Gagal memperbarui email autentikasi: ${authEmailErr.message}` },
              400
            );
          }
          updates.email = nextAuthEmail;
        }
      }
      let nextActiveVal: boolean | undefined;
      if (body.is_active !== undefined) {
        if (typeof body.is_active !== "boolean") {
          return jsonResponse({ error: "Nilai is_active harus boolean (true/false)." }, 400);
        }
        nextActiveVal = body.is_active;
        updates.is_active = nextActiveVal;
      }
      if (body.role === "super_admin" || body.role === "admin" || body.role === "user") {
        if (!isSuperAdmin) {
          return jsonResponse(
            { error: "Hanya Super Admin yang dapat menaikkan atau menurunkan peran Admin/Super Admin." },
            403
          );
        }
        if (targetIsPrimary && body.role !== "super_admin") {
          return jsonResponse({ error: "Peran akun utama tidak dapat diturunkan." }, 403);
        }
        updates.role = body.role;
      }
      if (body.enabled_features !== undefined) {
        if (!isSuperAdmin) {
          return jsonResponse(
            { error: "Hanya Super Admin yang dapat mengatur rilis fitur." },
            403
          );
        }
        const patch = normalizeEnabledFeatures(body.enabled_features);
        const currentFeatures = normalizeEnabledFeatures(targetUser.enabled_features);
        updates.enabled_features = {
          ...currentFeatures,
          ...patch,
        };
      }

      if (body.new_password !== undefined && String(body.new_password) !== "") {
        const pwStr = String(body.new_password);
        if (pwStr.trim().length < 6 || pwStr.length > 72) {
          return jsonResponse({ error: "Kata sandi baru harus 6–72 karakter (tidak boleh hanya spasi)." }, 400);
        }
        const { error: pwErr } = await admin.auth.admin.updateUserById(targetId, {
          password: pwStr,
        });
        if (pwErr) return jsonResponse({ error: pwErr.message }, 400);
      }

      // Sinkronkan status ban di Supabase Auth terlebih dahulu sebelum update public.users agar tidak split-brain
      if (nextActiveVal !== undefined) {
        const { error: banErr } = await admin.auth.admin.updateUserById(targetId, {
          ban_duration: nextActiveVal ? "none" : "876000h",
        });
        if (banErr) {
          return jsonResponse({ error: `Gagal menyinkronkan status Auth: ${banErr.message}` }, 400);
        }
        if (nextActiveVal === false) {
          // Putuskan sesi aktif pengguna yang dinonaktifkan
          await admin.auth.admin.signOut(targetId).catch(() => {});
        }
      }

      if (Object.keys(updates).length > 0) {
        const { error: updErr } = await admin.from("users").update(updates).eq("id", targetId);
        if (updErr) return jsonResponse({ error: updErr.message }, 400);
      }

      return jsonResponse({ ok: true });
    }

    if (action === "bulk_feature") {
      if (!isSuperAdmin) {
        return jsonResponse(
          { error: "Akses ditolak. Hanya Super Admin yang dapat mengelola rilis fitur." },
          403
        );
      }
      const featureKey = String(body.feature_key ?? "").trim();
      if (!ALLOWED_FEATURE_KEYS.has(featureKey)) {
        return jsonResponse({ error: `Fitur "${featureKey || "-"}" tidak terdaftar.` }, 400);
      }
      if (typeof body.enabled !== "boolean") {
        return jsonResponse({ error: "Nilai enabled (boolean) wajib diisi." }, 400);
      }
      const targetRole = String(body.target_role ?? "all").trim();
      if (
        targetRole !== "all" &&
        targetRole !== "super_admin" &&
        targetRole !== "admin" &&
        targetRole !== "user"
      ) {
        return jsonResponse({ error: "Target kelompok tidak valid." }, 400);
      }

      const pageSize = 1000;
      const targets: {
        id: string;
        username: string | null;
        role: string;
        enabled_features: Record<string, boolean> | null;
        is_protected?: boolean;
      }[] = [];

      for (let from = 0; ; from += pageSize) {
        let query = admin
          .from("users")
          .select("id, username, role, enabled_features, is_protected")
          .range(from, from + pageSize - 1);
        if (targetRole !== "all") {
          query = query.eq("role", targetRole);
        }
        let { data: chunk, error } = await query;
        if (error && /is_protected/i.test(error.message ?? "")) {
          let fbQuery = admin
            .from("users")
            .select("id, username, role, enabled_features")
            .range(from, from + pageSize - 1);
          if (targetRole !== "all") {
            fbQuery = fbQuery.eq("role", targetRole);
          }
          const fb = await fbQuery;
          chunk = fb.data as typeof chunk;
          error = fb.error;
        }
        if (error) return jsonResponse({ error: error.message }, 400);
        if (!chunk || chunk.length === 0) break;
        targets.push(...chunk);
        if (chunk.length < pageSize) break;
      }

      let updatedCount = 0;
      for (const u of targets) {
        const isPrimaryRow =
          Boolean(u.is_protected) ||
          (u.is_protected === undefined && String(u.username ?? "").toLowerCase() === "rwandaz");
        if (isPrimaryRow && !isPrimaryAdmin) {
          continue;
        }
        const nextFeatures = {
          ...normalizeEnabledFeatures(u.enabled_features),
          [featureKey]: body.enabled,
        };
        const { error: updErr } = await admin
          .from("users")
          .update({ enabled_features: nextFeatures })
          .eq("id", u.id);
        if (updErr) {
          return jsonResponse(
            { error: `Gagal memperbarui fitur pada akun ${u.id}: ${updErr.message}` },
            400
          );
        }
        updatedCount += 1;
      }

      return jsonResponse({ ok: true, updated_count: updatedCount });
    }

    if (action === "delete") {
      const targetId = String(body.user_id ?? "");
      if (!targetId) return jsonResponse({ error: "user_id wajib diisi" }, 400);

      let { data: targetUser, error: tgtErr } = await admin
        .from("users")
        .select("id, username, role, is_protected")
        .eq("id", targetId)
        .maybeSingle();
      if (tgtErr && /is_protected/i.test(tgtErr.message ?? "")) {
        const fb = await admin
          .from("users")
          .select("id, username, role")
          .eq("id", targetId)
          .maybeSingle();
        targetUser = fb.data as typeof targetUser;
        tgtErr = fb.error;
      }
      if (tgtErr) return jsonResponse({ error: tgtErr.message }, 400);
      if (!targetUser) {
        return jsonResponse({ error: "Pengguna tidak ditemukan." }, 404);
      }

      const targetIsPrimary =
        Boolean((targetUser as { is_protected?: boolean }).is_protected) ||
        ((targetUser as { is_protected?: boolean }).is_protected === undefined &&
          String(targetUser.username ?? "").toLowerCase() === "rwandaz");
      if (targetIsPrimary) {
        return jsonResponse(
          { error: "Akun utama dilindungi dan tidak dapat dihapus." },
          403
        );
      }
      if (!isSuperAdmin && targetUser.role !== "user") {
        return jsonResponse(
          { error: "Admin hanya diizinkan menghapus akun Guru, bukan Admin atau Super Admin." },
          403
        );
      }
      if (targetId === resolvedCaller.id) {
        return jsonResponse({ error: "Tidak dapat menghapus akun yang sedang login." }, 400);
      }

      // Bersihkan report_card_snapshots terlebih dahulu sebagai fallback bila migrasi 016 belum diterapkan
      const { data: ownedSchools, error: schLookupErr } = await admin
        .from("schools")
        .select("id")
        .eq("owner_user_id", targetId);
      if (schLookupErr) return jsonResponse({ error: schLookupErr.message }, 400);
      const ownedSchoolIds = (ownedSchools ?? []).map((s) => s.id);
      if (ownedSchoolIds.length > 0) {
        const { error: snapErr } = await admin
          .from("report_card_snapshots")
          .delete()
          .in("school_id", ownedSchoolIds);
        if (snapErr) {
          return jsonResponse({ error: `Gagal membersihkan arsip rapor akun: ${snapErr.message}` }, 400);
        }
      }

      const { error: delErr } = await admin.auth.admin.deleteUser(targetId);
      if (delErr) return jsonResponse({ error: delErr.message }, 400);
      return jsonResponse({ ok: true });
    }

    if (action === "stats") {
      const rawDays = Number(body?.days ?? 30);
      const days = Number.isFinite(rawDays) ? Math.max(1, Math.min(90, Math.round(rawDays))) : 30;
      const pageSize = 1000;

      const allUsers: {
        id: string;
        email: string;
        username: string | null;
        full_name: string;
        role: string;
        is_active: boolean;
        enabled_features: Record<string, boolean> | null;
        last_login_at: string | null;
        created_at: string;
      }[] = [];

      for (let from = 0; ; from += pageSize) {
        let query = admin
          .from("users")
          .select("id, email, username, full_name, role, is_active, enabled_features, last_login_at, created_at")
          .order("created_at", { ascending: false })
          .range(from, from + pageSize - 1);
        if (!isSuperAdmin) {
          query = query.eq("role", "user");
        }
        const { data: chunk, error } = await query;
        if (error) return jsonResponse({ error: error.message }, 400);
        if (!chunk || chunk.length === 0) break;
        allUsers.push(...chunk);
        if (chunk.length < pageSize) break;
      }

      const schoolByOwner = new Map<string, { id: string; name: string; education_level_code: string }>();
      let totalSchoolsCount = 0;
      for (let from = 0; ; from += pageSize) {
        const { data: schChunk, error: schErr } = await admin
          .from("schools")
          .select("id, owner_user_id, name, education_level_code")
          .range(from, from + pageSize - 1);
        if (schErr) return jsonResponse({ error: schErr.message }, 400);
        if (!schChunk || schChunk.length === 0) break;
        totalSchoolsCount += schChunk.length;
        for (const s of schChunk) {
          schoolByOwner.set(s.owner_user_id, {
            id: s.id,
            name: s.name,
            education_level_code: s.education_level_code,
          });
        }
        if (schChunk.length < pageSize) break;
      }

      const [
        studentsCntRes,
        enrollmentsCntRes,
        assessmentsCntRes,
        summariesCntRes,
        snapshotsCntRes,
        finalizedSnapshotsCntRes,
        visitorRpcRes,
      ] = await Promise.all([
        admin.from("students").select("id", { count: "exact", head: true }),
        admin.from("student_enrollments").select("id", { count: "exact", head: true }),
        admin.from("assessments").select("id", { count: "exact", head: true }),
        admin.from("student_subject_summaries").select("id", { count: "exact", head: true }),
        admin.from("report_card_snapshots").select("id", { count: "exact", head: true }),
        admin
          .from("report_card_snapshots")
          .select("id", { count: "exact", head: true })
          .eq("is_finalized", true),
        admin.rpc("admin_get_visitor_stats", { p_days: days }),
      ]);

      const nowMs = Date.now();
      const todayKey = toJakartaDateKey(new Date(nowMs));
      const ms7dAgo = nowMs - 7 * 86400000;
      const ms30dAgo = nowMs - 30 * 86400000;

      let activeAccounts = 0;
      let inactiveAccounts = 0;
      let guruCount = 0;
      let adminCount = 0;
      let superAdminCount = 0;
      let newToday = 0;
      let new7d = 0;
      let new30d = 0;
      let loggedInToday = 0;
      let loggedIn7d = 0;
      let loggedIn30d = 0;
      let neverLoggedIn = 0;
      let liveSyncEnabledCount = 0;

      const signupsByDate = new Map<string, number>();
      const userById = new Map<string, (typeof allUsers)[number]>();

      for (const u of allUsers) {
        userById.set(u.id, u);
        if (u.is_active) activeAccounts += 1;
        else inactiveAccounts += 1;

        if (u.role === "super_admin") superAdminCount += 1;
        else if (u.role === "admin") adminCount += 1;
        else guruCount += 1;

        const features = normalizeEnabledFeatures(u.enabled_features);
        if (features.erapor_live_sync) liveSyncEnabledCount += 1;

        const createdDateKey = toJakartaDateKey(u.created_at);
        if (createdDateKey) {
          signupsByDate.set(createdDateKey, (signupsByDate.get(createdDateKey) ?? 0) + 1);
          if (createdDateKey === todayKey) newToday += 1;
        }
        const createdMs = Date.parse(u.created_at);
        if (Number.isFinite(createdMs)) {
          if (createdMs >= ms7dAgo) new7d += 1;
          if (createdMs >= ms30dAgo) new30d += 1;
        }

        if (!u.last_login_at) {
          neverLoggedIn += 1;
        } else {
          const loginKey = toJakartaDateKey(u.last_login_at);
          if (loginKey === todayKey) loggedInToday += 1;
          const loginMs = Date.parse(u.last_login_at);
          if (Number.isFinite(loginMs)) {
            if (loginMs >= ms7dAgo) loggedIn7d += 1;
            if (loginMs >= ms30dAgo) loggedIn30d += 1;
          }
        }
      }

      const visitorReady = !visitorRpcRes.error && Boolean(visitorRpcRes.data);
      const rawVisitor = (visitorReady ? visitorRpcRes.data : null) as
        | {
            today_date?: string;
            start_date?: string;
            period_days?: number;
            online_visitors_15m?: number;
            online_users_15m?: number;
            today_visits?: number;
            today_unique_visitors?: number;
            today_page_views?: number;
            period_visits?: number;
            period_unique_visitors?: number;
            period_new_visitors?: number;
            period_page_views?: number;
            period_auth_sessions?: number;
            period_guest_sessions?: number;
            total_visits_all_time?: number;
            total_unique_visitors_all_time?: number;
            total_page_views_all_time?: number;
            daily_traffic?: {
              date: string;
              visits: number;
              unique_visitors: number;
              page_views: number;
              active_users: number;
              auth_visits: number;
              guest_visits: number;
            }[];
            device_breakdown?: { label: string; count: number }[];
            browser_breakdown?: { label: string; count: number }[];
            os_breakdown?: { label: string; count: number }[];
            referrer_breakdown?: { label: string; count: number }[];
            top_pages?: {
              page_id: string;
              views: number;
              auth_views: number;
              anon_views: number;
            }[];
            user_period_visits?: {
              user_id: string;
              visit_count: number;
              page_views: number;
              last_seen_at: string | null;
            }[];
          }
        | null;

      const dateRange = buildJakartaDateRange(days);
      const dailyByDate = new Map(
        (rawVisitor?.daily_traffic ?? []).map((row) => [row.date, row])
      );
      const dailyTraffic = dateRange.map((d) => {
        const v = dailyByDate.get(d);
        return {
          date: d,
          visits: Number(v?.visits ?? 0),
          unique_visitors: Number(v?.unique_visitors ?? 0),
          page_views: Number(v?.page_views ?? 0),
          active_users: Number(v?.active_users ?? 0),
          auth_visits: Number(v?.auth_visits ?? 0),
          guest_visits: Number(v?.guest_visits ?? 0),
          new_signups: signupsByDate.get(d) ?? 0,
        };
      });

      const visitMetaByUserId = new Map<
        string,
        { visit_count: number; page_views: number; last_seen_at: string | null }
      >();
      for (const row of rawVisitor?.user_period_visits ?? []) {
        if (row.user_id) {
          visitMetaByUserId.set(row.user_id, {
            visit_count: Number(row.visit_count ?? 0),
            page_views: Number(row.page_views ?? 0),
            last_seen_at: row.last_seen_at ?? null,
          });
        }
      }

      const recentActiveUsers = allUsers
        .map((u) => {
          const vm = visitMetaByUserId.get(u.id);
          const lastActivityAt =
            vm?.last_seen_at && u.last_login_at
              ? Date.parse(vm.last_seen_at) >= Date.parse(u.last_login_at)
                ? vm.last_seen_at
                : u.last_login_at
              : vm?.last_seen_at || u.last_login_at || null;
          const sch = schoolByOwner.get(u.id);
          return {
            id: u.id,
            full_name: u.full_name,
            username: u.username,
            email: u.email,
            role: u.role,
            is_active: u.is_active,
            school_name: sch?.name ?? "-",
            last_login_at: u.last_login_at,
            last_seen_at: vm?.last_seen_at ?? null,
            last_activity_at: lastActivityAt,
            period_visits: vm?.visit_count ?? 0,
            period_page_views: vm?.page_views ?? 0,
          };
        })
        .filter((u) => Boolean(u.last_activity_at))
        .sort(
          (a, b) =>
            (Date.parse(b.last_activity_at ?? "") || 0) -
            (Date.parse(a.last_activity_at ?? "") || 0)
        )
        .slice(0, 12);

      const recentSignups = allUsers.slice(0, 10).map((u) => {
        const sch = schoolByOwner.get(u.id);
        return {
          id: u.id,
          full_name: u.full_name,
          username: u.username,
          email: u.email,
          role: u.role,
          is_active: u.is_active,
          school_name: sch?.name ?? "-",
          created_at: u.created_at,
        };
      });

      const periodUnique = Number(rawVisitor?.period_unique_visitors ?? 0);
      const periodNew = Number(rawVisitor?.period_new_visitors ?? 0);

      return jsonResponse({
        ok: true,
        generated_at: new Date().toISOString(),
        visitor_tracking_ready: visitorReady,
        visitor_tracking_error: visitorRpcRes.error ? visitorRpcRes.error.message : null,
        period_days: days,
        visitors: {
          online_visitors_15m: Number(rawVisitor?.online_visitors_15m ?? 0),
          online_users_15m: Number(rawVisitor?.online_users_15m ?? 0),
          today_visits: Number(rawVisitor?.today_visits ?? 0),
          today_unique_visitors: Number(rawVisitor?.today_unique_visitors ?? 0),
          today_page_views: Number(rawVisitor?.today_page_views ?? 0),
          period_visits: Number(rawVisitor?.period_visits ?? 0),
          period_unique_visitors: periodUnique,
          period_new_visitors: periodNew,
          period_returning_visitors: Math.max(0, periodUnique - periodNew),
          period_page_views: Number(rawVisitor?.period_page_views ?? 0),
          period_auth_sessions: Number(rawVisitor?.period_auth_sessions ?? 0),
          period_guest_sessions: Number(rawVisitor?.period_guest_sessions ?? 0),
          total_visits_all_time: Number(rawVisitor?.total_visits_all_time ?? 0),
          total_unique_visitors_all_time: Number(rawVisitor?.total_unique_visitors_all_time ?? 0),
          total_page_views_all_time: Number(rawVisitor?.total_page_views_all_time ?? 0),
          daily_traffic: dailyTraffic,
          device_breakdown: rawVisitor?.device_breakdown ?? [],
          browser_breakdown: rawVisitor?.browser_breakdown ?? [],
          os_breakdown: rawVisitor?.os_breakdown ?? [],
          referrer_breakdown: rawVisitor?.referrer_breakdown ?? [],
          top_pages: rawVisitor?.top_pages ?? [],
        },
        users_summary: {
          total_accounts: allUsers.length,
          active_accounts: activeAccounts,
          inactive_accounts: inactiveAccounts,
          guru_count: guruCount,
          admin_count: adminCount,
          super_admin_count: superAdminCount,
          new_today: newToday,
          new_7d: new7d,
          new_30d: new30d,
          logged_in_today: loggedInToday,
          logged_in_7d: loggedIn7d,
          logged_in_30d: loggedIn30d,
          never_logged_in: neverLoggedIn,
          live_sync_enabled_count: liveSyncEnabledCount,
        },
        platform_usage: {
          total_schools: totalSchoolsCount,
          total_students: studentsCntRes.count ?? 0,
          total_enrollments: enrollmentsCntRes.count ?? 0,
          total_assessments: assessmentsCntRes.count ?? 0,
          total_summaries: summariesCntRes.count ?? 0,
          total_snapshots: snapshotsCntRes.count ?? 0,
          finalized_snapshots: finalizedSnapshotsCntRes.count ?? 0,
        },
        recent_active_users: recentActiveUsers,
        recent_signups: recentSignups,
      });
    }

    return jsonResponse({ error: "Aksi tidak dikenal" }, 400);
  } catch (err) {
    console.error("admin-users internal error:", err);
    return jsonResponse({ error: "Terjadi kesalahan internal pada layanan admin." }, 500);
  }
});
