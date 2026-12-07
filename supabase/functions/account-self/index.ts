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

async function verifyCurrentPassword(
  supabaseUrl: string,
  anonKey: string,
  authEmail: string,
  password: string
): Promise<boolean> {
  if (!authEmail || !password) return false;
  const verifier = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error } = await verifier.auth.signInWithPassword({
    email: authEmail,
    password,
  });
  return !error;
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
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? serviceRoleKey;

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const authHeader = req.headers.get("Authorization") ?? "";
    const jwt = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!jwt) {
      return jsonResponse({ error: "Token otentikasi diperlukan." }, 401);
    }

    const { data: userData, error: userErr } = await admin.auth.getUser(jwt);
    if (userErr || !userData?.user) {
      return jsonResponse({ error: "Sesi tidak valid atau telah berakhir." }, 401);
    }

    const authUser = userData.user;
    let { data: caller, error: callerErr } = await admin
      .from("users")
      .select("id, email, username, phone, full_name, role, is_active, last_login_at, created_at, is_protected")
      .eq("id", authUser.id)
      .maybeSingle();

    if (callerErr && /is_protected/i.test(callerErr.message ?? "")) {
      const fb = await admin
        .from("users")
        .select("id, email, username, phone, full_name, role, is_active, last_login_at, created_at")
        .eq("id", authUser.id)
        .maybeSingle();
      caller = fb.data as typeof caller;
      callerErr = fb.error;
    }

    if (callerErr) {
      return jsonResponse({ error: callerErr.message }, 400);
    }
    if (!caller || !caller.is_active) {
      return jsonResponse({ error: "Akun tidak ditemukan atau sedang dinonaktifkan." }, 403);
    }

    const isProtected =
      Boolean((caller as { is_protected?: boolean }).is_protected) ||
      ((caller as { is_protected?: boolean }).is_protected === undefined &&
        String(caller.username ?? "").toLowerCase() === "rwandaz");

    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return jsonResponse({ error: "Format payload JSON tidak valid." }, 400);
    }

    const action = String(body?.action ?? "");

    if (action === "get_profile") {
      const synthetic = isSyntheticEmail(caller.email);
      return jsonResponse({
        profile: {
          id: caller.id,
          username: caller.username ?? null,
          email: caller.email,
          display_email: synthetic ? "" : caller.email,
          is_synthetic_email: synthetic,
          phone: caller.phone ?? null,
          full_name: caller.full_name,
          role: caller.role,
          is_active: caller.is_active,
          is_protected: isProtected,
          last_login_at: caller.last_login_at ?? null,
          created_at: caller.created_at,
        },
      });
    }

    if (action === "update_profile") {
      const nextUsername =
        body.username !== undefined ? normalizeUsername(body.username as string | null) : caller.username ?? null;
      if (nextUsername && !USERNAME_RE.test(nextUsername)) {
        return jsonResponse(
          {
            error:
              "Username harus 4–32 karakter huruf kecil, angka, titik, garis bawah, atau tanda hubung (tanpa spasi/@).",
          },
          400
        );
      }

      const rawPhoneProvided = body.phone !== undefined;
      const nextPhone = rawPhoneProvided
        ? normalizePhone(body.phone as string | null | undefined)
        : caller.phone ?? null;
      if (nextPhone && (nextPhone.length < 9 || nextPhone.length > 16)) {
        return jsonResponse({ error: "Nomor HP tidak valid (minimal 9 digit)." }, 400);
      }

      const rawEmailProvided = body.email !== undefined;
      const rawEmailClean = rawEmailProvided ? String(body.email ?? "").trim().toLowerCase() : "";
      if (rawEmailProvided && rawEmailClean) {
        if (isSyntheticEmail(rawEmailClean) || !EMAIL_RE.test(rawEmailClean)) {
          return jsonResponse({ error: "Format email tidak valid." }, 400);
        }
      }

      let targetRealEmail = "";
      if (rawEmailProvided) {
        targetRealEmail = rawEmailClean;
      } else if (!isSyntheticEmail(caller.email)) {
        targetRealEmail = String(caller.email).trim().toLowerCase();
      }

      if (!targetRealEmail && !nextPhone) {
        return jsonResponse(
          { error: "Minimal salah satu dari Email atau Nomor HP wajib terisi agar Anda tetap bisa login." },
          400
        );
      }

      const nextAuthEmail = targetRealEmail || `${nextPhone}@phone.eraport.local`;

      if (nextUsername) {
        const { data: dupUser, error: dupErr } = await admin
          .from("users")
          .select("id")
          .ilike("username", nextUsername)
          .neq("id", caller.id)
          .limit(1);
        if (dupErr) return jsonResponse({ error: dupErr.message }, 400);
        if (dupUser && dupUser.length > 0) {
          return jsonResponse({ error: `Username "@${nextUsername}" sudah digunakan akun lain.` }, 400);
        }
      }

      if (nextPhone) {
        const { data: dupPhone, error: dupPhoneErr } = await admin
          .from("users")
          .select("id")
          .eq("phone", nextPhone)
          .neq("id", caller.id)
          .limit(1);
        if (dupPhoneErr) return jsonResponse({ error: dupPhoneErr.message }, 400);
        if (dupPhone && dupPhone.length > 0) {
          return jsonResponse({ error: `Nomor HP "${nextPhone}" sudah terdaftar pada akun lain.` }, 400);
        }
      }

      if (nextAuthEmail !== String(caller.email).trim().toLowerCase()) {
        const { data: dupEmail, error: dupEmailErr } = await admin
          .from("users")
          .select("id")
          .ilike("email", nextAuthEmail)
          .neq("id", caller.id)
          .limit(1);
        if (dupEmailErr) return jsonResponse({ error: dupEmailErr.message }, 400);
        if (dupEmail && dupEmail.length > 0) {
          return jsonResponse({ error: `Email "${nextAuthEmail}" sudah digunakan akun lain.` }, 400);
        }

        const { error: authUpdErr } = await admin.auth.admin.updateUserById(caller.id, {
          email: nextAuthEmail,
          email_confirm: true,
        });
        if (authUpdErr) {
          return jsonResponse({ error: `Gagal memperbarui email autentikasi: ${authUpdErr.message}` }, 400);
        }
      }

      const { error: updErr } = await admin
        .from("users")
        .update({
          username: nextUsername,
          phone: nextPhone,
          email: nextAuthEmail,
        })
        .eq("id", caller.id);

      if (updErr) {
        return jsonResponse({ error: updErr.message }, 400);
      }

      const synthetic = isSyntheticEmail(nextAuthEmail);
      return jsonResponse({
        ok: true,
        profile: {
          id: caller.id,
          username: nextUsername,
          email: nextAuthEmail,
          display_email: synthetic ? "" : nextAuthEmail,
          is_synthetic_email: synthetic,
          phone: nextPhone,
          full_name: caller.full_name,
          role: caller.role,
          is_active: caller.is_active,
          is_protected: isProtected,
          last_login_at: caller.last_login_at ?? null,
          created_at: caller.created_at,
        },
      });
    }

    if (action === "change_password") {
      const currentPassword = String(body.current_password ?? "");
      const newPassword = String(body.new_password ?? "");

      if (!currentPassword) {
        return jsonResponse({ error: "Kata sandi saat ini wajib diisi." }, 400);
      }
      if (newPassword.trim().length < 6 || newPassword.length > 72) {
        return jsonResponse(
          { error: "Kata sandi baru harus 6–72 karakter (tidak boleh hanya spasi)." },
          400
        );
      }
      if (currentPassword === newPassword) {
        return jsonResponse(
          { error: "Kata sandi baru tidak boleh sama dengan kata sandi saat ini." },
          400
        );
      }

      const authEmail = authUser.email ?? caller.email;
      const valid = await verifyCurrentPassword(supabaseUrl, anonKey, authEmail, currentPassword);
      if (!valid) {
        return jsonResponse({ error: "Kata sandi saat ini salah." }, 403);
      }

      const { error: pwErr } = await admin.auth.admin.updateUserById(caller.id, {
        password: newPassword,
      });
      if (pwErr) {
        return jsonResponse({ error: pwErr.message }, 400);
      }

      return jsonResponse({ ok: true });
    }

    if (action === "deactivate_self" || action === "delete_self") {
      if (isProtected) {
        return jsonResponse(
          { error: "Akun utama dilindungi sistem dan tidak dapat dinonaktifkan atau dihapus." },
          403
        );
      }

      const currentPassword = String(body.current_password ?? "");
      if (!currentPassword) {
        return jsonResponse({ error: "Masukkan kata sandi saat ini untuk konfirmasi." }, 400);
      }

      const authEmail = authUser.email ?? caller.email;
      const valid = await verifyCurrentPassword(supabaseUrl, anonKey, authEmail, currentPassword);
      if (!valid) {
        return jsonResponse({ error: "Kata sandi konfirmasi salah." }, 403);
      }

      if (action === "deactivate_self") {
        const { error: banErr } = await admin.auth.admin.updateUserById(caller.id, {
          ban_duration: "876000h",
        });
        if (banErr) {
          return jsonResponse({ error: `Gagal menonaktifkan akun: ${banErr.message}` }, 400);
        }
        await admin.auth.admin.signOut(caller.id).catch(() => {});
        const { error: updErr } = await admin
          .from("users")
          .update({ is_active: false })
          .eq("id", caller.id);
        if (updErr) return jsonResponse({ error: updErr.message }, 400);
        return jsonResponse({ ok: true });
      }

      // action === "delete_self"
      const { data: ownedSchools, error: schLookupErr } = await admin
        .from("schools")
        .select("id")
        .eq("owner_user_id", caller.id);
      if (schLookupErr) return jsonResponse({ error: schLookupErr.message }, 400);

      const ownedSchoolIds = (ownedSchools ?? []).map((s) => s.id);
      if (ownedSchoolIds.length > 0) {
        const { error: snapErr } = await admin
          .from("report_card_snapshots")
          .delete()
          .in("school_id", ownedSchoolIds);
        if (snapErr) {
          return jsonResponse(
            { error: `Gagal membersihkan arsip rapor akun: ${snapErr.message}` },
            400
          );
        }
      }

      const { error: delErr } = await admin.auth.admin.deleteUser(caller.id);
      if (delErr) return jsonResponse({ error: delErr.message }, 400);
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ error: "Aksi tidak dikenal." }, 400);
  } catch (err) {
    console.error("account-self internal error:", err);
    return jsonResponse({ error: "Terjadi kesalahan internal pada layanan pengaturan akun." }, 500);
  }
});
