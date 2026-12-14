import assert from "node:assert/strict";
import test from "node:test";
import { matchOffer } from "../src/matcher.ts";
import { computeUnitPrice, parsePackage } from "../src/normalizer.ts";
import type { ProductOffer } from "../src/types.ts";

function makeOffer(overrides: Partial<ProductOffer> & { name: string; price: number }): ProductOffer {
  const pkg = parsePackage(overrides.name);
  return {
    retailerSlug: "teste",
    retailerName: "Mercado Teste",
    externalSkuId: "1",
    sellerId: "1",
    brand: null,
    ean: null,
    listPrice: null,
    isPromo: false,
    promoLabel: null,
    available: true,
    url: "https://example.com",
    pkg,
    unitPrice: computeUnitPrice(overrides.price, pkg),
    collectedAt: "2026-12-12T00:00:00.000Z",
    ...overrides,
  };
}

test("matchOffer prioriza EAN exato sobre equivalentes mais baratos", () => {
  const res = matchOffer(
    { id: "1", query: "arroz branco camil 5kg", ean: "7896006711155", quantity: 1 },
    [
      makeOffer({ name: "Arroz Branco Namorado 5kg", ean: "7896079431158", price: 20.49 }),
      makeOffer({ name: "Arroz Branco Camil Tipo 1 5kg", ean: "7896006711155", price: 24.29 }),
    ],
  );
  assert.equal(res.matchKind, "exact_ean");
  assert.equal(res.offer?.ean, "7896006711155");
});

test("matchOffer rejeita falso positivo de embalagem (5kg vs 500g)", () => {
  const res = matchOffer(
    { id: "1", query: "arroz branco camil 5kg", ean: "7896006711155", quantity: 1 },
    [makeOffer({ name: "Arroz Tio João 7 Cereais 500g", ean: "7890000000001", price: 11.99 })],
  );
  assert.equal(res.matchKind, "not_found");
  assert.equal(res.offer, null);
});

test("matchOffer escolhe equivalente compatível de menor preço por unidade", () => {
  const res = matchOffer(
    { id: "2", query: "arroz branco 5kg", quantity: 1 },
    [
      makeOffer({ name: "Arroz Branco Camil 5kg", price: 28.9 }),
      makeOffer({ name: "Arroz Branco Namorado 5kg", price: 22.5 }),
      makeOffer({ name: "Arroz Branco Prato Fino 1kg", price: 6.5 }),
    ],
  );
  assert.equal(res.matchKind, "equivalent");
  assert.equal(res.offer?.name, "Arroz Branco Namorado 5kg");
});

test("matchOffer prefere versão tradicional quando usuário não pediu variante restritiva", () => {
  const coca = matchOffer(
    { id: "3", query: "refrigerante coca cola 2l", quantity: 1 },
    [
      makeOffer({ name: "Refrigerante Coca-Cola Zero Açúcar 2L", price: 9.97 }),
      makeOffer({ name: "Refrigerante Coca-Cola Original 2L", price: 11.99 }),
    ],
  );
  assert.equal(coca.offer?.name, "Refrigerante Coca-Cola Original 2L");

  const manteiga = matchOffer(
    { id: "4", query: "manteiga aviacao com sal 200g", quantity: 1 },
    [
      makeOffer({ name: "Manteiga Aviação Zero Lactose com Sal 200g", price: 10.57 }),
      makeOffer({ name: "Manteiga Aviação com Sal 200g", price: 13.49 }),
    ],
  );
  assert.equal(manteiga.offer?.name, "Manteiga Aviação com Sal 200g");

  const farinha = matchOffer(
    { id: "5", query: "farinha de trigo dona benta 1kg", quantity: 1 },
    [
      makeOffer({ name: "Farinha de Trigo Dona Benta Com Fermento 1kg", price: 2.97 }),
      makeOffer({ name: "Farinha de Trigo Dona Benta Tradicional 1kg", price: 5.29 }),
    ],
  );
  assert.equal(farinha.offer?.name, "Farinha de Trigo Dona Benta Tradicional 1kg");
});

