import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const dbRoleEnum = z.enum(["admin", "order_manager", "catalog_editor", "b2b", "customer"]);
const statusEnum = z.enum(["pending", "approved", "suspended"]);

export type ManagedUserItem = {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  companyName: string;
  taxOffice: string;
  taxNumber: string;
  role: string;
  status: "pending" | "approved" | "suspended";
  discountRate: number;
  adminNotes: string;
  isActive: boolean;
  lastSignInAt: string | null;
  createdAt: string;
};

const ROLE_PRIORITY = ["admin", "order_manager", "catalog_editor", "b2b", "customer"];

async function assertAdmin(context: { supabase: any; userId: string }) {
  const { data: isAdmin } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (!isAdmin) throw new Error("Bu işlem için tam yönetici yetkisi gerekli");
}

export const listAdminUsers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);

    const { data: authUsersList, error: authError } = await supabaseAdmin.auth.admin.listUsers({
      page: 1,
      perPage: 1000,
    });
    if (authError) throw authError;

    const { data: rolesData, error: rolesError } = await supabaseAdmin
      .from("user_roles")
      .select("user_id, role");
    if (rolesError) throw rolesError;

    const { data: profilesData, error: profilesError } = await (supabaseAdmin as any)
      .from("profiles")
      .select("id, full_name, phone, company_name, tax_office, tax_number, status, discount_rate, admin_notes");
    if (profilesError) throw profilesError;

    const rolesMap = new Map<string, string>();
    for (const r of rolesData ?? []) {
      const current = rolesMap.get(r.user_id);
      if (!current || ROLE_PRIORITY.indexOf(r.role) < ROLE_PRIORITY.indexOf(current)) {
        rolesMap.set(r.user_id, r.role);
      }
    }

    const profilesMap = new Map<string, any>();
    for (const p of profilesData ?? []) {
      profilesMap.set(p.id, p);
    }

    const users: ManagedUserItem[] = authUsersList.users
      .map((u) => {
        const profile = profilesMap.get(u.id) ?? {};
        const metadata = (u.user_metadata ?? {}) as Record<string, any>;
        const isActive = !u.banned_until || new Date(u.banned_until) < new Date();
        const rawStatus = profile.status ?? (isActive ? "approved" : "suspended");

        return {
          id: u.id,
          email: u.email ?? "",
          fullName: profile.full_name || metadata.full_name || u.email?.split("@")[0] || "Kullanıcı",
          phone: profile.phone || metadata.phone || "",
          companyName: profile.company_name || metadata.company_name || "",
          taxOffice: profile.tax_office || metadata.tax_office || "",
          taxNumber: profile.tax_number || metadata.tax_number || "",
          role: rolesMap.get(u.id) || "customer",
          status: (["pending", "approved", "suspended"].includes(rawStatus) ? rawStatus : "approved") as ManagedUserItem["status"],
          discountRate: Number(profile.discount_rate ?? 0),
          adminNotes: profile.admin_notes ?? "",
          isActive,
          lastSignInAt: u.last_sign_in_at ?? null,
          createdAt: u.created_at,
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    return users;
  });

const createUserSchema = z.object({
  email: z.string().email("Geçerli bir e-posta adresi girin"),
  password: z.string().min(6, "Şifre en az 6 karakter olmalıdır"),
  fullName: z.string().min(1, "Ad Soyad zorunludur"),
  phone: z.string().optional().default(""),
  companyName: z.string().optional().default(""),
  taxOffice: z.string().optional().default(""),
  taxNumber: z.string().optional().default(""),
  role: dbRoleEnum,
  status: statusEnum.default("approved"),
  discountRate: z.coerce.number().min(0).max(100).default(0),
  adminNotes: z.string().optional().default(""),
});

export const createAdminUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => createUserSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);

    const { data: created, error: createError } = await supabaseAdmin.auth.admin.createUser({
      email: data.email.trim(),
      password: data.password,
      email_confirm: true,
      ban_duration: data.status === "suspended" ? "876000h" : "none",
      user_metadata: {
        full_name: data.fullName.trim(),
        phone: data.phone.trim(),
        company_name: data.companyName.trim(),
        tax_office: data.taxOffice.trim(),
        tax_number: data.taxNumber.trim(),
      },
    });
    if (createError) throw createError;
    if (!created.user) throw new Error("Kullanıcı oluşturulamadı");

    const userId = created.user.id;

    const { error: profileError } = await (supabaseAdmin as any)
      .from("profiles")
      .upsert({
        id: userId,
        email: data.email.trim(),
        full_name: data.fullName.trim(),
        phone: data.phone.trim(),
        company_name: data.companyName.trim(),
        tax_office: data.taxOffice.trim(),
        tax_number: data.taxNumber.trim(),
        status: data.status,
        discount_rate: data.discountRate,
        admin_notes: data.adminNotes.trim(),
        updated_at: new Date().toISOString(),
      });
    if (profileError) throw profileError;

    await supabaseAdmin.from("user_roles").delete().eq("user_id", userId);
    const { error: roleError } = await supabaseAdmin.from("user_roles").insert({
      user_id: userId,
      role: data.role as any,
    });
    if (roleError) throw roleError;

    return { ok: true, userId };
  });

