import type { CepInfo } from "./types.ts";

export function sanitizeCep(input: string): string {
  const digits = input.replace(/\D/g, "");
  if (digits.length !== 8) {
    throw new Error(`CEP inválido: "${input}". Informe 8 dígitos (ex: 01310100).`);
  }
  return digits;
}

export async function lookupCep(rawCep: string): Promise<CepInfo> {
  const cep = sanitizeCep(rawCep);
  const res = await fetch(`https://viacep.com.br/ws/${cep}/json/`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });

  if (!res.ok) {
    throw new Error(`Falha ao consultar ViaCEP (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as {
    erro?: boolean;
    localidade?: string;
    uf?: string;
    bairro?: string;
    logradouro?: string;
  };

  if (data.erro) {
    throw new Error(`CEP ${cep} não encontrado na base dos Correios/ViaCEP.`);
  }

  return {
    cep,
    city: data.localidade ?? "",
    state: data.uf ?? "",
    neighborhood: data.bairro ?? "",
    street: data.logradouro ?? "",
  };
}
