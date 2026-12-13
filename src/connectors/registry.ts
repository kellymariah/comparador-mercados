import type { RetailerConnector } from "./base.ts";
import { GpaConnector } from "./gpa.ts";
import { NagumoConnector } from "./nagumo.ts";
import { ShopifyConnector } from "./shopify.ts";
import { TendaConnector } from "./tenda.ts";
import { VtexConnector } from "./vtex.ts";

export function getAllConnectors(): RetailerConnector[] {
  return [
    new TendaConnector(),
    new NagumoConnector(),
    new GpaConnector({
      slug: "extra-mercado",
      name: "Extra Mercado",
      brandCode: "ex",
      originUrl: "https://www.extramercado.com.br",
      imageBaseUrl: "https://static.clubeextra.com.br",
      defaultStoreId: 483,
      supportedStates: ["SP", "RJ", "MG", "DF", "PR", "CE", "PE", "PB", "BA", "GO", "MS"],
    }),
    new GpaConnector({
      slug: "pao-de-acucar",
      name: "Pão de Açúcar",
      brandCode: "pa",
      originUrl: "https://www.paodeacucar.com",
      imageBaseUrl: "https://static.paodeacucar.com",
      defaultStoreId: 461,
      supportedStates: ["SP", "RJ", "MG", "DF", "PR", "CE", "PE", "PB", "PI", "SE", "GO", "MS"],
    }),
    new VtexConnector({
      slug: "giga-atacado",
      name: "Giga Atacado",
      baseUrl: "https://www.gigaatacado.com.br",
      supportedStates: ["SP"],
    }),
    new VtexConnector({
      slug: "atacadao",
      name: "Atacadão",
      baseUrl: "https://www.atacadao.com.br",
      // Nacional (presente em todos os estados)
    }),
    new VtexConnector({
      slug: "sams-club",
      name: "Sam's Club",
      baseUrl: "https://www.samsclub.com.br",
      supportedStates: ["SP", "RJ", "MG", "PR", "SC", "RS", "DF", "GO", "BA", "PE", "CE", "RN", "PB", "SE", "AL", "ES", "MS"],
    }),
    new VtexConnector({
      slug: "mambo",
      name: "Mambo",
      baseUrl: "https://www.mambo.com.br",
      supportedStates: ["SP"],
    }),
    new VtexConnector({
      slug: "oba-hortifruti",
      name: "Oba Hortifruti",
      baseUrl: "https://www.obahortifruti.com.br",
      supportedStates: ["SP", "DF", "GO"],
    }),
    new ShopifyConnector({
      slug: "st-marche",
      name: "St Marche",
      baseUrl: "https://www.marche.com.br",
      supportedStates: ["SP"],
    }),
    new VtexConnector({
      slug: "savegnago",
      name: "Savegnago",
      baseUrl: "https://www.savegnago.com.br",
      supportedStates: ["SP"],
    }),
    new VtexConnector({
      slug: "super-nosso",
      name: "Super Nosso",
      baseUrl: "https://www.supernosso.com",
      supportedStates: ["MG"],
    }),
    new VtexConnector({
      slug: "prezunic",
      name: "Prezunic",
      baseUrl: "https://www.prezunic.com.br",
      supportedStates: ["RJ"],
    }),
    new VtexConnector({
      slug: "hortifruti",
      name: "Hortifruti",
      baseUrl: "https://www.hortifruti.com.br",
      supportedStates: ["RJ", "ES"],
    }),
    new VtexConnector({
      slug: "bistek",
      name: "Bistek",
      baseUrl: "https://www.bistek.com.br",
      supportedStates: ["SC", "RS"],
    }),
    new VtexConnector({
      slug: "angeloni",
      name: "Angeloni",
      baseUrl: "https://www.angeloni.com.br/super",
      supportedStates: ["SC", "PR"],
    }),
    new VtexConnector({
      slug: "super-muffato",
      name: "Super Muffato",
      baseUrl: "https://www.supermuffato.com.br",
      supportedStates: ["PR", "SP"],
    }),
  ];
}

export function getConnectorsForState(state: string): RetailerConnector[] {
  const uf = state.toUpperCase();
  return getAllConnectors().filter(
    (c) => !c.supportedStates || c.supportedStates.includes(uf),
  );
}

/** Backwards-compatible alias used by CLI */
export function getPilotConnectors(): RetailerConnector[] {
  return getConnectorsForState("SP");
}