const updateUserDetailsSchema = z.object({
  userId: z.string().uuid(),
  fullName: z.string().min(1, "Ad Soyad zorunludur"),
  phone: z.string().optional().default(""),
  companyName: z.string().optional().default(""),
  taxOffice: z.string().optional().default(""),
  taxNumber: z.string().optional().default(""),
  role: dbRoleEnum,
  status: statusEnum,
  discountRate: z.coerce.number().min(0).max(100).default(0),
  adminNotes: z.string().optional().default(""),
  newPassword: z.string().optional().default(""),
});

export const updateAdminUserDetails = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => updateUserDetailsSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);

    if (data.userId === context.userId) {
      if (data.role !== "admin") {
        const { data: admins } = await supabaseAdmin.from("user_roles").select("user_id").eq("role", "admin");
        if ((admins ?? []).length <= 1) {
          throw new Error("Sistemdeki son aktif Tam Yönetici hesabının yetkisini düşüremezsiniz.");
        }
      }
      if (data.status === "suspended") {
        throw new Error("Kendi hesabınızı askıya alamazsınız.");
      }
    }

    const authUpdate: Record<string, any> = {
      ban_duration: data.status === "suspended" ? "876000h" : "none",
      user_metadata: {
        full_name: data.fullName.trim(),
        phone: data.phone.trim(),
        company_name: data.companyName.trim(),
        tax_office: data.taxOffice.trim(),
        tax_number: data.taxNumber.trim(),
      },
    };
    if (data.newPassword && data.newPassword.trim().length > 0) {
      if (data.newPassword.trim().length < 6) {
        throw new Error("Yeni şifre en az 6 karakter olmalıdır.");
      }
      authUpdate.password = data.newPassword.trim();
    }

    const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(data.userId, authUpdate);
    if (authError) throw authError;

    const { error: profileError } = await (supabaseAdmin as any)
      .from("profiles")
      .upsert({
        id: data.userId,
        full_name: data.fullName.trim(),
        phone: data.phone.trim(),
        company_name: data.companyName.trim(),
        tax_office: data.taxOffice.trim(),
        tax_number: data.taxNumber.trim(),
        status: data.status,
        discount_rate: data.discountRate,
        admin_notes: data.adminNotes.trim(),
        updated_at: new Date().toISOString(),
      });
    if (profileError) throw profileError;

    await supabaseAdmin.from("user_roles").delete().eq("user_id", data.userId);
    const { error: roleError } = await supabaseAdmin.from("user_roles").insert({
      user_id: data.userId,
      role: data.role as any,
    });
    if (roleError) throw roleError;

    return { ok: true };
  });

const quickApproveSchema = z.object({
  userId: z.string().uuid(),
  promoteToB2B: z.boolean().default(true),
});

export const approveB2BUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => quickApproveSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);

    await supabaseAdmin.auth.admin.updateUserById(data.userId, { ban_duration: "none" });

    const { error: profileError } = await (supabaseAdmin as any)
      .from("profiles")
      .update({ status: "approved", updated_at: new Date().toISOString() })
      .eq("id", data.userId);
    if (profileError) throw profileError;

    if (data.promoteToB2B) {
      await supabaseAdmin.from("user_roles").delete().eq("user_id", data.userId);
      const { error: roleError } = await supabaseAdmin.from("user_roles").insert({
        user_id: data.userId,
        role: "b2b" as any,
      });
      if (roleError) throw roleError;
    }

    return { ok: true };
  });

const deleteUserSchema = z.object({ userId: z.string().uuid() });

export const deleteAdminUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => deleteUserSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);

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
      const { data: admins } = await supabaseAdmin.from("user_roles").select("user_id").eq("role", "admin");
      if ((admins ?? []).length <= 1) {
        throw new Error("Sistemdeki son aktif Tam Yönetici hesabını silebilirsiniz.");
      }
    }

    const { error } = await supabaseAdmin.auth.admin.deleteUser(data.userId);
    if (error) throw error;

    return { ok: true };
  });

const legacyUpsertSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  fullName: z.string().min(1),
  role: z.string(),
});

export const upsertAdminUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => legacyUpsertSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);

    const dbRole = ["super_admin", "admin"].includes(data.role)
      ? "admin"
      : ["operations", "order_manager"].includes(data.role)
        ? "order_manager"
        : ["catalog", "catalog_editor"].includes(data.role)
          ? "catalog_editor"
          : data.role === "b2b"
            ? "b2b"
            : "customer";

    const { data: existingUsers } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    const existing = existingUsers?.users.find((u) => u.email?.toLowerCase() === data.email.toLowerCase());

    let userId = existing?.id;

    if (existing) {
      const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(existing.id, {
        password: data.password,
        user_metadata: { full_name: data.fullName },
      });
      if (updateError) throw updateError;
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

    await (supabaseAdmin as any).from("profiles").upsert({
      id: userId,
      email: data.email.trim(),
      full_name: data.fullName.trim(),
      updated_at: new Date().toISOString(),
    });

    await supabaseAdmin.from("user_roles").delete().eq("user_id", userId!);
    const { error: roleError } = await supabaseAdmin.from("user_roles").insert({
      user_id: userId!,
      role: dbRole as any,
    });
    if (roleError) throw roleError;

    return { ok: true, userId };
  });
