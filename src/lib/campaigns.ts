import type { CartLine } from "./cart-math";

export type CouponCombination = "best" | "stack";
export type CampaignType =
  | "buy_x_get_y"
  | "cart_threshold_discount"
  | "tiered_quantity"
  | "payment_method"
  | "scheduled_percent"
  | "gift_product";
export type GiftTrigger = "cart_threshold" | "target_product";
export type CampaignTier = {
  min_quantity: number;
  max_quantity: number | null;
  discount_percent: number;
};

export type CampaignRule = {
  id: string;
  name: string;
  campaign_type: CampaignType;
  min_quantity: number | null;
  pay_quantity: number | null;
  min_cart_amount: number | null;
  discount_percent: number | null;
  discount_amount?: number | null;
  payment_method?: string | null;
  target_category_id: string | null;
  target_product_id?: string | null;
  target_brand?: string | null;
  gift_product_id?: string | null;
  gift_trigger?: GiftTrigger | null;
  tiers?: CampaignTier[];
  coupon_combination: CouponCombination;
  campaign_combination: CouponCombination;
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
};

const money = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const cartSubtotal = (lines: CartLine[]) =>
  lines.reduce((sum, line) => sum + line.price * line.quantity, 0);

const normalize = (value: string | null | undefined) => (value ?? "").trim().toLowerCase();
const matchesTarget = (line: CartLine, campaign: CampaignRule) =>
  (!campaign.target_category_id || line.categoryId === campaign.target_category_id) &&
  (!campaign.target_product_id || line.productId === campaign.target_product_id) &&
  (!campaign.target_brand || normalize(line.brand) === normalize(campaign.target_brand));
const eligible = (lines: CartLine[], campaign: CampaignRule) =>
  lines.filter((line) => matchesTarget(line, campaign));

const tierFor = (campaign: CampaignRule, quantity: number) =>
  (campaign.tiers ?? [])
    .filter(
      (tier) =>
        quantity >= tier.min_quantity &&
        (tier.max_quantity == null || quantity <= tier.max_quantity),
    )
    .sort((a, b) => b.min_quantity - a.min_quantity)[0] ?? null;

/** Mirrors the database date window so the browser preview matches checkout. */
export function isCampaignActive(campaign: CampaignRule, now = new Date()) {
  return (
    campaign.is_active &&
    (!campaign.starts_at || new Date(campaign.starts_at) <= now) &&
    (!campaign.ends_at || new Date(campaign.ends_at) > now)
  );
}

/** Browser mirror of the database campaign rule; order placement always recalculates in the database. */
export function campaignDiscount(
  lines: CartLine[],
  campaign: CampaignRule,
  paymentMethod: string | null = null,
): number {
  const matching = eligible(lines, campaign);
  const subtotal = cartSubtotal(lines);
  const eligibleSubtotal = cartSubtotal(matching);
  const percentOf = (percent: number) =>
    money(Math.min(subtotal, (eligibleSubtotal * Math.min(100, percent)) / 100));

  switch (campaign.campaign_type) {
    case "buy_x_get_y": {
      const x = campaign.min_quantity ?? 0;
      const pay = campaign.pay_quantity ?? 0;
      const quantity = matching.reduce((sum, line) => sum + line.quantity, 0);
      if (x < 2 || pay < 0 || pay >= x) return 0;
      const freeUnits = Math.floor(quantity / x) * (x - pay);
      const prices = matching
        .flatMap((line) => Array.from({ length: line.quantity }, () => line.price))
        .sort((a, b) => a - b);
      return money(prices.slice(0, freeUnits).reduce((sum, price) => sum + price, 0));
    }
    case "cart_threshold_discount": {
      if (subtotal < Number(campaign.min_cart_amount ?? 0)) return 0;
      return percentOf(Number(campaign.discount_percent ?? 0));
    }
    case "scheduled_percent": {
      return percentOf(Number(campaign.discount_percent ?? 0));
    }
    case "tiered_quantity": {
      const quantity = matching.reduce((sum, line) => sum + line.quantity, 0);
      const tier = tierFor(campaign, quantity);
      return tier ? percentOf(tier.discount_percent) : 0;
    }
    case "payment_method": {
      if (!paymentMethod || paymentMethod !== campaign.payment_method) return 0;
      if (campaign.discount_amount != null)
        return money(Math.min(subtotal, eligibleSubtotal, campaign.discount_amount));
      return percentOf(Number(campaign.discount_percent ?? 0));
    }
    default:
      return 0;
  }
}

/** Gift campaigns add a 0 TL line item instead of a price discount. */
export function giftCampaignApplies(
  lines: CartLine[],
  campaign: CampaignRule,
  now = new Date(),
): boolean {
  if (
    campaign.campaign_type !== "gift_product" ||
    !isCampaignActive(campaign, now) ||
    !campaign.gift_trigger
  )
    return false;
  if (campaign.gift_trigger === "cart_threshold")
    return cartSubtotal(lines) >= Number(campaign.min_cart_amount ?? 0);
  return lines.some((line) => line.productId === campaign.target_product_id);
}

export function bestCampaign(
  lines: CartLine[],
  campaigns: CampaignRule[],
  now = new Date(),
  paymentMethod: string | null = null,
) {
  return (
    campaigns
      .filter(
        (campaign) => campaign.campaign_combination === "best" && isCampaignActive(campaign, now),
      )
      .map((campaign) => ({ campaign, discount: campaignDiscount(lines, campaign, paymentMethod) }))
      .filter((result) => result.discount > 0)
      .sort((a, b) => b.discount - a.discount)[0] ?? null
  );
}

/** Sequential campaigns combine in creation order; the last one's coupon preference belongs to the group. */
export function sequentialCampaignGroup(
  lines: CartLine[],
  campaigns: CampaignRule[],
  now = new Date(),
  paymentMethod: string | null = null,
) {
  const applicable = campaigns
    .filter(
      (campaign) => campaign.campaign_combination === "stack" && isCampaignActive(campaign, now),
    )
    .map((campaign) => ({ campaign, discount: campaignDiscount(lines, campaign, paymentMethod) }))
    .filter((result) => result.discount > 0);
  if (!applicable.length) return null;
  return {
    name: applicable.map((result) => result.campaign.name).join(" + "),
    discount: Math.min(
      cartSubtotal(lines),
      applicable.reduce((sum, result) => sum + result.discount, 0),
    ),
    couponCombination: applicable.at(-1)!.campaign.coupon_combination,
  };
}

export function combineCampaignAndCoupon(input: {
  campaignDiscount: number;
  couponOnSubtotal: number;
  couponAfterCampaign: number;
  mode: CouponCombination;
}) {
  if (input.mode === "stack") {
    const coupon = Math.max(0, input.couponAfterCampaign);
    return { campaignDiscount: Math.max(0, input.campaignDiscount), couponDiscount: coupon };
  }
  return input.campaignDiscount > input.couponOnSubtotal
    ? { campaignDiscount: input.campaignDiscount, couponDiscount: 0 }
    : { campaignDiscount: 0, couponDiscount: input.couponOnSubtotal };
}

/** Human label for the cart/checkout discount row, based on the campaign type returned by the database. */
export function campaignDiscountLabel(campaignTypes: readonly string[]) {
  if (campaignTypes.includes("payment_method")) return "Ödeme yöntemi indirimi";
  if (campaignTypes.includes("tiered_quantity")) return "Kademeli adet indirimi";
  if (campaignTypes.includes("scheduled_percent")) return "Süreli indirim";
  return "Kampanya";
}
