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

interface TendaSearchResponse {
  total_products?: number;
  products?: Array<{
    id: number;
    sku: string;
    barcode?: string;
    name: string;
    url?: string;
    thumbnail?: string;
    brand?: string;
    price?: number;
    price_from?: number;
    availability?: string;
    totalStock?: number;
    deliveryAvailable?: boolean;
    promotions?: Array<{ name?: string; description?: string }>;
  }>;
}

export class TendaConnector implements RetailerConnector {
  readonly slug = "tenda-atacado";
  readonly name = "Tenda Atacado";
  readonly platform = "tenda" as const;
  readonly supportedStates = ["SP"];

  async resolveRegion(cepInfo: CepInfo): Promise<StoreRegion> {
    if (cepInfo.state !== "SP") {
      return {
        retailerSlug: this.slug,
        retailerName: this.name,
        platform: "tenda",
        cep: cepInfo.cep,
        available: false,
        reason: `Tenda Atacado opera em SP (CEP informado é de ${cepInfo.state})`,
      };
    }

    return {
      retailerSlug: this.slug,
      retailerName: this.name,
      platform: "tenda",
      cep: cepInfo.cep,
      available: true,
      sellerId: "tenda-sp",
    };
  }

  async searchCandidates(region: StoreRegion, item: BasketItem): Promise<ProductOffer[]> {
    if (!region.available) return [];

    // Tenda search returns 0 results for raw EAN queries; always search by text and validate barcode
    const params = new URLSearchParams({
      query: item.query,
      zip_code: region.cep,
    });
    const url = `https://api.tendaatacado.com.br/api/public/store/search?${params.toString()}`;

    try {
      const res = await fetch(url, {
        headers: DEFAULT_HEADERS,
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) return [];
      const data = (await res.json()) as TendaSearchResponse;
      const now = new Date().toISOString();

      const results: ProductOffer[] = [];
      for (const p of (data.products ?? []).slice(0, 10)) {
        const price = Number(p.price ?? 0);
        const listPrice = p.price_from ? Number(p.price_from) : null;
        const available =
          p.availability === "in_stock" &&
          (p.totalStock ?? 1) > 0 &&
          p.deliveryAvailable !== false &&
          price > 0;
        const pkg = parsePackage(p.name);
        const rawPromo = p.promotions?.[0]?.name || p.promotions?.[0]?.description || null;
        const promoName = rawPromo
          ? rawPromo
              .replace(/\s*do produto\s*\[[^\]]+\]/i, "")
              .replace(/^DESCONTOU(?:_PLUS)?\s*/i, "App Tenda: ")
              .trim()
          : null;
        const isPromo = (listPrice !== null && listPrice > price) || promoName !== null;

        results.push({
          retailerSlug: this.slug,
          retailerName: this.name,
          externalSkuId: String(p.id),
          sellerId: "tenda-sp",
          name: p.name,
          brand: p.brand ?? null,
          ean: p.barcode ?? null,
          price,
          listPrice,
          isPromo,
          promoLabel: promoName ?? (listPrice && listPrice > price ? "Oferta" : null),
          available,
          url: p.url || "https://www.tendaatacado.com.br",
          imageUrl: p.thumbnail ?? null,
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
      note: "Frete do Tenda Atacado exige sessão/carrinho no site (consultar no checkout)",
    };
  }
}
