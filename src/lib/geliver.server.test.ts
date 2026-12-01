import { describe, expect, it, vi } from "vitest";
import {
  acceptShipmentOffer,
  dispatchGeliverShipment,
  fetchOffersForShipment,
  filterOffersByCarriers,
  findOfferForCarrier,
  GELIVER_BASE_URL,
  normalizeGeliverPhone,
  resolveGeliverAddress,
  selectCheapestOffer,
  type GeliverConfig,
  type GeliverOffer,
} from "./geliver.server";

type FetchCall = { url: string; method: string; body?: unknown };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function mockFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const calls: FetchCall[] = [];
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({ url, method, body });
    return handler(url, init);
  }) as unknown as typeof fetch;
  return { fetcher, calls };
}

const shipmentWithOffers = {
  result: true,
  additionalMessage: "Success",
  data: {
    id: "shp_1",
    statusCode: "GOT_OFFERS",
    offers: {
      percentageCompleted: 100,
      list: [
        {
          id: "offer_yk",
          providerCode: "YURTICI",
          providerServiceCode: "YURTICI_STANDART",
          amount: "80",
          totalAmount: "85",
          currency: "TL",
        },
        {
          id: "offer_aras",
          providerCode: "ARAS",
          providerServiceCode: "ARAS_STANDART",
          amount: "70",
          totalAmount: "72.5",
          currency: "TL",
        },
      ],
    },
  },
};

function transactionResponse(providerCode: string, offerID: string) {
  return {
    result: true,
    message: "Success",
    data: {
      id: "tx_1",
      offerID,
      amount: "72.5",
      currency: "TL",
      shipment: {
        id: "shp_1",
        providerCode,
        barcode: "64124002705",
        trackingNumber: `${providerCode}654321`,
        labelURL: `https://labels3.geliver.io/labels/${providerCode}.pdf`,
        totalAmount: "72.5",
        currency: "TL",
        statusCode: "TRACKING_CODE_CREATED",
      },
    },
  };
}

