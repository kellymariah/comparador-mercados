import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { extname, resolve } from "node:path";
import {
  checkRateLimit,
  createAntiBotChallenge,
  sendVerificationEmail,
  verifyAntiBotChallenge,
} from "./auth-security.ts";
import { lookupCep } from "./cep.ts";
import { compareBasket, computeSplitBasket, resolveRegionCached } from "./comparator.ts";
import { getConnectorsForState } from "./connectors/registry.ts";
import { LocalStorage, type SavedList, UnverifiedAccountError } from "./storage.ts";
import type { BasketItem, ProductOffer } from "./types.ts";

const PORT = Number(process.env.PORT || 3000);
const CORS_ORIGIN = process.env.CORS_ORIGIN || "*";
const PUBLIC_DIR = resolve(process.cwd(), "public");
const PRESET_PATH = resolve(process.cwd(), "data/cesta-sp.json");

const storage = new LocalStorage();

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": CORS_ORIGIN,
    "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  });
  res.end(body);
}

function getClientIp(req: IncomingMessage): string {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.trim()) {
    return fwd.split(",")[0].trim();
  }
  return req.socket.remoteAddress || "unknown";
}

function getBearerToken(req: IncomingMessage): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) return null;
  return header.slice(7).trim() || null;
}

function readJsonBody<T>(req: IncomingMessage): Promise<T> {
  return new Promise((resolvePromise, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > 512 * 1024) {
        reject(new Error("Payload muito grande"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const text = Buffer.concat(chunks).toString("utf-8");
        resolvePromise(JSON.parse(text || "{}") as T);
      } catch {
        reject(new Error("JSON inválido no corpo da requisição"));
      }
    });
    req.on("error", reject);
  });
}

