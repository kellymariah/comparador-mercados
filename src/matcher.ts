import { isPackageCompatible, parsePackage } from "./normalizer.ts";
import type { BasketItem, MatchKind, ProductOffer } from "./types.ts";

const STOPWORDS = new Set([
  "de",
  "da",
  "do",
  "das",
  "dos",
  "com",
  "sem",
  "para",
  "tipo",
  "c",
  "em",
  "e",
  "a",
  "o",
  "un",
  "unidade",
  "unidades",
  "pacote",
  "pct",
  "caixa",
  "cx",
  "lata",
  "garrafa",
  "pet",
  "frasco",
  "pote",
  "saco",
  "bandeja",
  "granel",
  "comum",
  "fresco",
  "fresca",
  "tradicional",
  "leve",
  "pague",
  "familiar",
  "pronta",
  "pronto",
  "uso",
  "geral",
]);

/**
 * Restrictive product variants that should NOT be selected unless explicitly requested in the query.
 * E.g. asking for "coca cola 2l" should prefer Original over "Zero Açúcar";
 * asking for "manteiga aviacao 200g" should prefer regular over "Zero Lactose";
 * asking for "farinha de trigo 1kg" should prefer regular over "Com Fermento".
 */
const RESTRICTIVE_VARIANTS: Array<{ id: string; patterns: RegExp[] }> = [
  { id: "zero_sugar", patterns: [/\bzero\b/, /\bsem acucar\b/, /\bdiet\b/, /\blight\b/] },
  { id: "zero_lactose", patterns: [/\bzero lactose\b/, /\bsem lactose\b/, /\blacfree\b/] },
  { id: "com_fermento", patterns: [/\bcom fermento\b/, /\bc fermento\b/] },
  { id: "desnatado", patterns: [/\bdesnatad[oa]\b/, /\bsemidesnatad[oa]\b/, /\bsemi desnatad[oa]\b/] },
  { id: "parboilizado", patterns: [/\bparboilizad[oa]\b/] },
  { id: "integral", patterns: [/\bintegral\b/] },
  { id: "descafeinado", patterns: [/\bdescafeinad[oa]\b/] },
  { id: "organico", patterns: [/\borganic[oa]\b/] },
  { id: "sem_sal", patterns: [/\bsem sal\b/] },
];

function normalizeText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function detectRestrictiveVariants(text: string): Set<string> {
  const norm = normalizeText(text);
  const found = new Set<string>();
  for (const variant of RESTRICTIVE_VARIANTS) {
    if (variant.patterns.some((re) => re.test(norm))) {
      found.add(variant.id);
    }
  }
  return found;
}

