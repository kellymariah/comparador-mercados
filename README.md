# Comparador de Supermercados

Comparador de preços de supermercados com delivery por CEP, normalização de embalagem (`R$/kg`, `R$/L`, `R$/un`), match por EAN/equivalentes com filtro de variantes, simulação de frete, compra dividida, histórico de preços, alertas, exportação (CSV/WhatsApp) e suporte a **PWA**.

## Redes integradas (14)

- **SP:** Tenda Atacado, Nagumo, Atacadão, Sam's Club, Mambo, Oba Hortifruti, St Marche, Savegnago
- **RJ:** Atacadão, Sam's Club, Prezunic, Hortifruti
- **MG:** Atacadão, Sam's Club, Super Nosso
- **SC / PR:** Atacadão, Sam's Club, Bistek, Angeloni, Super Muffato

## Pré-requisitos

- Node.js >= 22.18 (TypeScript nativo, `fetch` e `node:sqlite` embutidos, sem dependências de runtime)

## Executar localmente

```bash
npm install
npm run dev
```

Acesse `http://localhost:3000` (porta configurável via variável `PORT`).

### Testes e checagem de tipos

```bash
npm run typecheck
npm test
```

### Comparação via CLI

```bash
npm run compare -- --cep 01310100
npm run compare -- --cep 01310100 --json
```

## Deploy com Docker (Hostinger VPS, Render, Railway, Fly.io)

### Hostinger VPS (Docker Compose)

```bash
git clone https://github.com/kellymariah/comparador-mercados.git
cd comparador-mercados
docker compose up -d --build
```

O banco SQLite fica persistido no volume `comparador_data` (`/app/data`). Aponte seu domínio com HTTPS (Nginx Proxy Manager, Caddy ou Traefik) para a porta `3000`.

### Render / Railway / Fly.io

Conecte o repositório GitHub escolhendo deploy via **`Dockerfile`** (healthcheck em `/api/health`).

### Frontend no GitHub Pages (opcional)

Se hospedar apenas `public/` no GitHub Pages, defina `window.API_BASE = "https://sua-api.com"` antes de carregar `app.js` e configure `CORS_ORIGIN` no servidor.

## Empacotar para a Google Play Store (PWA + TWA)

Com o site no ar em HTTPS:

1. Instale o CLI oficial do Google: `npm i -g @bubblewrap/cli`
2. Inicialize a partir do manifest publicado:
   ```bash
   bubblewrap init --manifest=https://SEU-DOMINIO/manifest.json
   bubblewrap build
   ```
3. Publique o arquivo `.aab` gerado no Google Play Console e hospede o `assetlinks.json` em `public/.well-known/assetlinks.json`.