function serveStatic(res: ServerResponse, urlPath: string) {
  const cleanPath = urlPath === "/" ? "/index.html" : urlPath;
  const fullPath = resolve(PUBLIC_DIR, `.${cleanPath}`);
  if (!fullPath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  try {
    const content = readFileSync(fullPath);
    const ext = extname(fullPath);
    const headers: Record<string, string> = {
      "Content-Type": MIME_TYPES[ext] ?? "application/octet-stream",
    };
    if (cleanPath === "/sw.js") {
      headers["Cache-Control"] = "no-cache";
    }
    res.writeHead(200, headers);
    res.end(content);
  } catch {
    res.writeHead(404);
    res.end("Not Found");
  }
}

async function handleApi(req: IncomingMessage, res: ServerResponse, url: URL) {
  const method = req.method ?? "GET";
  const path = url.pathname;

  try {
    if (method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Origin": CORS_ORIGIN,
        "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
      });
      res.end();
      return;
    }

    const authToken = getBearerToken(req);
    const currentUser = storage.getUserByToken(authToken);

    // GET /api/health
    if (method === "GET" && path === "/api/health") {
      sendJson(res, 200, { ok: true, timestamp: new Date().toISOString() });
      return;
    }

    // GET /api/auth/challenge (anti-bot math challenge)
    if (method === "GET" && path === "/api/auth/challenge") {
      sendJson(res, 200, createAntiBotChallenge());
      return;
    }

    // POST /api/auth/register
    if (method === "POST" && path === "/api/auth/register") {
      const ip = getClientIp(req);
      const rl = checkRateLimit(`register:${ip}`, 10, 15 * 60 * 1000);
      if (!rl.allowed) {
        sendJson(res, 429, {
          error: `Muitas tentativas de cadastro. Aguarde ${rl.retryAfterSec}s e tente novamente.`,
        });
        return;
      }

      const body = await readJsonBody<{
        name?: string;
        email?: string;
        password?: string;
        defaultCep?: string;
        challengeToken?: string;
        challengeAnswer?: string;
        website?: string; // honeypot
      }>(req);

      if (body.website && body.website.trim().length > 0) {
        sendJson(res, 400, { error: "Cadastro bloqueado pela proteção anti-robô." });
        return;
      }

      const challengeCheck = verifyAntiBotChallenge(body.challengeToken, body.challengeAnswer);
      if (!challengeCheck.ok) {
        sendJson(res, 400, { error: challengeCheck.error || "Verificação anti-robô inválida." });
        return;
      }

      try {
        const { user, verificationCode } = storage.registerUser({
          name: body.name ?? "",
          email: body.email ?? "",
          password: body.password ?? "",
          defaultCep: body.defaultCep ?? null,
        });
        const mail = await sendVerificationEmail({
          to: user.email,
          name: user.name,
          code: verificationCode,
        });
        sendJson(res, 200, {
          requiresVerification: true,
          email: user.email,
          emailDelivery: mail.delivery,
          ...(mail.delivery === "preview" ? { devCode: verificationCode } : {}),
        });
      } catch (err) {
        if (err instanceof UnverifiedAccountError) {
          const resent = storage.resendVerificationCode(err.email);
          const mail = await sendVerificationEmail({
            to: resent.user.email,
            name: resent.user.name,
            code: resent.verificationCode,
          });
          sendJson(res, 200, {
            requiresVerification: true,
            email: resent.user.email,
            emailDelivery: mail.delivery,
            ...(mail.delivery === "preview" ? { devCode: resent.verificationCode } : {}),
          });
          return;
        }
        throw err;
      }
      return;
    }

    // POST /api/auth/verify
    if (method === "POST" && path === "/api/auth/verify") {
      const ip = getClientIp(req);
      const rl = checkRateLimit(`verify:${ip}`, 15, 15 * 60 * 1000);
      if (!rl.allowed) {
        sendJson(res, 429, {
          error: `Muitas tentativas de confirmação. Aguarde ${rl.retryAfterSec}s e tente novamente.`,
        });
        return;
      }
      const body = await readJsonBody<{ email?: string; code?: string }>(req);
      const { user, token } = storage.verifyAccount(body.email ?? "", body.code ?? "");
      sendJson(res, 200, { user, token });
      return;
    }

    // POST /api/auth/resend-code
    if (method === "POST" && path === "/api/auth/resend-code") {
      const ip = getClientIp(req);
      const rl = checkRateLimit(`resend:${ip}`, 5, 10 * 60 * 1000);
      if (!rl.allowed) {
        sendJson(res, 429, {
          error: `Aguarde ${rl.retryAfterSec}s antes de pedir um novo código.`,
        });
        return;
      }
      const body = await readJsonBody<{ email?: string }>(req);
      const { user, verificationCode } = storage.resendVerificationCode(body.email ?? "");
      const mail = await sendVerificationEmail({
        to: user.email,
        name: user.name,
        code: verificationCode,
      });
      sendJson(res, 200, {
        ok: true,
        email: user.email,
        emailDelivery: mail.delivery,
        ...(mail.delivery === "preview" ? { devCode: verificationCode } : {}),
      });
      return;
    }

    // POST /api/auth/login
    if (method === "POST" && path === "/api/auth/login") {
      const ip = getClientIp(req);
      const rl = checkRateLimit(`login:${ip}`, 20, 15 * 60 * 1000);
      if (!rl.allowed) {
        sendJson(res, 429, {
          error: `Muitas tentativas de login. Aguarde ${rl.retryAfterSec}s e tente novamente.`,
        });
        return;
      }
      const body = await readJsonBody<{ email?: string; password?: string }>(req);
      try {
        const { user, token } = storage.loginUser(body.email ?? "", body.password ?? "");
        sendJson(res, 200, { user, token });
      } catch (err) {
        if (err instanceof UnverifiedAccountError) {
          sendJson(res, 403, {
            error: err.message,
            requiresVerification: true,
            email: err.email,
          });
          return;
        }
        throw err;
      }
      return;
    }

    // GET /api/auth/me
    if (method === "GET" && path === "/api/auth/me") {
      if (!currentUser) {
        sendJson(res, 401, { error: "Não autenticado." });
        return;
      }
      sendJson(res, 200, { user: currentUser });
      return;
    }

    // POST /api/auth/logout
    if (method === "POST" && path === "/api/auth/logout") {
      if (authToken) storage.logoutSession(authToken);
      sendJson(res, 200, { ok: true });
      return;
    }

    // DELETE /api/auth/account
    if (method === "DELETE" && path === "/api/auth/account") {
      if (!currentUser) {
        sendJson(res, 401, { error: "Faça login para excluir sua conta." });
        return;
      }
      storage.deleteAccount(currentUser.id);
      sendJson(res, 200, { deleted: true });
      return;
    }

    // GET /api/cep/:cep
    if (method === "GET" && path.startsWith("/api/cep/")) {
      const rawCep = decodeURIComponent(path.slice("/api/cep/".length));
      const cepInfo = await lookupCep(rawCep);
      const connectors = getConnectorsForState(cepInfo.state);
      const regions = await Promise.all(
        connectors.map((c) => resolveRegionCached(c, cepInfo, { storage })),
      );
      sendJson(res, 200, { cepInfo, regions });
      return;
    }

    // GET /api/preset/cesta-sp
    if (method === "GET" && path === "/api/preset/cesta-sp") {
      const items = JSON.parse(readFileSync(PRESET_PATH, "utf-8")) as BasketItem[];
      sendJson(res, 200, { items });
      return;
    }

    // GET /api/search?cep=01310100&q=arroz
    if (method === "GET" && path === "/api/search") {
      const cep = url.searchParams.get("cep") || "01310100";
      const q = (url.searchParams.get("q") || "").trim();
      if (q.length < 2) {
        sendJson(res, 200, { suggestions: [] });
        return;
      }

      const cepInfo = await lookupCep(cep);
      const connectors = getConnectorsForState(cepInfo.state).slice(0, 2);
      const allOffers = await Promise.all(
        connectors.map(async (c) => {
          const region = await resolveRegionCached(c, cepInfo, { storage });
          if (!region.available) return [];
          return c.searchCandidates(region, { id: "search", query: q, quantity: 1 });
        }),
      );

      const seen = new Set<string>();
      const suggestions: Array<{
        name: string;
        brand: string | null;
        ean: string | null;
        imageUrl: string | null;
        samplePrice: number;
        sampleRetailer: string;
        pkgLabel: string;
      }> = [];

      for (const list of allOffers) {
        for (const o of list) {
          if (!o.available || o.price <= 0) continue;
          const key = o.ean ? `ean:${o.ean}` : `name:${o.name.toLowerCase().slice(0, 40)}`;
          if (seen.has(key)) continue;
          seen.add(key);
          suggestions.push({
            name: o.name,
            brand: o.brand,
            ean: o.ean,
            imageUrl: o.imageUrl ?? null,
            samplePrice: o.price,
            sampleRetailer: o.retailerName,
            pkgLabel: o.pkg.rawMatch ?? `${o.pkg.baseQuantity} ${o.pkg.baseUnit}`,
          });
          if (suggestions.length >= 10) break;
        }
      }

      sendJson(res, 200, { suggestions });
      return;
    }

    // POST /api/compare
    if (method === "POST" && path === "/api/compare") {
      const body = await readJsonBody<{
        cep?: string;
        items?: BasketItem[];
        forceRefresh?: boolean;
      }>(req);

      if (!body.cep) {
        sendJson(res, 400, { error: "Informe o CEP." });
        return;
      }
      if (!Array.isArray(body.items) || body.items.length === 0) {
        sendJson(res, 400, { error: "Adicione pelo menos 1 item na lista de compras." });
        return;
      }

      const cepInfo = await lookupCep(body.cep);
      const connectors = getConnectorsForState(cepInfo.state);
      const allResults = await compareBasket(connectors, cepInfo, body.items, {
        storage,
        forceRefresh: Boolean(body.forceRefresh),
      });

      const activeResults = allResults.filter((r) => r.region.available);
      const results = activeResults.length > 0 ? activeResults : allResults;
      const splitBasket = computeSplitBasket(body.items, results);

      const matchedOffers: ProductOffer[] = [];
      for (const r of results) {
        for (const m of r.items) {
          if (m.offer) matchedOffers.push(m.offer);
        }
      }
      const triggeredAlerts = storage.evaluateAlerts(matchedOffers, cepInfo.cep, currentUser?.id ?? null);

      sendJson(res, 200, {
        cepInfo,
        allRegions: allResults.map((r) => r.region),
        results,
        splitBasket,
        triggeredAlerts,
        comparedAt: new Date().toISOString(),
      });
      return;
    }

    // GET /api/history?ean=...
    if (method === "GET" && path === "/api/history") {
      const ean = url.searchParams.get("ean") || "";
      if (!ean) {
        sendJson(res, 400, { error: "Informe o parâmetro ean." });
        return;
      }
      sendJson(res, 200, { points: storage.getPriceHistory(ean) });
      return;
    }

    // GET /api/alerts
    if (method === "GET" && path === "/api/alerts") {
      sendJson(res, 200, { alerts: storage.listAlerts(currentUser?.id ?? null) });
      return;
    }

    // POST /api/alerts
    if (method === "POST" && path === "/api/alerts") {
      const body = await readJsonBody<{
        query?: string;
        ean?: string | null;
        cep?: string;
        targetPrice?: number;
      }>(req);
      if (!body.query || !body.cep || !body.targetPrice || body.targetPrice <= 0) {
        sendJson(res, 400, { error: "Informe query, cep e targetPrice > 0." });
        return;
      }
      const alert = storage.createAlert(
        {
          query: body.query,
          ean: body.ean ?? null,
          cep: body.cep,
          targetPrice: Number(body.targetPrice),
        },
        currentUser?.id ?? null,
      );
      sendJson(res, 200, { alert });
      return;
    }

    // DELETE /api/alerts/:id
    if (method === "DELETE" && path.startsWith("/api/alerts/")) {
      const id = decodeURIComponent(path.slice("/api/alerts/".length));
      storage.deleteAlert(id, currentUser?.id ?? null);
      sendJson(res, 200, { deleted: true });
      return;
    }

    // GET /api/lists
    if (method === "GET" && path === "/api/lists") {
      sendJson(res, 200, { lists: storage.listSavedLists(currentUser?.id ?? null) });
      return;
    }

    // POST /api/lists
    if (method === "POST" && path === "/api/lists") {
      const body = await readJsonBody<Partial<SavedList>>(req);
      if (!body.name || !body.cep || !Array.isArray(body.items)) {
        sendJson(res, 400, { error: "Informe name, cep e items." });
        return;
      }
      const saved = storage.saveList(
        {
          id: body.id || `list-${Date.now()}`,
          name: body.name,
          cep: body.cep,
          items: body.items,
          updatedAt: new Date().toISOString(),
        },
        currentUser?.id ?? null,
      );
      sendJson(res, 200, { list: saved });
      return;
    }

    // DELETE /api/lists/:id
    if (method === "DELETE" && path.startsWith("/api/lists/")) {
      const id = decodeURIComponent(path.slice("/api/lists/".length));
      storage.deleteList(id, currentUser?.id ?? null);
      sendJson(res, 200, { deleted: true });
      return;
    }

    sendJson(res, 404, { error: "Rota não encontrada" });
  } catch (err) {
    sendJson(res, 400, {
      error: err instanceof Error ? err.message : "Erro ao processar requisição",
    });
  }
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
  if (url.pathname.startsWith("/api/")) {
    void handleApi(req, res, url);
    return;
  }
  serveStatic(res, url.pathname);
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Comparador de Mercados MVP rodando em http://localhost:${PORT}`);
});
