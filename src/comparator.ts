import type { RetailerConnector } from "./connectors/base.ts";
import { matchOffer } from "./matcher.ts";
import { parsePackage } from "./normalizer.ts";
import type { LocalStorage } from "./storage.ts";
import type {
  BasketItem,
  CepInfo,
  MatchedBasketItem,
  ProductOffer,
  RetailerComparison,
  StoreRegion,
} from "./types.ts";

export interface CompareOptions {
  storage?: LocalStorage;
  forceRefresh?: boolean;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let idx = 0;

  async function worker() {
    while (idx < items.length) {
      const current = idx++;
      results[current] = await fn(items[current]);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

function buildQueryKey(item: BasketItem): string {
  const alts = (item.altBrands ?? []).map((b) => b.trim().toLowerCase()).filter(Boolean).join(",");
  return `${item.query.trim().toLowerCase()}|${item.ean ?? ""}|${alts}|${item.preferCheapest ? "cheapest" : ""}`;
}

function buildGenericCheapestQuery(baseQuery: string): string {
  const pkg = parsePackage(baseQuery);
  const firstWord = baseQuery.trim().split(/\s+/)[0] ?? "";
  return [firstWord, pkg.rawMatch ?? ""].filter(Boolean).join(" ").trim();
}

function buildAltBrandQuery(baseQuery: string, altBrand: string): string {
  const pkg = parsePackage(baseQuery);
  const firstWord = baseQuery.trim().split(/\s+/)[0] ?? "";
  return [firstWord, altBrand.trim(), pkg.rawMatch ?? ""].filter(Boolean).join(" ").trim();
}

export async function resolveRegionCached(
  connector: RetailerConnector,
  cepInfo: CepInfo,
  options?: CompareOptions,
): Promise<StoreRegion> {
  if (options?.storage && !options.forceRefresh) {
    const cached = options.storage.getCachedRegion(connector.slug, cepInfo.cep);
    if (cached) return cached;
  }
  const region = await connector.resolveRegion(cepInfo);
  if (options?.storage && region.available) {
    options.storage.setCachedRegion(region);
  }
  return region;
}

export async function compareBasketForRetailer(
  connector: RetailerConnector,
  cepInfo: CepInfo,
  basket: BasketItem[],
  options?: CompareOptions,
): Promise<RetailerComparison> {
  const start = Date.now();
  const region = await resolveRegionCached(connector, cepInfo, options);

  if (!region.available) {
    return {
      retailerSlug: connector.slug,
      retailerName: connector.name,
      region,
      items: basket.map((item) => ({
        item,
        matchKind: "not_found",
        offer: null,
        lineTotal: 0,
        note: region.reason ?? "Rede indisponível para este CEP",
      })),
      foundCount: 0,
      exactEanCount: 0,
      equivalentCount: 0,
      missingCount: basket.length,
      itemsSubtotal: 0,
      shipping: {
        supported: false,
        deliveryOptions: [],
        pickupOptions: [],
        cheapestDelivery: null,
        note: region.reason,
      },
      totalWithDelivery: null,
      fromCache: false,
      collectedAt: new Date().toISOString(),
      durationMs: Date.now() - start,
    };
  }

  const regionKey = region.sellerId ?? region.regionId ?? region.cep;
  let cacheHits = 0;
  let oldestCollectedAt = new Date().toISOString();

  const matchedItems: MatchedBasketItem[] = await mapWithConcurrency(basket, 3, async (item) => {
    const queryKey = buildQueryKey(item);
    let candidates: ProductOffer[];

    const cached =
      options?.storage && !options.forceRefresh
        ? options.storage.getCachedSearch(connector.slug, regionKey, queryKey)
        : null;

    if (cached) {
      candidates = cached.offers;
      cacheHits += 1;
      if (cached.cachedAt < oldestCollectedAt) {
        oldestCollectedAt = cached.cachedAt;
      }
    } else {
      const searchItem = item.preferCheapest ? { ...item, ean: undefined } : item;
      candidates = await connector.searchCandidates(region, searchItem);
      if (item.preferCheapest) {
        const genericQuery = buildGenericCheapestQuery(item.query);
        if (genericQuery && genericQuery.toLowerCase() !== item.query.trim().toLowerCase()) {
          const genericList = await connector
            .searchCandidates(region, { ...searchItem, query: genericQuery })
            .catch(() => [] as ProductOffer[]);
          candidates = [...candidates, ...genericList];
        }
      }
      const altBrands = item.preferCheapest
        ? []
        : (item.altBrands ?? []).map((b) => b.trim()).filter(Boolean).slice(0, 2);
      if (altBrands.length > 0) {
        const extraLists = await Promise.all(
          altBrands.map((brand) =>
            connector
              .searchCandidates(region, {
                ...item,
                ean: undefined,
                query: buildAltBrandQuery(item.query, brand),
              })
              .catch(() => [] as ProductOffer[]),
          ),
        );
        candidates = [...candidates, ...extraLists.flat()];
      }
      if (options?.storage && candidates.length > 0) {
        options.storage.setCachedSearch(connector.slug, regionKey, queryKey, candidates);
      }
    }

    const match = matchOffer(item, candidates);
    if (match.offer && options?.storage) {
      options.storage.recordPriceHistory(match.offer, cepInfo.cep);
    }

    const lineTotal = match.offer ? round2(match.offer.price * item.quantity) : 0;
    return {
      item,
      matchKind: match.matchKind,
      offer: match.offer,
      alternatives: match.alternatives ?? [],
      lineTotal,
      note: match.note,
    };
  });

  const shipping = await connector.simulateShipping(region, matchedItems);

  const exactEanCount = matchedItems.filter((m) => m.matchKind === "exact_ean").length;
  const equivalentCount = matchedItems.filter((m) => m.matchKind === "equivalent").length;
  const foundCount = exactEanCount + equivalentCount;
  const missingCount = matchedItems.length - foundCount;
  const itemsSubtotal = round2(matchedItems.reduce((sum, m) => sum + m.lineTotal, 0));
  const totalWithDelivery = shipping.cheapestDelivery
    ? round2(itemsSubtotal + shipping.cheapestDelivery.price)
    : null;

  return {
    retailerSlug: connector.slug,
    retailerName: connector.name,
    region,
    items: matchedItems,
    foundCount,
    exactEanCount,
    equivalentCount,
    missingCount,
    itemsSubtotal,
    shipping,
    totalWithDelivery,
    fromCache: basket.length > 0 && cacheHits === basket.length,
    collectedAt: cacheHits > 0 ? oldestCollectedAt : new Date().toISOString(),
    durationMs: Date.now() - start,
  };
}

export async function compareBasket(
  connectors: RetailerConnector[],
  cepInfo: CepInfo,
  basket: BasketItem[],
  options?: CompareOptions,
): Promise<RetailerComparison[]> {
  const results = await Promise.all(
    connectors.map((c) => compareBasketForRetailer(c, cepInfo, basket, options)),
  );

  return results.sort((a, b) => {
    if (a.foundCount === 0 && b.foundCount > 0) return 1;
    if (b.foundCount === 0 && a.foundCount > 0) return -1;
    const totalA = a.totalWithDelivery ?? a.itemsSubtotal;
    const totalB = b.totalWithDelivery ?? b.itemsSubtotal;
    return totalA - totalB;
  });
}

export interface SplitBasketSummary {
  coveredCount: number;
  totalItems: number;
  splitSubtotal: number;
  storesUsed: string[];
  savingsVsBestSingle: number | null;
}

export function computeSplitBasket(
  basket: BasketItem[],
  results: RetailerComparison[],
): SplitBasketSummary {
  let splitSubtotal = 0;
  let coveredCount = 0;
  const stores = new Set<string>();

  for (let i = 0; i < basket.length; i++) {
    let bestLine = Infinity;
    let bestStore: string | null = null;
    for (const r of results) {
      const m = r.items[i];
      if (m?.offer && m.lineTotal > 0 && m.lineTotal < bestLine) {
        bestLine = m.lineTotal;
        bestStore = r.retailerName;
      }
    }
    if (bestStore !== null) {
      splitSubtotal += bestLine;
      coveredCount += 1;
      stores.add(bestStore);
    }
  }

  splitSubtotal = round2(splitSubtotal);
  const comparableSingle = results.find((r) => r.foundCount >= coveredCount && r.foundCount > 0);
  const savingsVsBestSingle = comparableSingle
    ? round2(Math.max(0, comparableSingle.itemsSubtotal - splitSubtotal))
    : null;

  return {
    coveredCount,
    totalItems: basket.length,
    splitSubtotal,
    storesUsed: Array.from(stores),
    savingsVsBestSingle,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
