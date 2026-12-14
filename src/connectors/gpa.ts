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

export interface GpaConnectorConfig {
  slug: string;
  name: string;
  brandCode: "ex" | "pa";
  originUrl: string;
  imageBaseUrl: string;
  defaultStoreId: number;
  supportedStates: string[];
}

interface GpaProduct {
  id?: number | string;
  sku?: string;
  name?: string;
  brand?: string;
  price?: number;
  priceFrom?: number | null;
  stock?: boolean;
  urlDetails?: string;
  productImages?: string[];
}

interface GpaSearchResponse {
  products?: GpaProduct[];
}

export class GpaConnector implements RetailerConnector {
  readonly slug: string;
  readonly name: string;
  readonly platform = "gpa" as const;
  readonly supportedStates: string[];
  private readonly brandCode: "ex" | "pa";
  private readonly originUrl: string;
  private readonly imageBaseUrl: string;
  private readonly defaultStoreId: number;

  constructor(config: GpaConnectorConfig) {
    this.slug = config.slug;
    this.name = config.name;
    this.brandCode = config.brandCode;
    this.originUrl = config.originUrl.replace(/\/$/, "");
    this.imageBaseUrl = config.imageBaseUrl.replace(/\/$/, "");
    this.defaultStoreId = config.defaultStoreId;
    this.supportedStates = config.supportedStates;
  }

  async resolveRegion(cepInfo: CepInfo): Promise<StoreRegion> {
    const cleanCep = cepInfo.cep.replace(/\D/g, "");
    if (!this.supportedStates.includes(cepInfo.state)) {
      return {
        retailerSlug: this.slug,
        retailerName: this.name,
        platform: this.platform,
        cep: cleanCep,
        available: false,
        reason: `${this.name} não atende o estado ${cepInfo.state}`,
      };
    }

    return {
      retailerSlug: this.slug,
      retailerName: this.name,
      platform: this.platform,
      cep: cleanCep,
      available: true,
      regionId: `${this.brandCode}-${this.defaultStoreId}`,
      sellerId: String(this.defaultStoreId),
    };
  }

  async searchCandidates(region: StoreRegion, item: BasketItem): Promise<ProductOffer[]> {
    if (!region.available) return [];

    try {
      const res = await fetch(`https://api.vendas.gpa.digital/${this.brandCode}/search/search`, {
        method: "POST",
        headers: {
          Accept: "application/json, text/plain, */*",
          "Content-Type": "application/json",
          Origin: this.originUrl,
          Referer: `${this.originUrl}/`,
          "User-Agent":
            "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
        },
        body: JSON.stringify({
          terms: item.query,
          page: 1,
          sortBy: "relevance",
          resultsPerPage: 8,
          allowRedirect: true,
          storeId: this.defaultStoreId,
          department: "ecom",
          customerPlus: true,
          partner: "linx",
        }),
        signal: AbortSignal.timeout(10000),
      });

      if (!res.ok) return [];
      const data = (await res.json()) as GpaSearchResponse;
      const products = data.products ?? [];
      const now = new Date().toISOString();
      const offers: ProductOffer[] = [];

      for (const p of products) {
        if (!p.name) continue;
        const price = Number(p.price ?? 0);
        if (!Number.isFinite(price) || price <= 0) continue;

        const listPrice =
          p.priceFrom && Number(p.priceFrom) > price ? Number(p.priceFrom) : null;
        const isPromo = listPrice !== null;
        const imgPath = p.productImages?.[0];
        const imageUrl = imgPath
          ? imgPath.startsWith("http")
            ? imgPath
            : `${this.imageBaseUrl}${imgPath}`
          : null;
        const pkg = parsePackage(p.name);

        offers.push({
          retailerSlug: this.slug,
          retailerName: this.name,
          externalSkuId: String(p.sku ?? p.id ?? p.name),
          sellerId: String(this.defaultStoreId),
          name: p.name,
          brand: p.brand ?? null,
          ean: null,
          price,
          listPrice,
          isPromo,
          promoLabel: isPromo ? "Oferta" : null,
          available: p.stock !== false,
          url: p.urlDetails || `${this.originUrl}/busca?terms=${encodeURIComponent(p.name)}`,
          imageUrl,
          pkg,
          unitPrice: computeUnitPrice(price, pkg),
          collectedAt: now,
        });
      }

      return offers;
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
      note: `Frete calculado no checkout do ${this.name}`,
    };
  }
}
