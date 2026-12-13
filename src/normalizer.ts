import type { BaseUnit, NormalizedPackage } from "./types.ts";

function parsePtNumber(raw: string): number {
  return Number.parseFloat(raw.replace(",", "."));
}

function toBaseUnit(value: number, rawUnit: string): { baseUnit: BaseUnit; baseQuantity: number } {
  const u = rawUnit.toLowerCase();
  if (u === "kg" || u === "quilo" || u === "quilos" || u === "kilo" || u === "kilos") {
    return { baseUnit: "kg", baseQuantity: value };
  }
  if (u === "g" || u === "gr" || u === "grs" || u === "grama" || u === "gramas") {
    return { baseUnit: "kg", baseQuantity: value / 1000 };
  }
  if (u === "l" || u === "lt" || u === "lts" || u === "litro" || u === "litros") {
    return { baseUnit: "L", baseQuantity: value };
  }
  if (u === "ml") {
    return { baseUnit: "L", baseQuantity: value / 1000 };
  }
  return { baseUnit: "un", baseQuantity: value };
}

/**
 * Extracts normalized weight/volume/unit from Brazilian supermarket product titles.
 * Examples:
 *  - "Arroz Branco Camil Tipo 1 5kg" -> { baseUnit: "kg", baseQuantity: 5, packCount: 1 }
 *  - "Óleo de Soja Liza 900ml" -> { baseUnit: "L", baseQuantity: 0.9, packCount: 1 }
 *  - "Cerveja Pack 12x350ml" -> { baseUnit: "L", baseQuantity: 4.2, packCount: 12 }
 *  - "Papel Higiênico Neve 12 Rolos" -> { baseUnit: "un", baseQuantity: 12, packCount: 12 }
 */
export function parsePackage(text: string): NormalizedPackage {
  const normalized = text.replace(/\s+/g, " ").trim();

  // 1. Multipack with unit: e.g. "12x350ml", "6 x 1L", "4x500g"
  const multiRe = /\b(\d+)\s*[xX×]\s*(\d+(?:[.,]\d+)?)\s*(kg|grs?|g|ml|lts?|litros?|l)\b/i;
  const multiMatch = normalized.match(multiRe);
  if (multiMatch) {
    const packCount = Number.parseInt(multiMatch[1], 10);
    const singleVal = parsePtNumber(multiMatch[2]);
    const conv = toBaseUnit(singleVal * packCount, multiMatch[3]);
    return {
      baseUnit: conv.baseUnit,
      baseQuantity: round4(conv.baseQuantity),
      packCount,
      rawMatch: multiMatch[0],
    };
  }

  // 2. Single weight or volume: e.g. "5kg", "500g", "1,5L", "900 ml", "1 Litro"
  // Avoid matching "Tipo 1" by requiring an explicit mass/volume unit.
  const measureRe = /\b(\d+(?:[.,]\d+)?)\s*(kg|quilos?|kilos?|grs?|gramas?|g|ml|lts?|litros?|l)\b/i;
  const measureMatch = normalized.match(measureRe);
  if (measureMatch) {
    const val = parsePtNumber(measureMatch[1]);
    const conv = toBaseUnit(val, measureMatch[2]);
    return {
      baseUnit: conv.baseUnit,
      baseQuantity: round4(conv.baseQuantity),
      packCount: 1,
      rawMatch: measureMatch[0],
    };
  }

  // 3. Explicit unit counts: e.g. "12 rolos", "30 ovos", "c/ 12 unidades", "20 un"
  const countRe =
    /(?:\bc\/|\bcom\s+)?\b(\d+)\s*(un(?:id(?:ades?)?)?|rolos?|ovos?|c[áa]psulas?|sach[êe]s?|pacotes?|folhas?)\b/i;
  const countMatch = normalized.match(countRe);
  if (countMatch) {
    const count = Number.parseInt(countMatch[1], 10);
    if (count > 0) {
      return {
        baseUnit: "un",
        baseQuantity: count,
        packCount: count,
        rawMatch: countMatch[0],
      };
    }
  }

  return {
    baseUnit: "un",
    baseQuantity: 1,
    packCount: 1,
    rawMatch: null,
  };
}

export function computeUnitPrice(price: number, pkg: NormalizedPackage): number {
  if (pkg.baseQuantity <= 0) return price;
  return round2(price / pkg.baseQuantity);
}

export function isPackageCompatible(target: NormalizedPackage, candidate: NormalizedPackage): boolean {
  // If user didn't specify a package size in the query (rawMatch === null), allow any candidate
  if (target.rawMatch === null) return true;
  if (target.baseUnit !== candidate.baseUnit) return false;
  if (target.baseQuantity <= 0 || candidate.baseQuantity <= 0) return false;
  const ratio = candidate.baseQuantity / target.baseQuantity;
  // Allow +/- 20% tolerance (e.g. 900ml vs 1L or 450g vs 500g), block 5kg vs 1kg or 500g
  return ratio >= 0.8 && ratio <= 1.2;
}

export function formatUnitPrice(unitPrice: number, baseUnit: BaseUnit): string {
  return `R$ ${unitPrice.toFixed(2).replace(".", ",")}/${baseUnit}`;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}