describe("geliver.server", () => {
  const baseConfig: GeliverConfig = {
    apiToken: "glv_test_token",
    senderAddressId: "123e4567-e89b-12d3-a456-426614174000",
    strategy: "cheapest",
  };

  const recipient = {
    name: "Ali Veli",
    phone: "05321234567",
    address: "Örnek Mah. 123 Sk. No:4",
    city: "İstanbul",
    district: "Kadıköy",
    cityCode: "34",
    email: "ali@example.com",
  };

  const parcels = [{ weightKg: 1.5 }];

  it("uses the production base URL by default", () => {
    expect(GELIVER_BASE_URL).toBe("https://api.geliver.io/api/v1");
  });

  it("normalizes Turkish phone numbers to E.164 for Geliver", () => {
    expect(normalizeGeliverPhone("0532 123 45 67")).toBe("+905321234567");
    expect(normalizeGeliverPhone("0 (532) 123-45-67")).toBe("+905321234567");
    expect(normalizeGeliverPhone("5321234567")).toBe("+905321234567");
    expect(normalizeGeliverPhone("905321234567")).toBe("+905321234567");
    expect(normalizeGeliverPhone("+90 532 123 45 67")).toBe("+905321234567");
    expect(normalizeGeliverPhone("+905321234567")).toBe("+905321234567");
    expect(normalizeGeliverPhone("")).toBe("");
  });

  it("sends the normalized phone in the shipment payload", async () => {
    const { fetcher, calls } = mockFetch((url) => {
      if (url.endsWith("/shipments")) return jsonResponse(shipmentWithOffers);
      if (url.endsWith("/transactions"))
        return jsonResponse(transactionResponse("ARAS", "offer_aras"));
      return jsonResponse({ result: false, message: "unexpected" }, 404);
    });

    await dispatchGeliverShipment(baseConfig, {
      recipient: { ...recipient, phone: "0 (532) 123-45-67" },
      parcels,
      contentValue: 250,
      fetcher,
    });

    const payload = calls[0]?.body as { recipientAddress?: { phone?: string } };
    expect(payload.recipientAddress?.phone).toBe("+905321234567");
  });

  it("posts to /shipments with bearer auth and the Geliver v1 payload", async () => {
    const { fetcher, calls } = mockFetch((url) => {
      if (url.endsWith("/shipments")) return jsonResponse(shipmentWithOffers);
      if (url.endsWith("/transactions"))
        return jsonResponse(transactionResponse("ARAS", "offer_aras"));
      return jsonResponse({ result: false, message: "unexpected" }, 404);
    });

    await dispatchGeliverShipment(baseConfig, {
      recipient,
      parcels,
      contentValue: 250,
      orderReference: "SP-1001",
      fetcher,
    });

    expect(calls[0]?.url).toBe(`${GELIVER_BASE_URL}/shipments`);
    expect(calls[0]?.method).toBe("POST");
    const payload = calls[0]?.body as Record<string, unknown>;
    expect(payload).toMatchObject({
      senderAddressID: "123e4567-e89b-12d3-a456-426614174000",
      test: false,
      distanceUnit: "cm",
      massUnit: "kg",
      recipientAddress: {
        name: "Ali Veli",
        email: "ali@example.com",
        cityCode: "34",
        districtName: "Kadıköy",
        countryCode: "TR",
      },
      order: {
        sourceCode: "API",
        orderNumber: "SP-1001",
        totalAmount: 250,
        totalAmountCurrency: "TL",
      },
    });
  });

  it("sends the authorization header", async () => {
    let authHeader: string | null = null;
    const { fetcher } = mockFetch((url, init) => {
      authHeader = new Headers(init?.headers).get("authorization");
      if (url.endsWith("/shipments")) return jsonResponse(shipmentWithOffers);
      return jsonResponse(transactionResponse("ARAS", "offer_aras"));
    });

    await dispatchGeliverShipment(baseConfig, { recipient, parcels, contentValue: 250, fetcher });
    expect(authHeader).toBe("Bearer glv_test_token");
  });

  it("selects the cheapest offer and accepts it via /transactions", async () => {
    const { fetcher, calls } = mockFetch((url) => {
      if (url.endsWith("/shipments")) return jsonResponse(shipmentWithOffers);
      return jsonResponse(transactionResponse("ARAS", "offer_aras"));
    });

    const result = await dispatchGeliverShipment(baseConfig, {
      recipient,
      parcels,
      contentValue: 250,
      fetcher,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.trackingNumber).toBe("ARAS654321");
    expect(result.carrierCode).toBe("ARAS");
    expect(result.carrierName).toBe("Aras Kargo");
    expect(result.barcodeUrl).toContain("ARAS.pdf");

    const tx = calls.find((c) => c.url.endsWith("/transactions"));
    expect(tx?.body).toEqual({ offerID: "offer_aras" });
  });

  it("uses the specific carrier offer when strategy is specific", async () => {
    const { fetcher, calls } = mockFetch((url) => {
      if (url.endsWith("/shipments")) return jsonResponse(shipmentWithOffers);
      return jsonResponse(transactionResponse("YURTICI", "offer_yk"));
    });

    const result = await dispatchGeliverShipment(
      { ...baseConfig, strategy: "specific", specificCarrier: "yurtici" },
      { recipient, parcels, contentValue: 250, fetcher },
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.carrierName).toBe("Yurtiçi Kargo");
    const tx = calls.find((c) => c.url.endsWith("/transactions"));
    expect(tx?.body).toEqual({ offerID: "offer_yk" });
  });

  it("filters offers by active store carriers in cheapest strategy", async () => {
    const { fetcher, calls } = mockFetch((url) => {
      if (url.endsWith("/shipments")) return jsonResponse(shipmentWithOffers);
      return jsonResponse(transactionResponse("YURTICI", "offer_yk"));
    });

    await dispatchGeliverShipment(baseConfig, {
      recipient,
      parcels,
      contentValue: 250,
      activeCarriers: [{ code: "yurtici", name: "Yurtiçi Kargo" }],
      fetcher,
    });

    const tx = calls.find((c) => c.url.endsWith("/transactions"));
    expect(tx?.body).toEqual({ offerID: "offer_yk" });
  });

  it("returns a clear error when the specific carrier has no offer", async () => {
    const { fetcher, calls } = mockFetch(() => jsonResponse(shipmentWithOffers));

    const result = await dispatchGeliverShipment(
      { ...baseConfig, strategy: "specific", specificCarrier: "ptt" },
      { recipient, parcels, contentValue: 250, fetcher },
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("teklifi bulunamadı");
    expect(calls.some((c) => c.url.endsWith("/transactions"))).toBe(false);
  });

  it("includes the URL and response body when Geliver returns 404", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { fetcher } = mockFetch(() => new Response("404 page not found", { status: 404 }));

    const result = await dispatchGeliverShipment(baseConfig, {
      recipient,
      parcels,
      contentValue: 250,
      fetcher,
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain(`${GELIVER_BASE_URL}/shipments`);
    expect(result.error).toContain("HTTP 404");
    expect(result.error).toContain("404 page not found");
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("404 page not found"));
    errorSpy.mockRestore();
  });

  it("surfaces Geliver error codes from a result:false envelope", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { fetcher } = mockFetch(() =>
      jsonResponse({ result: false, code: "E1066", message: "Yetersiz bakiye" }),
    );

    const result = await dispatchGeliverShipment(baseConfig, {
      recipient,
      parcels,
      contentValue: 250,
      fetcher,
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("E1066");
    expect(result.error).toContain("Yetersiz bakiye");
    vi.restoreAllMocks();
  });

  it("returns an error for manual strategy", async () => {
    const result = await dispatchGeliverShipment(
      { ...baseConfig, strategy: "manual" },
      { recipient, parcels, contentValue: 250 },
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("Manuel strateji");
  });

  it("requires a cityCode before calling Geliver", async () => {
    const result = await dispatchGeliverShipment(baseConfig, {
      recipient: { ...recipient, cityCode: "" },
      parcels,
      contentValue: 250,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("cityCode");
  });

  it("rejects invalid non-UUID senderAddressId with a clear error message", async () => {
    const result = await dispatchGeliverShipment(
      { ...baseConfig, senderAddressId: "Fatih Sultan Mehmet Mahallesi No 12" },
      { recipient, parcels, contentValue: 250 },
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("Geliver Gönderici Adres ID (UUID) geçersiz");
  });

  it("fetchOffersForShipment lists offers without calling /transactions", async () => {
    const { fetcher, calls } = mockFetch((url) => {
      if (url.endsWith("/shipments")) return jsonResponse(shipmentWithOffers);
      return jsonResponse({ result: false, message: "unexpected" }, 404);
    });

    const result = await fetchOffersForShipment(baseConfig, {
      recipient,
      parcels,
      contentValue: 250,
      orderReference: "SP-1001",
      fetcher,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.offers.map((o) => o.id)).toEqual(["offer_yk", "offer_aras"]);
    expect(calls.some((c) => c.url.endsWith("/transactions"))).toBe(false);
  });

  it("fetchOffersForShipment polls until offers are ready", async () => {
    let shipmentCalls = 0;
    const { fetcher } = mockFetch((url) => {
      if (url.endsWith("/shipments") && shipmentCalls++ === 0) {
        return jsonResponse({
          result: true,
          data: { id: "shp_1", statusCode: "PENDING", offers: { percentageCompleted: 50 } },
        });
      }
      if (url.endsWith("/shipments/shp_1")) return jsonResponse(shipmentWithOffers);
      return jsonResponse({ result: false, message: "unexpected" }, 404);
    });

    const result = await fetchOffersForShipment(baseConfig, {
      recipient,
      parcels,
      contentValue: 250,
      fetcher,
      sleep: () => Promise.resolve(),
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.offers).toHaveLength(2);
  });

  it("acceptShipmentOffer buys the picked offer and returns label data", async () => {
    const { fetcher, calls } = mockFetch((url) => {
      if (url.endsWith("/transactions"))
        return jsonResponse(transactionResponse("PTT", "offer_ptt"));
      return jsonResponse({ result: false, message: "unexpected" }, 404);
    });

    const result = await acceptShipmentOffer(baseConfig, "offer_ptt", { fetcher });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.trackingNumber).toBe("PTT654321");
    expect(result.carrierName).toBe("PTT Kargo");
    expect(result.barcodeUrl).toContain("PTT.pdf");
    const tx = calls.find((c) => c.url.endsWith("/transactions"));
    expect(tx?.body).toEqual({ offerID: "offer_ptt" });
    expect(calls.some((c) => c.url.endsWith("/shipments"))).toBe(false);
  });

  it("selects the cheapest offer", () => {
    const offers: GeliverOffer[] = [
      {
        id: "a",
        providerCode: "YURTICI",
        providerServiceCode: "",
        amount: 85,
        totalAmount: 85,
        currency: "TL",
      },
      {
        id: "b",
        providerCode: "ARAS",
        providerServiceCode: "",
        amount: 72.5,
        totalAmount: 72.5,
        currency: "TL",
      },
      {
        id: "c",
        providerCode: "SURAT",
        providerServiceCode: "",
        amount: 79.9,
        totalAmount: 79.9,
        currency: "TL",
      },
    ];
    expect(selectCheapestOffer(offers)).toMatchObject({ id: "b", totalAmount: 72.5 });
  });

  it("returns null when no offers", () => {
    expect(selectCheapestOffer([])).toBeNull();
  });

  it("filters and finds offers by store carrier code", () => {
    const offers: GeliverOffer[] = [
      {
        id: "a",
        providerCode: "YURTICI",
        providerServiceCode: "",
        amount: 85,
        totalAmount: 85,
        currency: "TL",
      },
      {
        id: "b",
        providerCode: "ARAS",
        providerServiceCode: "",
        amount: 72.5,
        totalAmount: 72.5,
        currency: "TL",
      },
      {
        id: "c",
        providerCode: "PTT",
        providerServiceCode: "",
        amount: 60,
        totalAmount: 60,
        currency: "TL",
      },
    ];
    expect(
      filterOffersByCarriers(offers, [{ code: "yurtici" }, { code: "aras" }]).map((o) => o.id),
    ).toEqual(["a", "b"]);
    expect(findOfferForCarrier(offers, "ptt")?.id).toBe("c");
    expect(findOfferForCarrier(offers, "mng_dhl")).toBeNull();
  });

  it("resolves Turkish province plate codes from free-text city values", () => {
    expect(resolveGeliverAddress("Kadıköy / İstanbul", "Örnek Mah.")).toEqual({
      cityCode: "34",
      cityName: "İstanbul",
      districtName: "Kadıköy",
    });
    expect(resolveGeliverAddress("İzmir", "Alsancak Mah.\nKonak\nİzmir")).toMatchObject({
      cityCode: "35",
      cityName: "İzmir",
      districtName: "Konak",
    });
    expect(resolveGeliverAddress("Bilinmeyen", "")).toBeNull();
  });

  it("falls back to province match when only a metropolitan district is given", () => {
    expect(resolveGeliverAddress("Ümraniye", "")).toEqual({
      cityCode: "34",
      cityName: "İstanbul",
      districtName: "Ümraniye",
    });
    expect(resolveGeliverAddress("Çankaya", "")).toMatchObject({
      cityCode: "06",
      cityName: "Ankara",
      districtName: "Çankaya",
    });
    expect(resolveGeliverAddress("Konak", "")).toMatchObject({
      cityCode: "35",
      cityName: "İzmir",
      districtName: "Konak",
    });
  });

  it("normalizes district spelling to the official list in 'district / city' format", () => {
    expect(resolveGeliverAddress("umraniye / istanbul", "")).toEqual({
      cityCode: "34",
      cityName: "İstanbul",
      districtName: "Ümraniye",
    });
  });
});