test("matchOffer respeita quando o usuário pede explicitamente uma variante (ex: zero açúcar)", () => {
  const cocaZero = matchOffer(
    { id: "6", query: "refrigerante coca cola zero 2l", quantity: 1 },
    [
      makeOffer({ name: "Refrigerante Coca-Cola Original 2L", price: 8.99 }),
      makeOffer({ name: "Refrigerante Coca-Cola Zero Açúcar 2L", price: 9.97 }),
    ],
  );
  assert.equal(cocaZero.offer?.name, "Refrigerante Coca-Cola Zero Açúcar 2L");
});

test("matchOffer sem equivalente exige todos os termos (ex: marca citada sem EAN)", () => {
  const strict = matchOffer(
    { id: "7", query: "arroz camil 5kg", quantity: 1, allowEquivalent: false },
    [
      makeOffer({ name: "Arroz Prato Fino Tipo 1 5kg", brand: "Prato Fino", price: 19.9 }),
      makeOffer({ name: "Arroz Tio Joao Tipo 1 5kg", brand: "Tio Joao", price: 22.9 }),
    ],
  );
  assert.equal(strict.matchKind, "not_found");
  assert.equal(strict.offer, null);
});

test("matchOffer usa 2ª marca preferida quando a principal não está disponível e retorna alternativas", () => {
  const res = matchOffer(
    {
      id: "8",
      query: "arroz camil 5kg",
      altBrands: ["tio joao", "prato fino"],
      quantity: 1,
      allowEquivalent: false,
    },
    [
      makeOffer({ externalSkuId: "1", name: "Arroz Namorado Tipo 1 5kg", brand: "Namorado", price: 18.5 }),
      makeOffer({ externalSkuId: "2", name: "Arroz Tio Joao Tipo 1 5kg", brand: "Tio Joao", price: 22.9 }),
      makeOffer({ externalSkuId: "3", name: "Arroz Prato Fino Tipo 1 5kg", brand: "Prato Fino", price: 21.0 }),
    ],
  );
  assert.equal(res.offer?.brand, "Tio Joao");
  assert.equal(res.note, "2ª marca (tio joao)");
  assert.equal(res.alternatives?.length, 2);
});

test("matchOffer com preferCheapest ignora marca/EAN e escolhe o mais barato compatível", () => {
  const res = matchOffer(
    {
      id: "8",
      query: "arroz camil 5kg",
      ean: "7896006711155",
      quantity: 1,
      preferCheapest: true,
    },
    [
      makeOffer({ externalSkuId: "1", name: "Arroz Camil Tipo 1 5kg", brand: "Camil", ean: "7896006711155", price: 29.9 }),
      makeOffer({ externalSkuId: "2", name: "Arroz Urbano Tipo 1 5kg", brand: "Urbano", price: 18.4 }),
      makeOffer({ externalSkuId: "3", name: "Arroz Tio Joao Tipo 1 5kg", brand: "Tio Joao", price: 24.5 }),
    ],
  );
  assert.equal(res.offer?.brand, "Urbano");
  assert.equal(res.offer?.price, 18.4);
  assert.equal(res.note, "Mais barato (marca livre)");
});

test("matchOffer encontra equivalente para títulos longos colados de lojas", () => {
  const res = matchOffer(
    {
      id: "9",
      query: "Café Torrado e Moído Extra Forte União 500g | Tenda Atacado",
      quantity: 1,
      allowEquivalent: true,
    },
    [makeOffer({ externalSkuId: "99", name: "Café Pilão Tradicional 500g", brand: "Pilão", price: 24.9 })],
  );
  assert.equal(res.offer?.brand, "Pilão");
  assert.equal(res.matchKind, "equivalent");
});
