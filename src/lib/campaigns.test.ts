import { describe, expect, it } from "vitest";
import type { CartLine } from "./cart-math";
import {
  bestCampaign,
  campaignDiscount,
  campaignDiscountLabel,
  combineCampaignAndCoupon,
  giftCampaignApplies,
  isCampaignActive,
  sequentialCampaignGroup,
  type CampaignRule,
} from "./campaigns";

const line: CartLine = {
  variantId: "v1",
  productId: "p1",
  slug: "s",
  title: "Ürün",
  image: null,
  colorName: null,
  size: null,
  price: 100,
  quantity: 3,
  maxStock: 10,
  categoryId: "cat-1",
  brand: "Marka A",
};
const campaign: CampaignRule = {
  id: "c1",
  name: "3 Al 2 Öde",
  campaign_type: "buy_x_get_y",
  min_quantity: 3,
  pay_quantity: 2,
  min_cart_amount: null,
  discount_percent: null,
  target_category_id: null,
  coupon_combination: "best",
  campaign_combination: "best",
  is_active: true,
  starts_at: null,
  ends_at: null,
};

describe("automatic cart campaigns", () => {
  it("makes the cheapest unit free for each 3 Al 2 Öde group", () => {
    expect(
      campaignDiscount([line, { ...line, variantId: "v2", price: 80, quantity: 1 }], campaign),
    ).toBe(80);
    expect(campaignDiscount([{ ...line, quantity: 2 }], campaign)).toBe(0);
  });

  it("limits a targeted campaign to its category", () => {
    expect(campaignDiscount([line], { ...campaign, target_category_id: "other" })).toBe(0);
    expect(campaignDiscount([line], { ...campaign, target_category_id: "cat-1" })).toBe(100);
  });

  it("applies a 1500 TL threshold discount only when the whole cart qualifies", () => {
    const threshold: CampaignRule = {
      ...campaign,
      id: "c2",
      campaign_type: "cart_threshold_discount",
      min_quantity: null,
      pay_quantity: null,
      min_cart_amount: 1500,
      discount_percent: 15,
    };
    expect(campaignDiscount([{ ...line, price: 500, quantity: 3 }], threshold)).toBe(225);
    expect(campaignDiscount([{ ...line, price: 499, quantity: 3 }], threshold)).toBe(0);
  });

  it("chooses the most advantageous active campaign", () => {
    const threshold: CampaignRule = {
      ...campaign,
      id: "c2",
      campaign_type: "cart_threshold_discount",
      min_cart_amount: 100,
      discount_percent: 15,
    };
    expect(bestCampaign([line], [campaign, threshold])?.campaign.id).toBe("c1");
  });

  it("combines only campaigns marked sequential and keeps the last coupon preference", () => {
    const first = {
      ...campaign,
      campaign_combination: "stack" as const,
      coupon_combination: "best" as const,
    };
    const second = {
      ...campaign,
      id: "c2",
      name: "Sıralı ek indirim",
      campaign_combination: "stack" as const,
      coupon_combination: "stack" as const,
    };
    const group = sequentialCampaignGroup([line], [first, second]);
    expect(group?.discount).toBe(200);
    expect(group?.couponCombination).toBe("stack");
    expect(bestCampaign([line], [first])).toBeNull();
  });

  it("uses the per-campaign coupon preference, defaulting to the better single discount", () => {
    expect(
      combineCampaignAndCoupon({
        campaignDiscount: 100,
        couponOnSubtotal: 120,
        couponAfterCampaign: 90,
        mode: "best",
      }),
    ).toEqual({ campaignDiscount: 0, couponDiscount: 120 });
    expect(
      combineCampaignAndCoupon({
        campaignDiscount: 100,
        couponOnSubtotal: 120,
        couponAfterCampaign: 90,
        mode: "stack",
      }),
    ).toEqual({ campaignDiscount: 100, couponDiscount: 90 });
  });
});

