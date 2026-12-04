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

function normalizePhone(raw?: string | null): string | null {
  if (!raw) return null;
  let digits = raw.replace(/[^0-9]/g, "");
  if (!digits) return null;
  if (digits.startsWith("0")) digits = "62" + digits.slice(1);
  else if (digits.startsWith("8")) digits = "62" + digits;
  return digits;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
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
      .select("id, username, role, is_active")
      .eq("id", userData.user.id)
      .single();

    if (callerErr || !caller || !caller.is_active || caller.role !== "super_admin") {
      return jsonResponse({ error: "Akses ditolak. Hanya Admin yang diizinkan." }, 403);
    }
    const isPrimaryAdmin = String(caller.username ?? "").toLowerCase() === "rwandaz";

    const body = await req.json();
    const action = body?.action as string;

    if (action === "list") {
      const { data: users, error } = await admin
        .from("users")
        .select("id, email, username, phone, full_name, role, is_active, last_login_at, created_at")
        .order("created_at", { ascending: false });
      if (error) return jsonResponse({ error: error.message }, 400);

      const { data: schools } = await admin
        .from("schools")
        .select("owner_user_id, name, education_level_code");

      const schoolMap = new Map<string, { name: string; education_level_code: string }>();
      (schools ?? []).forEach((s) => {
        schoolMap.set(s.owner_user_id, {
          name: s.name,
          education_level_code: s.education_level_code,
        });
      });

      const merged = (users ?? []).map((u) => {
        const sch = schoolMap.get(u.id);
        return {
          ...u,
          school_name: sch?.name ?? "-",
          education_level_code: sch?.education_level_code ?? "-",
        };
      });
      return jsonResponse({ users: merged });
    }

    if (action === "create") {
      const fullName = String(body.full_name ?? "").trim();
      const rawEmail = String(body.email ?? "").trim().toLowerCase();
      const phone = normalizePhone(body.phone);
      const password = String(body.password ?? "");
      const schoolName = String(body.school_name ?? "Satuan Pendidikan").trim();
      const eduLevel = String(body.education_level_code ?? "SD").trim().toUpperCase();
      const role = body.role === "super_admin" ? "super_admin" : "user";

      if (!fullName || password.length < 6 || (!rawEmail && !phone)) {
        return jsonResponse(
          { error: "Nama lengkap, email/no. telepon, dan sandi (min 6 karakter) wajib diisi." },
          400
        );
      }

      const authEmail = rawEmail || `${phone}@phone.eraport.local`;

      const { data: created, error: createErr } = await admin.auth.admin.createUser({
        email: authEmail,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: fullName,
          phone,
          school_name: schoolName,
          education_level_code: eduLevel,
        },
      });
      if (createErr || !created?.user) {
        return jsonResponse({ error: createErr?.message ?? "Gagal membuat akun" }, 400);
      }

      if (role === "super_admin") {
        await admin.from("users").update({ role: "super_admin" }).eq("id", created.user.id);
      }
      return jsonResponse({ id: created.user.id, email: authEmail });
    }

    if (action === "update") {
      const targetId = String(body.user_id ?? "");
      if (!targetId) return jsonResponse({ error: "user_id wajib diisi" }, 400);

      const { data: targetUser } = await admin
        .from("users")
        .select("id, username, role")
        .eq("id", targetId)
        .maybeSingle();

      const targetIsPrimary = String(targetUser?.username ?? "").toLowerCase() === "rwandaz";
      if (targetIsPrimary && !isPrimaryAdmin) {
        return jsonResponse(
          { error: "Akun utama (rwandaz) dilindungi dan tidak dapat diubah oleh admin lain." },
          403
        );
      }
      if (targetId === caller.id && body.is_active === false) {
        return jsonResponse({ error: "Tidak dapat menonaktifkan akun Anda sendiri." }, 400);
      }

      const updates: Record<string, unknown> = {};
      if (body.full_name !== undefined) updates.full_name = String(body.full_name).trim();
      if (body.phone !== undefined) updates.phone = normalizePhone(body.phone);
      if (body.is_active !== undefined) updates.is_active = Boolean(body.is_active);
      if (body.role === "super_admin" || body.role === "user") {
        if (targetIsPrimary && body.role !== "super_admin") {
          return jsonResponse({ error: "Peran akun utama (rwandaz) tidak dapat diturunkan." }, 403);
        }
        updates.role = body.role;
      }

      if (Object.keys(updates).length > 0) {
        const { error: updErr } = await admin.from("users").update(updates).eq("id", targetId);
        if (updErr) return jsonResponse({ error: updErr.message }, 400);
      }

      if (body.new_password && String(body.new_password).length >= 6) {
        const { error: pwErr } = await admin.auth.admin.updateUserById(targetId, {
          password: String(body.new_password),
        });
        if (pwErr) return jsonResponse({ error: pwErr.message }, 400);
      }

      return jsonResponse({ ok: true });
    }

    if (action === "delete") {
      const targetId = String(body.user_id ?? "");
      if (!targetId) return jsonResponse({ error: "user_id wajib diisi" }, 400);

      const { data: targetUser } = await admin
        .from("users")
        .select("id, username")
        .eq("id", targetId)
        .maybeSingle();

      if (String(targetUser?.username ?? "").toLowerCase() === "rwandaz") {
        return jsonResponse(
          { error: "Akun utama (rwandaz) dilindungi dan tidak dapat dihapus." },
          403
        );
      }
      if (targetId === caller.id) {
        return jsonResponse({ error: "Tidak dapat menghapus akun yang sedang login." }, 400);
      }
      const { error: delErr } = await admin.auth.admin.deleteUser(targetId);
      if (delErr) return jsonResponse({ error: delErr.message }, 400);
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ error: "Aksi tidak dikenal" }, 400);
  } catch (err) {
    return jsonResponse({ error: String(err) }, 500);
  }
});
