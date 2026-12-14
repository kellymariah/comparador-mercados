import { computeUnitPrice, parsePackage } from "../normalizer.ts";
import type {
  BasketItem,
  CepInfo,
  MatchedBasketItem,
  ProductOffer,
  ShippingQuote,
  StoreRegion,
} from "../types.ts";
import type { RetailerConnector } from "./base.ts";

const DEFAULT_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
  Accept: "application/json",
};

interface ShopifySuggestResponse {
  resources?: {
    results?: {
      products?: Array<{
        id: number;
        title: string;
        vendor?: string;
        price?: string;
        compare_at_price_max?: string;
        available?: boolean;
        url?: string;
        image?: string;
        handle?: string;
      }>;
    };
  };
}

export interface ShopifyConnectorConfig {
  slug: string;
  name: string;
  baseUrl: string;
  supportedStates: string[];
}

export class ShopifyConnector implements RetailerConnector {
  readonly slug: string;
  readonly name: string;
  readonly platform = "shopify" as const;
  readonly supportedStates: string[];
  private readonly baseUrl: string;

  constructor(config: ShopifyConnectorConfig) {
    this.slug = config.slug;
    this.name = config.name;
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    this.supportedStates = config.supportedStates;
  }

  async resolveRegion(cepInfo: CepInfo): Promise<StoreRegion> {
    if (!this.supportedStates.includes(cepInfo.state)) {
      return {
        retailerSlug: this.slug,
        retailerName: this.name,
        platform: "shopify",
        cep: cepInfo.cep,
        available: false,
        reason: `${this.name} atende ${this.supportedStates.join(", ")} (CEP é de ${cepInfo.state})`,
      };
    }

    return {
      retailerSlug: this.slug,
      retailerName: this.name,
      platform: "shopify",
      cep: cepInfo.cep,
      available: true,
      sellerId: `${this.slug}-${cepInfo.state.toLowerCase()}`,
    };
  }

  async searchCandidates(region: StoreRegion, item: BasketItem): Promise<ProductOffer[]> {
    if (!region.available) return [];

    // Shopify Predictive Search endpoint (lightweight, fast, public)
    const params = new URLSearchParams({
      q: item.query,
      "resources[type]": "product",
      "resources[limit]": "8",
    });
    const url = `${this.baseUrl}/search/suggest.json?${params.toString()}`;

    try {
      const res = await fetch(url, {
        headers: DEFAULT_HEADERS,
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) return [];
      const data = (await res.json()) as ShopifySuggestResponse;
      const products = data.resources?.results?.products ?? [];
      const now = new Date().toISOString();

      const results: ProductOffer[] = [];
      for (const p of products) {
        const price = Number.parseFloat(p.price ?? "0");
        const comparePrice = p.compare_at_price_max
          ? Number.parseFloat(p.compare_at_price_max)
          : null;
        const available = p.available !== false && price > 0;
        const pkg = parsePackage(p.title);
        const isPromo = comparePrice !== null && comparePrice > price;

        results.push({
          retailerSlug: this.slug,
          retailerName: this.name,
          externalSkuId: String(p.id),
          sellerId: region.sellerId ?? this.slug,
          name: p.title,
          brand: p.vendor ?? null,
          ean: null,
          price,
          listPrice: isPromo ? comparePrice : null,
          isPromo,
          promoLabel: isPromo ? "Oferta" : null,
          available,
          url: p.url
            ? p.url.startsWith("http")
              ? p.url
              : `${this.baseUrl}${p.url}`
            : this.baseUrl,
          imageUrl: p.image ?? null,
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

  async simulateShipping(_region: StoreRegion, _matchedItems: MatchedBasketItem[]): Promise<ShippingQuote> {
    return {
      supported: false,
      deliveryOptions: [],
      pickupOptions: [],
      cheapestDelivery: null,
      note: `Frete do ${this.name} calculado no checkout do site`,
    };
  }
}
