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

function extractCoreTokens(text: string): string[] {
  const withoutMeasures = text.replace(/\b\d+(?:[.,]\d+)?\s*(?:kg|grs?|g|ml|lts?|litros?|l|un)\b/gi, " ");
  return normalizeText(withoutMeasures)
    .split(" ")
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t) && !/^\d+$/.test(t));
}

export interface MatchResult {
  matchKind: MatchKind;
  offer: ProductOffer | null;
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
    return { matchKind: "not_found", offer: null, note: "Sem estoque ou não encontrado" };
  }

  // Level 1: Strict EAN match
  if (item.ean) {
    const cleanTargetEan = item.ean.replace(/\D/g, "");
    const exact = available.find((c) => c.ean && c.ean.replace(/\D/g, "") === cleanTargetEan);
    if (exact) {
      return { matchKind: "exact_ean", offer: exact };
    }
    if (item.allowEquivalent === false) {
      return {
        matchKind: "not_found",
        offer: null,
        note: `EAN ${cleanTargetEan} indisponível (equivalentes desativados)`,
      };
    }
  }

  // Level 2: Equivalent matching with strict package compatibility + variant awareness
  const targetPkg = parsePackage(item.query);
  const queryTokens = extractCoreTokens(item.query);
  const primaryToken = queryTokens[0];
  const requestedVariants = detectRestrictiveVariants(item.query);

  const scored: Array<{ offer: ProductOffer; overlap: number; variantPenalty: number }> = [];

  for (const offer of available) {
    if (!isPackageCompatible(targetPkg, offer.pkg)) {
      continue;
    }

    const offerTokens = new Set(extractCoreTokens(`${offer.name} ${offer.brand ?? ""}`));
    if (primaryToken && !offerTokens.has(primaryToken)) {
      continue;
    }

    const matches = queryTokens.filter((t) => offerTokens.has(t)).length;
    const overlap = queryTokens.length > 0 ? matches / queryTokens.length : 0;
    const minOverlap = item.allowEquivalent === false ? 1 : 0.5;

    if (overlap < minOverlap) {
      continue;
    }

    const offerVariants = detectRestrictiveVariants(offer.name);
    let variantPenalty = 0;
    for (const v of offerVariants) {
      if (!requestedVariants.has(v)) {
        variantPenalty += 1;
      }
    }
    // Also penalize if user specifically requested a variant (e.g. "integral") and candidate lacks it
    for (const v of requestedVariants) {
      if (!offerVariants.has(v)) {
        variantPenalty += 1;
      }
    }

    scored.push({ offer, overlap, variantPenalty });
  }

  if (scored.length === 0) {
    return {
      matchKind: "not_found",
      offer: null,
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
    note: notes.length > 0 ? notes.join(" · ") : undefined,
  };
}
