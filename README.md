# Comparador de Supermercados — MVP Fase 1 (São Paulo)

Comparador funcional de preços de supermercados com delivery por CEP, normalização de embalagem (R$/kg, R$/L, R$/un), match por EAN/equivalentes com filtro de variantes, cache e histórico em SQLite, simulação de frete e interface web.

## Redes incluídas no piloto (SP)

- **Tenda Atacado** (`src/connectors/tenda.ts`) — API pública própria
- **Atacadão**, **Mambo** e **Oba Hortifruti** (`src/connectors/vtex.ts`) — conector VTEX compartilhado

## Pré-requisitos

- Node.js >= 22.18 (TypeScript nativo, `fetch` e `node:sqlite` embutidos, sem dependências de runtime)

## Como executar localmente

```bash
cd /home/ubuntu/repos/comparador-mercados-poc
npm install
```

### Rodar o servidor web (MVP)

```bash
npm run dev
```

Acesse `http://localhost:3000` (porta configurável via variável `PORT`).

### Rodar testes unitários e checagem de tipos

```bash
npm run typecheck
npm test
```

### Executar comparação via CLI

```bash
npm run compare -- --cep 01310100
npm run compare -- --cep 01310100 --json
```
