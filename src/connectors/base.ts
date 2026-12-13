import type {
  BasketItem,
  CepInfo,
  MatchedBasketItem,
  ProductOffer,
  ShippingQuote,
  StoreRegion,
} from "../types.ts";

export interface RetailerConnector {
  readonly slug: string;
  readonly name: string;
  readonly platform: "vtex" | "tenda" | "shopify" | "sfcc" | "gpa";
  readonly supportedStates?: string[];
  resolveRegion(cepInfo: CepInfo): Promise<StoreRegion>;
  searchCandidates(region: StoreRegion, item: BasketItem): Promise<ProductOffer[]>;
  simulateShipping(region: StoreRegion, matchedItems: MatchedBasketItem[]): Promise<ShippingQuote>;
}
