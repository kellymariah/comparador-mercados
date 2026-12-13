import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { lookupCep } from "./cep.ts";
import { compareBasket } from "./comparator.ts";
import { getConnectorsForState } from "./connectors/registry.ts";
import { formatUnitPrice } from "./normalizer.ts";
import type { BasketItem, RetailerComparison } from "./types.ts";

function parseArgs(argv: string[]): { cep: string; listPath: string; json: boolean } {
  let cep = "01310100";
  let listPath = "data/cesta-sp.json";
  let json = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--cep" && argv[i + 1]) {
      cep = argv[++i];
    } else if (arg === "--list" && argv[i + 1]) {
      listPath = argv[++i];
    } else if (arg === "--json") {
      json = true;
    }
  }

  return { cep, listPath, json };
}

function brl(val: number): string {
  return `R$ ${val.toFixed(2).replace(".", ",")}`;
}

function printReport(cepLabel: string, basket: BasketItem[], results: RetailerComparison[]) {
  console.log(`\n========================================================================`);
  console.log(`COMPARADOR DE SUPERMERCADOS (POC FASE 0) — ${cepLabel}`);
  console.log(`Itens na lista: ${basket.length} | Consulta: ${new Date().toLocaleString("pt-BR")}`);
  console.log(`========================================================================\n`);

  console.log("RESUMO POR SUPERMERCADO:");
  console.log(
    "Mercado".padEnd(18) +
      "Encontrados".padEnd(14) +
      "Subtotal".padEnd(13) +
      "Frete".padEnd(16) +
      "Total c/ frete".padEnd(16) +
      "Tempo",
  );
  console.log("-".repeat(86));

  for (const r of results) {
    const foundStr = `${r.foundCount}/${basket.length} (${r.exactEanCount} EAN)`;
    const freteStr = r.shipping.cheapestDelivery
      ? brl(r.shipping.cheapestDelivery.price)
      : r.shipping.supported
        ? "Retirada/N.D."
        : "No checkout";
    const totalStr =
      r.totalWithDelivery !== null
        ? brl(r.totalWithDelivery)
        : r.foundCount > 0
          ? `${brl(r.itemsSubtotal)} + frete`
          : "—";
    console.log(
      r.retailerName.padEnd(18) +
        foundStr.padEnd(14) +
        brl(r.itemsSubtotal).padEnd(13) +
        freteStr.padEnd(16) +
        totalStr.padEnd(16) +
        `${(r.durationMs / 1000).toFixed(1)}s`,
    );
    if (r.shipping.note) {
      console.log(`   -> ${r.shipping.note}`);
    }
  }

  console.log("\nDETALHAMENTO POR ITEM:");
  for (let i = 0; i < basket.length; i++) {
    const item = basket[i];
    console.log(`\n${i + 1}. ${item.query} (qtd: ${item.quantity}${item.ean ? `, EAN: ${item.ean}` : ""})`);
    for (const r of results) {
      const m = r.items[i];
      if (!m.offer) {
        console.log(`   - ${r.retailerName.padEnd(16)} [INDISP] ${m.note ?? "Não encontrado"}`);
      } else {
        const tag = m.matchKind === "exact_ean" ? "[EAN]   " : "[EQUIV] ";
        const promo = m.offer.isPromo ? ` (${m.offer.promoLabel ?? "Oferta"})` : "";
        const unit = formatUnitPrice(m.offer.unitPrice, m.offer.pkg.baseUnit);
        console.log(
          `   - ${r.retailerName.padEnd(16)} ${tag} ${brl(m.offer.price).padStart(9)} (${unit.padStart(13)}) | ${m.offer.name.slice(0, 52)}${promo}`,
        );
      }
    }
  }
  console.log("");
}

async function main() {
  const { cep, listPath, json } = parseArgs(process.argv.slice(2));
  const fullPath = resolve(process.cwd(), listPath);
  const basket = JSON.parse(readFileSync(fullPath, "utf-8")) as BasketItem[];

  const cepInfo = await lookupCep(cep);
  const connectors = getConnectorsForState(cepInfo.state);
  const results = await compareBasket(connectors, cepInfo, basket);

  if (json) {
    console.log(JSON.stringify({ cepInfo, results }, null, 2));
    return;
  }

  const cepLabel = `${cepInfo.cep} (${cepInfo.neighborhood ? `${cepInfo.neighborhood}, ` : ""}${cepInfo.city}/${cepInfo.state})`;
  printReport(cepLabel, basket, results);
}

main().catch((err) => {
  console.error("Erro na execução:", err instanceof Error ? err.message : err);
  process.exit(1);
});
