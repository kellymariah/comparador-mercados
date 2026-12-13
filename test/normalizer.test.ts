import assert from "node:assert/strict";
import test from "node:test";
import { computeUnitPrice, isPackageCompatible, parsePackage } from "../src/normalizer.ts";

test("parsePackage extrai peso em kg e g corretamente", () => {
  assert.deepEqual(parsePackage("Arroz Branco Camil Tipo 1 5kg"), {
    baseUnit: "kg",
    baseQuantity: 5,
    packCount: 1,
    rawMatch: "5kg",
  });

  assert.deepEqual(parsePackage("Café Pilão Tradicional 500g"), {
    baseUnit: "kg",
    baseQuantity: 0.5,
    packCount: 1,
    rawMatch: "500g",
  });

  assert.deepEqual(parsePackage("Sabão em Pó Omo 1,6kg"), {
    baseUnit: "kg",
    baseQuantity: 1.6,
    packCount: 1,
    rawMatch: "1,6kg",
  });
});

test("parsePackage extrai volume em L, ml e multipacks", () => {
  assert.deepEqual(parsePackage("Óleo de Soja Liza 900ml"), {
    baseUnit: "L",
    baseQuantity: 0.9,
    packCount: 1,
    rawMatch: "900ml",
  });

  assert.deepEqual(parsePackage("Cerveja Heineken Pack 12x350ml"), {
    baseUnit: "L",
    baseQuantity: 4.2,
    packCount: 12,
    rawMatch: "12x350ml",
  });
});

test("parsePackage extrai unidades/rolos e calcula preço por unidade base", () => {
  const pkg = parsePackage("Papel Higiênico Neve 12 Rolos");
  assert.equal(pkg.baseUnit, "un");
  assert.equal(pkg.baseQuantity, 12);
  assert.equal(computeUnitPrice(24, pkg), 2);
});

test("isPackageCompatible bloqueia 5kg vs 1kg e 500g", () => {
  const target5kg = parsePackage("arroz branco 5kg");
  const cand1kg = parsePackage("Arroz Camil 1kg");
  const cand500g = parsePackage("Arroz Tio João 500g");
  const cand5kg = parsePackage("Arroz Namorado 5kg");

  assert.equal(isPackageCompatible(target5kg, cand5kg), true);
  assert.equal(isPackageCompatible(target5kg, cand1kg), false);
  assert.equal(isPackageCompatible(target5kg, cand500g), false);
});
