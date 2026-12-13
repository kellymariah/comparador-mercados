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

interface NagumoSearchResponse {
  productsSearchResult?: Array<{
    id: string;
    productName: string;
    brand?: string;
    available?: boolean;
    productShowFullUrl?: string;
    price?: {
      sales?: { value?: number | null };
      list?: { value?: number | null } | null;
    };
    images?: {
      large?: Array<{ alt?: string; url?: string }>;
    };
    promotionDiscount?: string | number | null;
  }>;
}

export class NagumoConnector implements RetailerConnector {
  readonly slug = "nagumo";
  readonly name = "Nagumo";
  readonly platform = "sfcc" as const;
  readonly supportedStates = ["SP"];
  private readonly baseUrl = "https://www.nagumo.com.br";

  async resolveRegion(cepInfo: CepInfo): Promise<StoreRegion> {
    if (cepInfo.state !== "SP") {
      return {
        retailerSlug: this.slug,
        retailerName: this.name,
        platform: "sfcc",
        cep: cepInfo.cep,
        available: false,
        reason: `Nagumo opera em SP (CEP informado é de ${cepInfo.state})`,
      };
    }

    return {
      retailerSlug: this.slug,
      retailerName: this.name,
      platform: "sfcc",
      cep: cepInfo.cep,
      available: true,
      sellerId: "nagumo-sp",
    };
  }

  async searchCandidates(region: StoreRegion, item: BasketItem): Promise<ProductOffer[]> {
    if (!region.available) return [];

    const params = new URLSearchParams({
      q: item.query,
      start: "0",
      sz: "8",
    });
    const url = `${this.baseUrl}/on/demandware.store/Sites-Nagumo-Site/pt_BR/Search-UpdateGrid?${params.toString()}`;

    try {
      const res = await fetch(url, {
        headers: DEFAULT_HEADERS,
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) return [];
      const data = (await res.json()) as NagumoSearchResponse;
      const now = new Date().toISOString();
      const results: ProductOffer[] = [];

      for (const p of data.productsSearchResult ?? []) {
        const price = Number(p.price?.sales?.value ?? 0);
        const listPrice = p.price?.list?.value ? Number(p.price.list.value) : null;
        const available = p.available !== false && price > 0;
        const pkg = parsePackage(p.productName);
        const isPromo = (listPrice !== null && listPrice > price) || Boolean(p.promotionDiscount);
        const rawUrl = p.productShowFullUrl || "";
        const productUrl = rawUrl.startsWith("http")
          ? rawUrl
          : rawUrl
            ? `${this.baseUrl}${rawUrl.startsWith("/") ? "" : "/"}${rawUrl}`
            : `${this.baseUrl}/busca?q=${encodeURIComponent(p.productName)}`;
        const imgAlt = p.images?.large?.[0]?.alt;
        const imageUrl = imgAlt && imgAlt.startsWith("http") ? imgAlt : null;

        results.push({
          retailerSlug: this.slug,
          retailerName: this.name,
          externalSkuId: String(p.id),
          sellerId: "nagumo-sp",
          name: p.productName,
          brand: p.brand ?? null,
          ean: null,
          price,
          listPrice,
          isPromo,
          promoLabel: isPromo ? "Oferta" : null,
          available,
          url: productUrl,
          imageUrl,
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
      note: "Frete do Nagumo calculado no checkout do site",
    };
  }
}
