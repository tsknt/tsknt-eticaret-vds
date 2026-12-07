import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const dbRoleEnum = z.enum(["admin", "order_manager", "catalog_editor", "b2b", "customer"]);
const statusEnum = z.enum(["pending", "approved", "suspended"]);

export type B2BGroupItem = {
  id: string;
  name: string;
  discountRate: number;
  description: string;
  isActive: boolean;
  sortOrder: number;
  memberCount: number;
  createdAt: string;
};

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
  b2bGroupId: string | null;
  b2bGroupName: string;
  groupDiscountRate: number;
  discountRate: number;
  effectiveDiscountRate: number;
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

export const listB2BGroups = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const [{ data: groupsData, error: groupsError }, { data: profilesData, error: profilesError }] =
      await Promise.all([
        (supabaseAdmin as any)
          .from("b2b_groups")
          .select("id, name, discount_rate, description, is_active, sort_order, created_at")
          .order("sort_order", { ascending: true })
          .order("created_at", { ascending: true }),
        (supabaseAdmin as any).from("profiles").select("b2b_group_id"),
      ]);
    if (groupsError) throw groupsError;
    if (profilesError) throw profilesError;

    const counts = new Map<string, number>();
    for (const p of profilesData ?? []) {
      if (p.b2b_group_id) counts.set(p.b2b_group_id, (counts.get(p.b2b_group_id) ?? 0) + 1);
    }

    return (groupsData ?? []).map(
      (g: any): B2BGroupItem => ({
        id: g.id,
        name: g.name,
        discountRate: Number(g.discount_rate ?? 0),
        description: g.description ?? "",
        isActive: Boolean(g.is_active),
        sortOrder: Number(g.sort_order ?? 0),
        memberCount: counts.get(g.id) ?? 0,
        createdAt: g.created_at,
      }),
    );
  });

const upsertB2BGroupSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(1, "Grup adı zorunludur"),
  discountRate: z.coerce.number().min(0).max(100),
  description: z.string().optional().default(""),
  isActive: z.boolean().default(true),
  sortOrder: z.coerce.number().int().default(0),
});

export const upsertB2BGroup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => upsertB2BGroupSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const payload = {
      name: data.name.trim(),
      discount_rate: data.discountRate,
      description: data.description.trim() || null,
      is_active: data.isActive,
      sort_order: data.sortOrder,
    };
    const res = data.id
      ? await (supabaseAdmin as any).from("b2b_groups").update(payload).eq("id", data.id)
      : await (supabaseAdmin as any).from("b2b_groups").insert(payload);
    if (res.error) throw new Error(res.error.message?.includes("duplicate") ? "Bu isimde bir grup zaten var." : res.error.message);
    return { ok: true };
  });

export const deleteB2BGroup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { error } = await (supabaseAdmin as any).from("b2b_groups").delete().eq("id", data.id);
    if (error) throw error;
    return { ok: true };
  });

export const listAdminUsers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { data: authUsersList, error: authError } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (authError) throw authError;

    const [{ data: rolesData, error: rolesError }, { data: profilesData, error: profilesError }, { data: groupsData }] =
      await Promise.all([
        supabaseAdmin.from("user_roles").select("user_id, role"),
        (supabaseAdmin as any).from("profiles").select("id, full_name, phone, company_name, tax_office, tax_number, status, discount_rate, b2b_group_id, admin_notes"),
        (supabaseAdmin as any).from("b2b_groups").select("id, name, discount_rate, is_active"),
      ]);
    if (rolesError) throw rolesError;
    if (profilesError) throw profilesError;

    const rolesMap = new Map<string, string>();
    for (const r of rolesData ?? []) {
      const current = rolesMap.get(r.user_id);
      if (!current || ROLE_PRIORITY.indexOf(r.role) < ROLE_PRIORITY.indexOf(current)) rolesMap.set(r.user_id, r.role);
    }
    const groupsMap = new Map<string, any>((groupsData ?? []).map((g: any) => [g.id, g]));
    const profilesMap = new Map<string, any>((profilesData ?? []).map((p: any) => [p.id, p]));

    return authUsersList.users
      .map((u): ManagedUserItem => {
        const profile = profilesMap.get(u.id) ?? {};
        const metadata = (u.user_metadata ?? {}) as Record<string, any>;
        const isActive = !u.banned_until || new Date(u.banned_until) < new Date();
        const rawStatus = profile.status ?? (isActive ? "approved" : "suspended");
        const group = profile.b2b_group_id ? groupsMap.get(profile.b2b_group_id) : null;
        const groupDiscountRate = group && group.is_active ? Number(group.discount_rate ?? 0) : 0;
        const customDiscountRate = Number(profile.discount_rate ?? 0);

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
          b2bGroupId: profile.b2b_group_id ?? null,
          b2bGroupName: group?.name ?? "",
          groupDiscountRate,
          discountRate: customDiscountRate,
          effectiveDiscountRate: customDiscountRate > 0 ? customDiscountRate : groupDiscountRate,
          adminNotes: profile.admin_notes ?? "",
          isActive,
          lastSignInAt: u.last_sign_in_at ?? null,
          createdAt: u.created_at,
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  });

const createUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  fullName: z.string().min(1),
  phone: z.string().optional().default(""),
  companyName: z.string().optional().default(""),
  taxOffice: z.string().optional().default(""),
  taxNumber: z.string().optional().default(""),
  role: dbRoleEnum,
  status: statusEnum.default("approved"),
  b2bGroupId: z.string().uuid().nullable().optional().default(null),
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
      user_metadata: { full_name: data.fullName.trim(), phone: data.phone.trim(), company_name: data.companyName.trim(), tax_office: data.taxOffice.trim(), tax_number: data.taxNumber.trim() },
    });
    if (createError) throw createError;
    if (!created.user) throw new Error("Kullanıcı oluşturulamadı");

    const { error: profileError } = await (supabaseAdmin as any).from("profiles").upsert({
      id: created.user.id,
      email: data.email.trim(),
      full_name: data.fullName.trim(),
      phone: data.phone.trim(),
      company_name: data.companyName.trim(),
      tax_office: data.taxOffice.trim(),
      tax_number: data.taxNumber.trim(),
      status: data.status,
      b2b_group_id: data.b2bGroupId || null,
      discount_rate: data.discountRate,
      admin_notes: data.adminNotes.trim(),
      updated_at: new Date().toISOString(),
    });
    if (profileError) throw profileError;

    await supabaseAdmin.from("user_roles").delete().eq("user_id", created.user.id);
    const { error: roleError } = await supabaseAdmin.from("user_roles").insert({ user_id: created.user.id, role: data.role as any });
    if (roleError) throw roleError;
    return { ok: true, userId: created.user.id };
  });

const updateUserDetailsSchema = z.object({
  userId: z.string().uuid(),
  fullName: z.string().min(1),
  phone: z.string().optional().default(""),
  companyName: z.string().optional().default(""),
  taxOffice: z.string().optional().default(""),
  taxNumber: z.string().optional().default(""),
  role: dbRoleEnum,
  status: statusEnum,
  b2bGroupId: z.string().uuid().nullable().optional().default(null),
  discountRate: z.coerce.number().min(0).max(100).default(0),
  adminNotes: z.string().optional().default(""),
  newPassword: z.string().optional().default(""),
});

export const updateAdminUserDetails = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => updateUserDetailsSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    if (data.userId === context.userId && data.status === "suspended") throw new Error("Kendi hesabınızı askıya alamazsınız.");

    const authUpdate: Record<string, any> = {
      ban_duration: data.status === "suspended" ? "876000h" : "none",
      user_metadata: { full_name: data.fullName.trim(), phone: data.phone.trim(), company_name: data.companyName.trim(), tax_office: data.taxOffice.trim(), tax_number: data.taxNumber.trim() },
    };
    if (data.newPassword?.trim()) authUpdate.password = data.newPassword.trim();

    const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(data.userId, authUpdate);
    if (authError) throw authError;

    const { error: profileError } = await (supabaseAdmin as any).from("profiles").upsert({
      id: data.userId,
      full_name: data.fullName.trim(),
      phone: data.phone.trim(),
      company_name: data.companyName.trim(),
      tax_office: data.taxOffice.trim(),
      tax_number: data.taxNumber.trim(),
      status: data.status,
      b2b_group_id: data.b2bGroupId || null,
      discount_rate: data.discountRate,
      admin_notes: data.adminNotes.trim(),
      updated_at: new Date().toISOString(),
    });
    if (profileError) throw profileError;

    await supabaseAdmin.from("user_roles").delete().eq("user_id", data.userId);
    const { error: roleError } = await supabaseAdmin.from("user_roles").insert({ user_id: data.userId, role: data.role as any });
    if (roleError) throw roleError;
    return { ok: true };
  });

export const approveB2BUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ userId: z.string().uuid(), promoteToB2B: z.boolean().default(true), b2bGroupId: z.string().uuid().nullable().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    await supabaseAdmin.auth.admin.updateUserById(data.userId, { ban_duration: "none" });
    const patch: Record<string, any> = { status: "approved", updated_at: new Date().toISOString() };
    if (data.b2bGroupId !== undefined) patch.b2b_group_id = data.b2bGroupId;
    const { error } = await (supabaseAdmin as any).from("profiles").update(patch).eq("id", data.userId);
    if (error) throw error;
    if (data.promoteToB2B) {
      await supabaseAdmin.from("user_roles").delete().eq("user_id", data.userId);
      await supabaseAdmin.from("user_roles").insert({ user_id: data.userId, role: "b2b" as any });
    }
    return { ok: true };
  });

export const deleteAdminUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ userId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    if (data.userId === context.userId) throw new Error("Kendi hesabınızı silemezsiniz.");
    const { error } = await supabaseAdmin.auth.admin.deleteUser(data.userId);
    if (error) throw error;
    return { ok: true };
  });

export const upsertAdminUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ email: z.string().email(), password: z.string().min(6), fullName: z.string().min(1), role: z.string() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const dbRole = ["super_admin", "admin"].includes(data.role) ? "admin" : ["operations", "order_manager"].includes(data.role) ? "order_manager" : ["catalog", "catalog_editor"].includes(data.role) ? "catalog_editor" : data.role === "b2b" ? "b2b" : "customer";
    const { data: existingUsers } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    const existing = existingUsers?.users.find((u) => u.email?.toLowerCase() === data.email.toLowerCase());
    let userId = existing?.id;
    if (existing) {
      await supabaseAdmin.auth.admin.updateUserById(existing.id, { password: data.password, user_metadata: { full_name: data.fullName } });
    } else {
      const { data: created, error } = await supabaseAdmin.auth.admin.createUser({ email: data.email, password: data.password, email_confirm: true, user_metadata: { full_name: data.fullName } });
      if (error || !created.user) throw error ?? new Error("Kullanıcı oluşturulamadı");
      userId = created.user.id;
    }
    await (supabaseAdmin as any).from("profiles").upsert({ id: userId, email: data.email.trim(), full_name: data.fullName.trim(), updated_at: new Date().toISOString() });
    await supabaseAdmin.from("user_roles").delete().eq("user_id", userId!);
    await supabaseAdmin.from("user_roles").insert({ user_id: userId!, role: dbRole as any });
    return { ok: true, userId };
  });
