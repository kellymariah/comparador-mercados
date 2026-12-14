export type BaseUnit = "kg" | "L" | "un";

export interface NormalizedPackage {
  baseUnit: BaseUnit;
  /** Total quantity in baseUnit (e.g. 5 for 5kg, 0.9 for 900ml, 4.2 for 12x350ml, 12 for 12un) */
  baseQuantity: number;
  packCount: number;
  rawMatch: string | null;
}

export interface CepInfo {
  cep: string;
  city: string;
  state: string;
  neighborhood: string;
  street: string;
}

export interface StoreRegion {
  retailerSlug: string;
  retailerName: string;
  platform: "vtex" | "tenda" | "shopify" | "sfcc" | "gpa";
  cep: string;
  available: boolean;
  regionId?: string;
  sellerId?: string;
  sellersCount?: number;
  reason?: string;
}

export interface ProductOffer {
  retailerSlug: string;
  retailerName: string;
  externalSkuId: string;
  sellerId: string;
  name: string;
  brand: string | null;
  ean: string | null;
  price: number;
  listPrice: number | null;
  isPromo: boolean;
  promoLabel: string | null;
  available: boolean;
  url: string;
  imageUrl?: string | null;
  pkg: NormalizedPackage;
  unitPrice: number;
  collectedAt: string;
}

export interface BasketItem {
  id: string;
  query: string;
  quantity: number;
  /** Optional expected EAN-13 for exact brand/product matching */
  ean?: string;
  /** Optional fallback brands chosen by the user in priority order */
  altBrands?: string[];
  /** Allow automatic equivalent brand with same category and compatible package size */
  allowEquivalent?: boolean;
  /** Ignore brand and EAN completely, always selecting the cheapest compatible option */
  preferCheapest?: boolean;
}

export type MatchKind = "exact_ean" | "equivalent" | "not_found";

export interface MatchedBasketItem {
  item: BasketItem;
  matchKind: MatchKind;
  offer: ProductOffer | null;
  alternatives?: ProductOffer[];
  lineTotal: number;
  note?: string;
}

export interface ShippingOption {
  name: string;
  price: number;
  estimate: string;
  isPickup: boolean;
}

export interface ShippingQuote {
  supported: boolean;
  deliveryOptions: ShippingOption[];
  pickupOptions: ShippingOption[];
  cheapestDelivery: ShippingOption | null;
  undeliverableItems?: string[];
  note?: string;
}

export interface RetailerComparison {
  retailerSlug: string;
  retailerName: string;
  region: StoreRegion;
  items: MatchedBasketItem[];
  foundCount: number;
  exactEanCount: number;
  equivalentCount: number;
  missingCount: number;
  itemsSubtotal: number;
  shipping: ShippingQuote;
  totalWithDelivery: number | null;
  fromCache?: boolean;
  collectedAt: string;
  durationMs: number;
}
