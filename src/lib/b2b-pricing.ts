import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type B2BProfilePricing = {
  isB2B: boolean;
  status: string;
  companyName: string;
  groupName: string;
  discountRate: number;
};

export function applyB2BDiscount(price: number, discountRate: number): number {
  if (!discountRate || discountRate <= 0) return price;
  return Math.round(price * (1 - Math.min(discountRate, 100) / 100) * 100) / 100;
}

export function useB2BPricing() {
  return useQuery<B2BProfilePricing>({
    queryKey: ["store", "b2b-pricing"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data: sessionData } = await supabase.auth.getSession();
      const userId = sessionData.session?.user?.id;
      if (!userId) {
        return { isB2B: false, status: "guest", companyName: "", groupName: "", discountRate: 0 };
      }

      const [{ data: profile }, { data: effectiveRate }] = await Promise.all([
        (supabase as any)
          .from("profiles")
          .select("status, company_name, b2b_groups(name)")
          .eq("id", userId)
          .maybeSingle(),
        (supabase as any).rpc("get_effective_discount", { p_user_id: userId }),
      ]);

      const approved = profile?.status === "approved";
      const rate = approved ? Number(effectiveRate ?? 0) : 0;

      return {
        isB2B: approved && rate > 0,
        status: profile?.status ?? "approved",
        companyName: profile?.company_name ?? "",
        groupName: profile?.b2b_groups?.name ?? "",
        discountRate: rate,
      };
    },
  });
}