function cleanStoreNoise(text: string): string {
  return text
    .replace(/\s*\|\s*[^|]+$/g, " ")
    .replace(/\b\d+\s*%\s*(?:de\s+)?gordura\b/gi, " ")
    .replace(/\bleve\s+\d+\s+pague\s+\d+\b/gi, " ")
    .replace(/\b\d+\s*m\b/gi, " ")
    .replace(/\b\d+x\d+\s*cm\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractCoreTokens(text: string): string[] {
  const withoutMeasures = cleanStoreNoise(text).replace(
    /\b\d+(?:[.,]\d+)?\s*(?:kg|grs?|g|ml|lts?|litros?|l|un|unidades?|rolos?)\b/gi,
    " ",
  );
  const seen = new Set<string>();
  const tokens: string[] = [];
  for (const t of normalizeText(withoutMeasures).split(" ")) {
    if (t.length >= 2 && !STOPWORDS.has(t) && !/^\d+$/.test(t) && !seen.has(t)) {
      seen.add(t);
      tokens.push(t);
    }
  }
  return tokens;
}

export interface MatchResult {
  matchKind: MatchKind;
  offer: ProductOffer | null;
  alternatives?: ProductOffer[];
  note?: string;
}

/**
 * Selects the best valid offer for a basket item:
 * 1. Exact EAN match (when item.ean is provided and offer.ean === item.ean).
 * 2. Equivalent match (when allowEquivalent !== false):
 *    - Must be available and have price > 0
 *    - Package unit & quantity must be compatible (blocks 5kg vs 1kg / 500g)
 *    - Must share primary product token
 *    - Penalizes unrequested restrictive variants (zero açúcar, zero lactose, com fermento, etc.)
 *    - Among valid equivalents in same tier, picks lowest price per base unit
 */
export function matchOffer(item: BasketItem, candidates: ProductOffer[]): MatchResult {
  const available = candidates.filter((c) => c.available && c.price > 0);
  if (available.length === 0) {
    return { matchKind: "not_found", offer: null, alternatives: [], note: "Sem estoque ou não encontrado" };
  }

  const targetPkg = parsePackage(item.query);
  const queryTokens = extractCoreTokens(item.query);
  const primaryToken = queryTokens[0];
  const requestedVariants = detectRestrictiveVariants(item.query);

  // Build deduplicated pool of compatible candidates for alternatives & scoring
  const seenSku = new Set<string>();
  const compatiblePool: Array<{
    offer: ProductOffer;
    offerTokens: Set<string>;
    overlap: number;
    variantPenalty: number;
  }> = [];

  for (const offer of available) {
    const skuKey = `${offer.externalSkuId}|${offer.sellerId}|${offer.name}|${offer.price}`;
    if (seenSku.has(skuKey)) continue;
    seenSku.add(skuKey);

    if (!isPackageCompatible(targetPkg, offer.pkg)) {
      continue;
    }

    const offerTokens = new Set(extractCoreTokens(`${offer.name} ${offer.brand ?? ""}`));
    if (primaryToken && !offerTokens.has(primaryToken)) {
      continue;
    }

    const matches = queryTokens.filter((t) => offerTokens.has(t)).length;
    const overlap = queryTokens.length > 0 ? matches / queryTokens.length : 0;

    const offerVariants = detectRestrictiveVariants(offer.name);
    let variantPenalty = 0;
    for (const v of offerVariants) {
      if (!requestedVariants.has(v)) variantPenalty += 1;
    }
    for (const v of requestedVariants) {
      if (!offerVariants.has(v)) variantPenalty += 1;
    }

    compatiblePool.push({ offer, offerTokens, overlap, variantPenalty });
  }

  const buildAlternatives = (chosen: ProductOffer | null): ProductOffer[] => {
    const chosenKey = chosen ? `${chosen.externalSkuId}|${chosen.sellerId}|${chosen.name}|${chosen.price}` : "";
    return [...compatiblePool]
      .filter((c) => `${c.offer.externalSkuId}|${c.offer.sellerId}|${c.offer.name}|${c.offer.price}` !== chosenKey)
      .sort((a, b) => {
        if (a.variantPenalty !== b.variantPenalty) return a.variantPenalty - b.variantPenalty;
        return a.offer.unitPrice - b.offer.unitPrice;
      })
      .slice(0, 4)
      .map((c) => c.offer);
  };

  // Level 0: Cheapest compatible option ignoring brand/EAN completely
  if (item.preferCheapest) {
    if (compatiblePool.length === 0) {
      return {
        matchKind: "not_found",
        offer: null,
        alternatives: [],
        note: targetPkg.rawMatch
          ? `Nenhum produto compatível com ${targetPkg.rawMatch}`
          : "Nenhum produto compatível encontrado",
      };
    }
    const sortedCheapest = [...compatiblePool].sort((a, b) => {
      if (a.variantPenalty !== b.variantPenalty) return a.variantPenalty - b.variantPenalty;
      return a.offer.unitPrice - b.offer.unitPrice;
    });
    const best = sortedCheapest[0];
    return {
      matchKind: "equivalent",
      offer: best.offer,
      alternatives: buildAlternatives(best.offer),
      note: best.variantPenalty > 0 ? "Mais barato (variante alternativa)" : "Mais barato (marca livre)",
    };
  }

  // Level 1: Strict EAN match
  if (item.ean) {
    const cleanTargetEan = item.ean.replace(/\D/g, "");
    const exact = available.find((c) => c.ean && c.ean.replace(/\D/g, "") === cleanTargetEan);
    if (exact) {
      return { matchKind: "exact_ean", offer: exact, alternatives: buildAlternatives(exact) };
    }
  }

  // Level 2: Strict primary query match (when user gave altBrands or disabled automatic equivalents)
  const altBrands = (item.altBrands ?? []).map((b) => b.trim()).filter(Boolean);
  if (altBrands.length > 0 || item.allowEquivalent === false) {
    const exactQueryHits = compatiblePool
      .filter((c) => c.overlap === 1)
      .sort((a, b) => {
        if (a.variantPenalty !== b.variantPenalty) return a.variantPenalty - b.variantPenalty;
        return a.offer.unitPrice - b.offer.unitPrice;
      });

    if (exactQueryHits.length > 0) {
      const best = exactQueryHits[0];
      return {
        matchKind: "equivalent",
        offer: best.offer,
        alternatives: buildAlternatives(best.offer),
        note: best.variantPenalty > 0 ? "Variante alternativa" : undefined,
      };
    }

    // Level 3: User-chosen fallback brands in priority order
    for (const altBrand of altBrands) {
      const brandTokens = extractCoreTokens(altBrand);
      if (brandTokens.length === 0) continue;
      const altHits = compatiblePool
        .filter((c) => brandTokens.every((t) => c.offerTokens.has(t)))
        .sort((a, b) => {
          if (a.variantPenalty !== b.variantPenalty) return a.variantPenalty - b.variantPenalty;
          return a.offer.unitPrice - b.offer.unitPrice;
        });

      if (altHits.length > 0) {
        const best = altHits[0];
        return {
          matchKind: "equivalent",
          offer: best.offer,
          alternatives: buildAlternatives(best.offer),
          note: `2ª marca (${altBrand})`,
        };
      }
    }

    if (item.allowEquivalent === false) {
      return {
        matchKind: "not_found",
        offer: null,
        alternatives: buildAlternatives(null),
        note: item.ean
          ? `EAN ${item.ean.replace(/\D/g, "")} indisponível (outra marca automática desativada)`
          : "Marca solicitada indisponível (outra marca automática desativada)",
      };
    }
  }

  // Level 4: Automatic equivalent matching with strict package compatibility + variant awareness
  // For long pasted product titles (4+ tokens), accept candidates that match the primary product token
  // and compatible package even when store-specific brand/descriptor words differ.
  let scored = compatiblePool.filter((c) => c.overlap >= 0.5);
  if (scored.length === 0 && queryTokens.length >= 4) {
    scored = compatiblePool.filter((c) => c.overlap >= 0.25);
  }
  if (scored.length === 0 && queryTokens.length >= 3) {
    scored = compatiblePool;
  }

  if (scored.length === 0) {
    return {
      matchKind: "not_found",
      offer: null,
      alternatives: buildAlternatives(null),
      note: targetPkg.rawMatch
        ? `Nenhum equivalente compatível com ${targetPkg.rawMatch}`
        : "Nenhum produto compatível encontrado",
    };
  }

  // Sort: 1) no unrequested restrictive variants first, 2) higher token overlap, 3) lowest unitPrice
  scored.sort((a, b) => {
    if (a.variantPenalty !== b.variantPenalty) {
      return a.variantPenalty - b.variantPenalty;
    }
    if (Math.abs(b.overlap - a.overlap) > 0.15) {
      return b.overlap - a.overlap;
    }
    return a.offer.unitPrice - b.offer.unitPrice;
  });

  const best = scored[0];
  const notes: string[] = [];
  if (item.ean) notes.push("Equivalente (EAN exato indisponível)");
  if (best.variantPenalty > 0) notes.push("Variante alternativa");

  return {
    matchKind: "equivalent",
    offer: best.offer,
    alternatives: buildAlternatives(best.offer),
    note: notes.length > 0 ? notes.join(" · ") : undefined,
  };
}
