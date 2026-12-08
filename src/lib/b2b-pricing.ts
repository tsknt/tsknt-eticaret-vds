import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useStoreSettings } from "@/lib/store-data";
import {
  normalizeCorporatePricing,
  type CustomerGroup,
  type CustomerProductPrice,
} from "@/lib/pricing";

export type B2BProfilePricing = {
  isB2B: boolean;
  status: string;
  companyName: string;
  groupName: string;
  discountRate: number;
  userId?: string | null;
  email?: string | null;
  customerGroup?: CustomerGroup | null;
  productPrices?: CustomerProductPrice[];
};

export function applyB2BDiscount(price: number, discountRate: number): number {
  if (!discountRate || discountRate <= 0) return price;
  return Math.round(price * (1 - Math.min(discountRate, 100) / 100) * 100) / 100;
}

export function findSpecialProductPrice(
  b2b: B2BProfilePricing | undefined,
  productId: string,
): number | null {
  if (!b2b?.productPrices?.length) return null;
  const userMatch = b2b.productPrices.find(
    (p) => p.productId === productId && p.targetType === "user",
  );
  if (userMatch) return userMatch.specialPrice;
  const groupMatch = b2b.productPrices.find(
    (p) => p.productId === productId && p.targetType === "group",
  );
  return groupMatch ? groupMatch.specialPrice : null;
}

export function useB2BPricing() {
  const { data: settings } = useStoreSettings();
  const rawCorporate = (settings?.homepage_config as Record<string, unknown> | null | undefined)?.[
    "corporate_pricing"
  ];
  const corporate = normalizeCorporatePricing(rawCorporate);

  return useQuery<B2BProfilePricing>({
    queryKey: ["store", "b2b-pricing", corporate],
    staleTime: 60_000,
    queryFn: async () => {
      const { data: sessionData } = await supabase.auth.getSession();
      const user = sessionData.session?.user;
      const userId = user?.id ?? null;
      const userEmail = user?.email?.trim().toLowerCase() ?? null;
      if (!userId) {
        return {
          isB2B: false,
          status: "guest",
          companyName: "",
          groupName: "",
          discountRate: 0,
          userId: null,
          email: null,
          customerGroup: null,
          productPrices: [],
        };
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
      const dbRate = approved ? Number(effectiveRate ?? 0) : 0;

      const assignment = corporate.assignments.find(
        (a) =>
          (a.userId && a.userId === userId) ||
          (userEmail && a.email && a.email === userEmail),
      );
      const assignedGroup = assignment
        ? corporate.groups.find((g) => g.id === assignment.groupId) ?? null
        : null;

      const effectiveGroup: CustomerGroup | null = assignedGroup
        ? assignedGroup
        : dbRate > 0
          ? {
              id: "b2b-db-group",
              name: profile?.b2b_groups?.name ?? "B2B Cari",
              discountPercent: dbRate,
              description: "",
            }
          : null;

      const discountRate = Math.max(dbRate, assignedGroup?.discountPercent ?? 0);

      const matchingProductPrices = corporate.productPrices.filter((p) => {
        if (p.targetType === "user") {
          return (
            (p.targetId && p.targetId === userId) ||
            (userEmail && (p.email === userEmail || p.targetId.toLowerCase() === userEmail))
          );
        }
        return Boolean(assignedGroup && p.targetId === assignedGroup.id);
      });

      return {
        isB2B: (approved && discountRate > 0) || Boolean(assignedGroup) || matchingProductPrices.length > 0,
        status: profile?.status ?? "approved",
        companyName: profile?.company_name ?? "",
        groupName: assignedGroup?.name ?? profile?.b2b_groups?.name ?? "",
        discountRate,
        userId,
        email: userEmail,
        customerGroup: effectiveGroup,
        productPrices: matchingProductPrices,
      };
    },
  });
}
