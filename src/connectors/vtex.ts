import { computeUnitPrice, parsePackage } from "../normalizer.ts";
import type {
  BasketItem,
  CepInfo,
  MatchedBasketItem,
  ProductOffer,
  ShippingOption,
  ShippingQuote,
  StoreRegion,
} from "../types.ts";
import type { RetailerConnector } from "./base.ts";

const DEFAULT_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
  Accept: "application/json",
};

interface VtexRegionResponse {
  id: string;
  sellers: Array<{ id: string; name?: string }>;
}

interface VtexSearchResponse {
  products?: Array<{
    productName: string;
    brand?: string;
    link?: string;
    items?: Array<{
      itemId: string;
      name?: string;
      ean?: string;
      images?: Array<{ imageUrl?: string }>;
      sellers?: Array<{
        sellerId: string;
        commertialOffer?: {
          Price?: number;
          ListPrice?: number;
          AvailableQuantity?: number;
          Teasers?: Array<{ name?: string }>;
        };
      }>;
    }>;
  }>;
}

interface VtexSimulationResponse {
  totals?: Array<{ id: string; name: string; value: number }>;
  messages?: Array<{ text?: string; code?: string }>;
  logisticsInfo?: Array<{
    slas?: Array<{
      id: string;
      name: string;
      price: number;
      shippingEstimate?: string;
      deliveryChannel?: string;
    }>;
  }>;
}

export interface VtexConnectorConfig {
  slug: string;
  name: string;
  baseUrl: string;
  supportedStates?: string[];
}

export class VtexConnector implements RetailerConnector {
  readonly slug: string;
  readonly name: string;
  readonly platform = "vtex" as const;
  readonly supportedStates?: string[];
  private readonly baseUrl: string;

  constructor(config: VtexConnectorConfig) {
    this.slug = config.slug;
    this.name = config.name;
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    this.supportedStates = config.supportedStates;
  }

