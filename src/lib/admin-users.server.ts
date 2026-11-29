import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const roleEnum = z.enum(["admin", "order_manager", "catalog_editor", "super_admin", "operations", "catalog"]);

export type StaffUserItem = {
  id: string;
  email: string;
  fullName: string;
  role: string;
  isActive: boolean;
  lastSignInAt: string | null;
  createdAt: string;
};

export const listAdminUsers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Bu işlem için tam yönetici yetkisi gerekli");

    const { data: authUsersList, error: authError } = await supabaseAdmin.auth.admin.listUsers();
    if (authError) throw authError;

    const { data: rolesData, error: rolesError } = await supabaseAdmin
      .from("user_roles")
      .select("user_id, role");
    if (rolesError) throw rolesError;

    const rolesMap = new Map<string, string>();
    for (const r of rolesData ?? []) {
      if (["admin", "order_manager", "catalog_editor"].includes(r.role)) {
        rolesMap.set(r.user_id, r.role);
      }
    }

    const staffUsers: StaffUserItem[] = [];
    for (const u of authUsersList.users) {
      const role = rolesMap.get(u.id);
      if (role) {
        const metadata = (u.user_metadata ?? {}) as { full_name?: string };
        const isActive = !u.banned_until || new Date(u.banned_until) < new Date();
        staffUsers.push({
          id: u.id,
          email: u.email ?? "",
          fullName: metadata.full_name || u.email?.split("@")[0] || "Personel",
          role,
          isActive,
          lastSignInAt: u.last_sign_in_at ?? null,
          createdAt: u.created_at,
        });
      }
    }

    return staffUsers;
  });

const upsertUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  fullName: z.string().min(1),
  role: roleEnum,
});

export const upsertAdminUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => upsertUserSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Bu işlem için tam yönetici yetkisi gerekli");

    const dbRole = ["super_admin", "admin"].includes(data.role)
      ? "admin"
      : ["operations", "order_manager"].includes(data.role)
        ? "order_manager"
        : "catalog_editor";

    const { data: existingUsers } = await supabaseAdmin.auth.admin.listUsers();
    const existing = existingUsers.users.find((u) => u.email?.toLowerCase() === data.email.toLowerCase());

    let userId = existing?.id;

    if (existing) {
      const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(existing.id, {
        password: data.password,
        user_metadata: { full_name: data.fullName },
      });
      if (updateError) throw updateError;
      userId = existing.id;
    } else {
      const { data: created, error: createError } = await supabaseAdmin.auth.admin.createUser({
        email: data.email,
        password: data.password,
        email_confirm: true,
        user_metadata: { full_name: data.fullName },
      });
      if (createError) throw createError;
      if (!created.user) throw new Error("Kullanıcı oluşturulamadı");
      userId = created.user.id;
    }

    await supabaseAdmin.from("user_roles").delete().eq("user_id", userId);
    const { error: roleError } = await supabaseAdmin.from("user_roles").insert({
      user_id: userId,
      role: dbRole,
    });
    if (roleError) throw roleError;

    return { ok: true, userId };
  });

const updateUserRoleSchema = z.object({
  userId: z.string().uuid(),
  role: roleEnum,
});

export const updateAdminUserRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => updateUserRoleSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Bu işlem için tam yönetici yetkisi gerekli");

    const dbRole = ["super_admin", "admin"].includes(data.role)
      ? "admin"
      : ["operations", "order_manager"].includes(data.role)
        ? "order_manager"
        : "catalog_editor";

    if (data.userId === context.userId && dbRole !== "admin") {
      const { data: admins } = await supabaseAdmin
        .from("user_roles")
        .select("user_id")
        .eq("role", "admin");
      const activeAdmins = admins ?? [];
      if (activeAdmins.length <= 1) {
        throw new Error("Sistemdeki son aktif Tam Yönetici hesabının yetkisini düşüremezsiniz.");
      }
    }

    await supabaseAdmin.from("user_roles").delete().eq("user_id", data.userId);
    const { error } = await supabaseAdmin.from("user_roles").insert({
      user_id: data.userId,
      role: dbRole,
    });
    if (error) throw error;

    return { ok: true };
  });

const toggleUserStatusSchema = z.object({
  userId: z.string().uuid(),
  active: z.boolean(),
});

export const toggleAdminUserStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => toggleUserStatusSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Bu işlem için tam yönetici yetkisi gerekli");

    if (data.userId === context.userId && !data.active) {
      throw new Error("Kendi hesabınızı pasife alamazsınız.");
    }
    if (!data.active) {
      const { data: isTargetAdmin } = await supabaseAdmin
        .from("user_roles")
        .select("role")
        .eq("user_id", data.userId)
        .eq("role", "admin")
        .maybeSingle();
      if (isTargetAdmin) {
        const { data: admins } = await supabaseAdmin
          .from("user_roles")
          .select("user_id")
          .eq("role", "admin");
        const adminUsers = admins ?? [];
        if (adminUsers.length <= 1) {
          throw new Error("Sistemdeki son aktif Tam Yönetici hesabını pasife alamazsınız.");
        }
      }
    }

    const { error } = await supabaseAdmin.auth.admin.updateUserById(data.userId, {
      ban_duration: data.active ? "none" : "876000h",
    });
    if (error) throw error;

    return { ok: true };
  });

const deleteUserSchema = z.object({ userId: z.string().uuid() });

export const deleteAdminUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => deleteUserSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Bu işlem için tam yönetici yetkisi gerekli");

    if (data.userId === context.userId) {
      throw new Error("Kendi hesabınızı silebilirsiniz.");
    }

    const { data: isTargetAdmin } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", data.userId)
      .eq("role", "admin")
      .maybeSingle();
    if (isTargetAdmin) {
      const { data: admins } = await supabaseAdmin
        .from("user_roles")
        .select("user_id")
        .eq("role", "admin");
      const adminUsers = admins ?? [];
      if (adminUsers.length <= 1) {
        throw new Error("Sistemdeki son aktif Tam Yönetici hesabını silebilirsiniz.");
      }
    }

    const { error } = await supabaseAdmin.auth.admin.deleteUser(data.userId);
    if (error) throw error;

    return { ok: true };
  });
