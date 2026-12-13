# Comparador de Supermercados

Comparador de preços de supermercados com delivery por CEP, normalização de embalagem (`R$/kg`, `R$/L`, `R$/un`), match por EAN/equivalentes com filtro de variantes, simulação de frete, compra dividida, histórico de preços, alertas, exportação (CSV/WhatsApp) e suporte a **PWA**.

## Redes integradas (17)

- **SP:** Tenda Atacado, Giga Atacado, Nagumo, Extra Mercado, Pão de Açúcar, Atacadão, Sam's Club, Mambo, Oba Hortifruti, St Marche, Savegnago
- **RJ:** Extra Mercado, Pão de Açúcar, Atacadão, Sam's Club, Prezunic, Hortifruti
- **MG:** Extra Mercado, Pão de Açúcar, Atacadão, Sam's Club, Super Nosso
- **SC / PR:** Extra Mercado (PR), Pão de Açúcar (PR), Atacadão, Sam's Club, Bistek, Angeloni, Super Muffato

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

### Hostinger Compartilhada (frontend) + Render Grátis (backend)

1. **Backend no Render (grátis):**
   - Acesse [dashboard.render.com](https://dashboard.render.com) → **New** → **Blueprint** → selecione o repositório `kellymariah/comparador-mercados`.
   - O Render detecta automaticamente o `render.yaml` e sobe o backend em uma URL HTTPS (ex.: `https://comparador-mercados.onrender.com`).
2. **Frontend na Hostinger (seu domínio):**
   - Abra `public/config.js` e coloque a URL gerada pelo Render:
     ```js
     window.API_BASE = "https://comparador-mercados.onrender.com";
     ```
   - Envie todos os arquivos de dentro de `public/` para a pasta `public_html/` da Hostinger.

### Render / Railway / Fly.io (completo)

Conecte o repositório GitHub escolhendo deploy via **`Dockerfile`** ou **`render.yaml`** (healthcheck em `/api/health`).

### Frontend no GitHub Pages (opcional)

Edite `public/config.js` com a URL da sua API e publique a pasta `public/` no GitHub Pages.

## Empacotar para a Google Play Store (PWA + TWA)

Com o site no ar em HTTPS:

1. Instale o CLI oficial do Google: `npm i -g @bubblewrap/cli`
2. Inicialize a partir do manifest publicado:
   ```bash
   bubblewrap init --manifest=https://SEU-DOMINIO/manifest.json
   bubblewrap build
   ```
3. Publique o arquivo `.aab` gerado no Google Play Console e hospede o `assetlinks.json` em `public/.well-known/assetlinks.json`.