describe("advanced campaign rules", () => {
  it("applies a payment-method discount only when the selected method matches", () => {
    const payment: CampaignRule = {
      ...campaign,
      id: "pay",
      campaign_type: "payment_method",
      min_quantity: null,
      pay_quantity: null,
      min_cart_amount: null,
      discount_percent: 5,
      payment_method: "transfer",
    };
    expect(campaignDiscount([line], payment, "transfer")).toBe(15);
    expect(campaignDiscount([line], payment, "card")).toBe(0);
    expect(campaignDiscount([line], payment)).toBe(0);

    const fixed: CampaignRule = { ...payment, discount_percent: null, discount_amount: 40 };
    expect(campaignDiscount([line], fixed, "transfer")).toBe(40);
    expect(campaignDiscount([{ ...line, price: 10, quantity: 1 }], fixed, "transfer")).toBe(10);
  });

  it("picks the matching quantity tier and ignores quantities below the first step", () => {
    const tiered: CampaignRule = {
      ...campaign,
      id: "tier",
      campaign_type: "tiered_quantity",
      min_quantity: null,
      pay_quantity: null,
      discount_percent: null,
      tiers: [
        { min_quantity: 3, max_quantity: 9, discount_percent: 10 },
        { min_quantity: 10, max_quantity: null, discount_percent: 18 },
      ],
    };
    expect(campaignDiscount([{ ...line, quantity: 2 }], tiered)).toBe(0);
    expect(campaignDiscount([{ ...line, quantity: 3 }], tiered)).toBe(30);
    expect(campaignDiscount([{ ...line, quantity: 9 }], tiered)).toBe(90);
    expect(campaignDiscount([{ ...line, quantity: 10 }], tiered)).toBe(180);
    expect(
      campaignDiscount(
        [
          { ...line, quantity: 10 },
          { ...line, variantId: "v2", price: 50, quantity: 2 },
        ],
        tiered,
      ),
    ).toBe(198);
  });

  it("applies scheduled category/brand discounts only inside the date window", () => {
    const scheduled: CampaignRule = {
      ...campaign,
      id: "sched",
      campaign_type: "scheduled_percent",
      min_quantity: null,
      pay_quantity: null,
      min_cart_amount: null,
      discount_percent: 20,
      target_category_id: "cat-1",
      target_brand: "Marka A",
      starts_at: "2026-01-01T00:00:00Z",
      ends_at: "2026-02-01T00:00:00Z",
    };
    expect(isCampaignActive(scheduled, new Date("2026-01-15T12:00:00Z"))).toBe(true);
    expect(campaignDiscount([line], scheduled)).toBe(60);
    expect(campaignDiscount([{ ...line, brand: "Başka Marka" }], scheduled)).toBe(0);
    expect(campaignDiscount([{ ...line, categoryId: "cat-2" }], scheduled)).toBe(0);
    expect(isCampaignActive(scheduled, new Date("2026-03-01T00:00:00Z"))).toBe(false);
    expect(bestCampaign([line], [scheduled], new Date("2026-03-01T00:00:00Z"))).toBeNull();
  });

  it("triggers gift campaigns by cart threshold or target product", () => {
    const gift: CampaignRule = {
      ...campaign,
      id: "gift",
      campaign_type: "gift_product",
      min_quantity: null,
      pay_quantity: null,
      discount_percent: null,
      min_cart_amount: 250,
      gift_trigger: "cart_threshold",
      gift_product_id: "gift-1",
    };
    expect(giftCampaignApplies([line], gift)).toBe(true);
    expect(giftCampaignApplies([{ ...line, price: 50, quantity: 1 }], gift)).toBe(false);

    const targeted: CampaignRule = {
      ...gift,
      gift_trigger: "target_product",
      min_cart_amount: null,
      target_product_id: "p1",
    };
    expect(giftCampaignApplies([line], targeted)).toBe(true);
    expect(giftCampaignApplies([{ ...line, productId: "p2" }], targeted)).toBe(false);
  });

  it("labels discount rows by campaign type", () => {
    expect(campaignDiscountLabel(["payment_method"])).toBe("Ödeme yöntemi indirimi");
    expect(campaignDiscountLabel(["tiered_quantity"])).toBe("Kademeli adet indirimi");
    expect(campaignDiscountLabel(["scheduled_percent"])).toBe("Süreli indirim");
    expect(campaignDiscountLabel(["buy_x_get_y"])).toBe("Kampanya");
  });
});
