import { supabase } from "@/integrations/supabase/client";
import { STAFF_ROLES, type StaffRole } from "./admin-permissions";

/** Returns database-backed staff roles; client storage is never used for authorization. */
export async function getAdminStatus() {
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user) return { user: null, isAdmin: false, hasAdminAccess: false, roles: [] as StaffRole[] };
  const checks = await Promise.all(
    STAFF_ROLES.map(async (role) => {
      const { data: allowed } = await supabase.rpc("has_role", { _user_id: user.id, _role: role });
      return allowed ? role : null;
    }),
  );
  const roles = checks.filter((role): role is StaffRole => role !== null);
  return { user, roles, isAdmin: roles.includes("admin"), hasAdminAccess: roles.length > 0 };
}