  async resolveRegion(cepInfo: CepInfo): Promise<StoreRegion> {
    const url = `${this.baseUrl}/api/checkout/pub/regions?country=BRA&postalCode=${cepInfo.cep}`;
    try {
      const res = await fetch(url, {
        headers: DEFAULT_HEADERS,
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) {
        return {
          retailerSlug: this.slug,
          retailerName: this.name,
          platform: "vtex",
          cep: cepInfo.cep,
          available: false,
          reason: `HTTP ${res.status} ao consultar região`,
        };
      }
      const data = (await res.json()) as VtexRegionResponse[];
      if (!Array.isArray(data) || data.length === 0 || !data[0].sellers?.length) {
        return {
          retailerSlug: this.slug,
          retailerName: this.name,
          platform: "vtex",
          cep: cepInfo.cep,
          available: false,
          reason: "Sem loja/seller atendendo este CEP",
        };
      }
      return {
        retailerSlug: this.slug,
        retailerName: this.name,
        platform: "vtex",
        cep: cepInfo.cep,
        available: true,
        regionId: data[0].id,
        sellerId: data[0].sellers[0].id,
        sellersCount: data[0].sellers.length,
      };
    } catch (err) {
      return {
        retailerSlug: this.slug,
        retailerName: this.name,
        platform: "vtex",
        cep: cepInfo.cep,
        available: false,
        reason: err instanceof Error ? err.message : "Erro de rede",
      };
    }
  }

  async searchCandidates(region: StoreRegion, item: BasketItem): Promise<ProductOffer[]> {
    if (!region.available || !region.regionId) return [];

    const offers = await this.fetchSearch(region.regionId, item.query, 8);

    // If an exact EAN was requested and wasn't returned in the text search, do one targeted EAN lookup
    if (item.ean) {
      const cleanEan = item.ean.replace(/\D/g, "");
      const alreadyHasExact = offers.some((o) => o.ean?.replace(/\D/g, "") === cleanEan);
      if (!alreadyHasExact) {
        const eanOffers = await this.fetchSearch(region.regionId, cleanEan, 2);
        offers.push(...eanOffers);
      }
    }

    return offers;
  }

  private async fetchSearch(regionId: string, query: string, count: number): Promise<ProductOffer[]> {
    const params = new URLSearchParams({
      query,
      count: String(count),
      regionId,
    });
    const url = `${this.baseUrl}/api/io/_v/api/intelligent-search/product_search/?${params.toString()}`;
    try {
      const res = await fetch(url, {
        headers: DEFAULT_HEADERS,
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) return [];
      const data = (await res.json()) as VtexSearchResponse;
      const now = new Date().toISOString();
      const results: ProductOffer[] = [];

      for (const prod of data.products ?? []) {
        const sku = prod.items?.[0];
        if (!sku) continue;
        const seller = sku.sellers?.[0];
        const offer = seller?.commertialOffer;
        if (!seller || !offer) continue;

        const price = Number(offer.Price ?? 0);
        const listPrice = Number(offer.ListPrice ?? 0) || null;
        const available = (offer.AvailableQuantity ?? 0) > 0 && price > 0;
        const fullName = prod.productName || sku.name || "";
        const pkg = parsePackage(fullName);
        const teasers = (offer.Teasers ?? []).map((t) => t.name).filter(Boolean) as string[];
        const isPromo = (listPrice !== null && listPrice > price) || teasers.length > 0;

        results.push({
          retailerSlug: this.slug,
          retailerName: this.name,
          externalSkuId: sku.itemId,
          sellerId: seller.sellerId,
          name: fullName,
          brand: prod.brand ?? null,
          ean: sku.ean ?? null,
          price,
          listPrice,
          isPromo,
          promoLabel: teasers[0] ?? (listPrice && listPrice > price ? "Oferta" : null),
          available,
          url: prod.link ? `${this.baseUrl}${prod.link.startsWith("/") ? "" : "/"}${prod.link}` : this.baseUrl,
          imageUrl: sku.images?.[0]?.imageUrl ?? null,
          pkg,
          unitPrice: computeUnitPrice(price, pkg),
          collectedAt: now,
        });
      }

      return results;
    } catch {
      return [];
    }
  }

  async simulateShipping(region: StoreRegion, matchedItems: MatchedBasketItem[]): Promise<ShippingQuote> {
    const valid = matchedItems.filter((m) => m.offer !== null);
    if (!region.available || valid.length === 0) {
      return {
        supported: true,
        deliveryOptions: [],
        pickupOptions: [],
        cheapestDelivery: null,
        note: "Sem itens disponíveis para simular frete",
      };
    }

    const firstPass = await this.runSimulation(region.cep, valid);
    if (!firstPass) {
      return {
        supported: true,
        deliveryOptions: [],
        pickupOptions: [],
        cheapestDelivery: null,
        note: "Falha ao simular frete na loja",
      };
    }

    const parsed = this.extractShippingOptions(firstPass, valid);
    if (parsed.quote.cheapestDelivery || parsed.undeliverableIndices.length === 0) {
      return parsed.quote;
    }

    // Some items blocked delivery (e.g., 1 item unavailable for delivery at this CEP).
    // Re-simulate only the deliverable items so the user still gets the real freight cost.
    const undeliverableSet = new Set(parsed.undeliverableIndices);
    const deliverableSubset = valid.filter((_, idx) => !undeliverableSet.has(idx));
    const undeliverableNames = parsed.undeliverableIndices.map((idx) => valid[idx].offer!.name);

    if (deliverableSubset.length === 0) {
      return {
        ...parsed.quote,
        undeliverableItems: undeliverableNames,
      };
    }

    const secondPass = await this.runSimulation(region.cep, deliverableSubset);
    if (!secondPass) {
      return {
        ...parsed.quote,
        undeliverableItems: undeliverableNames,
      };
    }

    const retried = this.extractShippingOptions(secondPass, deliverableSubset);
    return {
      ...retried.quote,
      undeliverableItems: undeliverableNames,
      note:
        undeliverableNames.length === 1
          ? `1 item sem entrega para este CEP (${undeliverableNames[0]}); frete simulado para os demais ${deliverableSubset.length} itens`
          : `${undeliverableNames.length} itens sem entrega para este CEP; frete simulado para os demais ${deliverableSubset.length} itens`,
    };
  }

  private async runSimulation(
    cep: string,
    items: MatchedBasketItem[],
  ): Promise<VtexSimulationResponse | null> {
    const payload = {
      items: items.map((m) => ({
        id: m.offer!.externalSkuId,
        quantity: m.item.quantity,
        seller: m.offer!.sellerId,
      })),
      postalCode: cep,
      country: "BRA",
    };

    try {
      const res = await fetch(`${this.baseUrl}/api/checkout/pub/orderForms/simulation`, {
        method: "POST",
        headers: {
          ...DEFAULT_HEADERS,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) return null;
      return (await res.json()) as VtexSimulationResponse;
    } catch {
      return null;
    }
  }

  private extractShippingOptions(
    data: VtexSimulationResponse,
    items: MatchedBasketItem[],
  ): { quote: ShippingQuote; undeliverableIndices: number[] } {
    const slaTotals = new Map<
      string,
      { name: string; priceCents: number; estimate: string; isPickup: boolean; itemCount: number }
    >();
    const undeliverableIndices: number[] = [];

    const logList = data.logisticsInfo ?? [];
    for (let idx = 0; idx < logList.length; idx++) {
      const info = logList[idx];
      const slas = info.slas ?? [];
      let hasDeliverySla = false;

      for (const sla of slas) {
        const isPickup = sla.deliveryChannel === "pickup-in-point" || /retira/i.test(sla.name);
        if (!isPickup) hasDeliverySla = true;
        const key = `${isPickup ? "pickup" : "delivery"}:${sla.id}`;
        const existing = slaTotals.get(key);
        if (existing) {
          existing.priceCents += Math.round(sla.price);
          existing.itemCount += 1;
        } else {
          slaTotals.set(key, {
            name: sla.name,
            priceCents: Math.round(sla.price),
            estimate: sla.shippingEstimate ?? "",
            isPickup,
            itemCount: 1,
          });
        }
      }

      if (!hasDeliverySla && idx < items.length) {
        undeliverableIndices.push(idx);
      }
    }

    const totalLines = logList.length;
    const all: ShippingOption[] = Array.from(slaTotals.values())
      .filter((s) => s.itemCount === totalLines)
      .map((s) => ({
        name: s.name,
        price: Math.round(s.priceCents) / 100,
        estimate: s.estimate,
        isPickup: s.isPickup,
      }));

    const deliveryOptions = all.filter((o) => !o.isPickup).sort((a, b) => a.price - b.price);
    const pickupOptions = all.filter((o) => o.isPickup).sort((a, b) => a.price - b.price);
    const cheapestDelivery = deliveryOptions[0] ?? null;

    let note: string | undefined;
    if (!cheapestDelivery && pickupOptions.length > 0) {
      note = "Apenas retirada em loja disponível para esta cesta/CEP (verifique pedido mínimo)";
    } else if (!cheapestDelivery && data.messages?.length) {
      note = data.messages[0].text;
    }

    return {
      quote: {
        supported: true,
        deliveryOptions,
        pickupOptions,
        cheapestDelivery,
        note,
      },
      undeliverableIndices,
    };
  }
}
