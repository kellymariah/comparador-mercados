import { randomBytes, randomInt, scryptSync, timingSafeEqual } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { BasketItem, ProductOffer, StoreRegion } from "./types.ts";

const DEFAULT_DB_PATH = resolve(process.cwd(), "data/comparador.sqlite");
const REGION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const SEARCH_TTL_MS = 3 * 60 * 60 * 1000; // 3 hours
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const VERIFICATION_TTL_MS = 30 * 60 * 1000; // 30 minutes

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  defaultCep: string | null;
  verified: boolean;
  createdAt: string;
}

export class UnverifiedAccountError extends Error {
  email: string;
  constructor(email: string) {
    super("Conta ainda não confirmada. Digite o código de 6 dígitos para ativar sua conta.");
    this.name = "UnverifiedAccountError";
    this.email = email;
  }
}

function generateVerificationCode(): string {
  return String(randomInt(100000, 1000000));
}

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(":");
  if (!salt || !keyHex) return false;
  const derived = scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== storedBuf.length) return false;
  return timingSafeEqual(derived, storedBuf);
}

export interface PriceHistoryPoint {
  retailerSlug: string;
  retailerName: string;
  ean: string;
  skuName: string;
  price: number;
  unitPrice: number;
  baseUnit: string;
  isPromo: boolean;
  recordedDate: string;
  collectedAt: string;
}

export interface SavedList {
  id: string;
  name: string;
  cep: string;
  items: BasketItem[];
  updatedAt: string;
}

export interface PriceAlert {
  id: string;
  query: string;
  ean: string | null;
  cep: string;
  targetPrice: number;
  active: boolean;
  createdAt: string;
}

export interface TriggeredAlert {
  alert: PriceAlert;
  retailerName: string;
  productName: string;
  currentPrice: number;
  url: string;
}

export class LocalStorage {
  private readonly db: DatabaseSync;

  constructor(dbPath = DEFAULT_DB_PATH) {
    mkdirSync(dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.init();
  }

  private init() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS region_cache (
        retailer_slug TEXT NOT NULL,
        cep TEXT NOT NULL,
        region_json TEXT NOT NULL,
        cached_at INTEGER NOT NULL,
        PRIMARY KEY (retailer_slug, cep)
      );

      CREATE TABLE IF NOT EXISTS search_cache (
        retailer_slug TEXT NOT NULL,
        region_key TEXT NOT NULL,
        query_key TEXT NOT NULL,
        offers_json TEXT NOT NULL,
        cached_at INTEGER NOT NULL,
        PRIMARY KEY (retailer_slug, region_key, query_key)
      );

      CREATE TABLE IF NOT EXISTS price_history (
        retailer_slug TEXT NOT NULL,
        retailer_name TEXT NOT NULL,
        ean TEXT NOT NULL,
        sku_name TEXT NOT NULL,
        cep_prefix TEXT NOT NULL,
        recorded_date TEXT NOT NULL,
        price REAL NOT NULL,
        unit_price REAL NOT NULL,
        base_unit TEXT NOT NULL,
        is_promo INTEGER NOT NULL DEFAULT 0,
        collected_at TEXT NOT NULL,
        PRIMARY KEY (retailer_slug, ean, cep_prefix, recorded_date)
      );

      CREATE TABLE IF NOT EXISTS saved_lists (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        name TEXT NOT NULL,
        cep TEXT NOT NULL,
        items_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS price_alerts (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        query TEXT NOT NULL,
        ean TEXT,
        cep TEXT NOT NULL,
        target_price REAL NOT NULL,
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        default_cep TEXT,
        verified INTEGER NOT NULL DEFAULT 1,
        verification_code TEXT,
        verification_expires_at INTEGER,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        expires_at INTEGER NOT NULL
      );
    `);

    // Safe migration for existing SQLite databases created before user accounts / verification
    this.ensureColumn("saved_lists", "user_id", "TEXT");
    this.ensureColumn("price_alerts", "user_id", "TEXT");
    this.ensureColumn("users", "verified", "INTEGER NOT NULL DEFAULT 1");
    this.ensureColumn("users", "verification_code", "TEXT");
    this.ensureColumn("users", "verification_expires_at", "INTEGER");
  }

  private ensureColumn(table: string, column: string, definition: string) {
    const cols = this.db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === column)) {
      this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  }

  registerUser(input: {
    name: string;
    email: string;
    password: string;
    defaultCep?: string | null;
  }): { user: UserAccount; verificationCode: string } {
    const name = input.name.trim();
    const email = input.email.trim().toLowerCase();
    const password = input.password;
    if (name.length < 2) throw new Error("Informe um nome com pelo menos 2 caracteres.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Informe um e-mail válido.");
    if (password.length < 6) throw new Error("A senha deve ter pelo menos 6 caracteres.");

    const existing = this.db
      .prepare("SELECT id, verified FROM users WHERE email = ?")
      .get(email) as { id: string; verified: number } | undefined;
    if (existing) {
      if (existing.verified === 0) {
        throw new UnverifiedAccountError(email);
      }
      throw new Error("Já existe uma conta cadastrada com este e-mail.");
    }

    const user: UserAccount = {
      id: `usr-${Date.now()}-${randomBytes(4).toString("hex")}`,
      name,
      email,
      defaultCep: input.defaultCep ? input.defaultCep.replace(/\D/g, "") || null : null,
      verified: false,
      createdAt: new Date().toISOString(),
    };
    const passwordHash = hashPassword(password);
    const verificationCode = generateVerificationCode();
    const expiresAt = Date.now() + VERIFICATION_TTL_MS;
    this.db
      .prepare(
        `INSERT INTO users (id, name, email, password_hash, default_cep, verified, verification_code, verification_expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)`,
      )
      .run(
        user.id,
        user.name,
        user.email,
        passwordHash,
        user.defaultCep,
        verificationCode,
        expiresAt,
        user.createdAt,
      );

    return { user, verificationCode };
  }

  verifyAccount(emailRaw: string, codeRaw: string): { user: UserAccount; token: string } {
    const email = emailRaw.trim().toLowerCase();
    const code = codeRaw.replace(/\D/g, "");
    if (code.length !== 6) {
      throw new Error("Informe o código de confirmação de 6 dígitos.");
    }

    const row = this.db
      .prepare(
        `SELECT id, name, email, default_cep, verified, verification_code, verification_expires_at, created_at
         FROM users WHERE email = ?`,
      )
      .get(email) as
      | {
          id: string;
          name: string;
          email: string;
          default_cep: string | null;
          verified: number;
          verification_code: string | null;
          verification_expires_at: number | null;
          created_at: string;
        }
      | undefined;

    if (!row) throw new Error("Conta não encontrada para este e-mail.");
    if (row.verified === 1) {
      const user: UserAccount = {
        id: row.id,
        name: row.name,
        email: row.email,
        defaultCep: row.default_cep,
        verified: true,
        createdAt: row.created_at,
      };
      return { user, token: this.createSession(user.id) };
    }

    if (!row.verification_code || !row.verification_expires_at || Date.now() > row.verification_expires_at) {
      throw new Error("Código expirado. Clique em 'Reenviar código' para gerar um novo.");
    }

    const expectedBuf = Buffer.from(row.verification_code, "utf8");
    const gotBuf = Buffer.from(code, "utf8");
    if (expectedBuf.length !== gotBuf.length || !timingSafeEqual(expectedBuf, gotBuf)) {
      throw new Error("Código de confirmação incorreto.");
    }

    this.db
      .prepare("UPDATE users SET verified = 1, verification_code = NULL, verification_expires_at = NULL WHERE id = ?")
      .run(row.id);

    const user: UserAccount = {
      id: row.id,
      name: row.name,
      email: row.email,
      defaultCep: row.default_cep,
      verified: true,
      createdAt: row.created_at,
    };
    return { user, token: this.createSession(user.id) };
  }

  resendVerificationCode(emailRaw: string): { user: UserAccount; verificationCode: string } {
    const email = emailRaw.trim().toLowerCase();
    const row = this.db
      .prepare("SELECT id, name, email, default_cep, verified, created_at FROM users WHERE email = ?")
      .get(email) as
      | {
          id: string;
          name: string;
          email: string;
          default_cep: string | null;
          verified: number;
          created_at: string;
        }
      | undefined;

    if (!row) throw new Error("Conta não encontrada para este e-mail.");
    if (row.verified === 1) throw new Error("Esta conta já está confirmada. Faça login.");

    const verificationCode = generateVerificationCode();
    const expiresAt = Date.now() + VERIFICATION_TTL_MS;
    this.db
      .prepare("UPDATE users SET verification_code = ?, verification_expires_at = ? WHERE id = ?")
      .run(verificationCode, expiresAt, row.id);

    return {
      user: {
        id: row.id,
        name: row.name,
        email: row.email,
        defaultCep: row.default_cep,
        verified: false,
        createdAt: row.created_at,
      },
      verificationCode,
    };
  }

  loginUser(emailRaw: string, password: string): { user: UserAccount; token: string } {
    const email = emailRaw.trim().toLowerCase();
    const row = this.db
      .prepare("SELECT id, name, email, password_hash, default_cep, verified, created_at FROM users WHERE email = ?")
      .get(email) as
      | {
          id: string;
          name: string;
          email: string;
          password_hash: string;
          default_cep: string | null;
          verified: number;
          created_at: string;
        }
      | undefined;

    if (!row || !verifyPassword(password, row.password_hash)) {
      throw new Error("E-mail ou senha inválidos.");
    }

    if (row.verified === 0) {
      throw new UnverifiedAccountError(row.email);
    }

    const user: UserAccount = {
      id: row.id,
      name: row.name,
      email: row.email,
      defaultCep: row.default_cep,
      verified: true,
      createdAt: row.created_at,
    };
    const token = this.createSession(user.id);
    return { user, token };
  }

  private createSession(userId: string): string {
    const token = randomBytes(32).toString("hex");
    const now = new Date().toISOString();
    const expiresAt = Date.now() + SESSION_TTL_MS;
    this.db
      .prepare("INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)")
      .run(token, userId, now, expiresAt);
    return token;
  }

  getUserByToken(token: string | null | undefined): UserAccount | null {
    if (!token) return null;
    const row = this.db
      .prepare(
        `SELECT u.id, u.name, u.email, u.default_cep, u.verified, u.created_at, s.expires_at
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token = ?`,
      )
      .get(token) as
      | {
          id: string;
          name: string;
          email: string;
          default_cep: string | null;
          verified: number;
          created_at: string;
          expires_at: number;
        }
      | undefined;

    if (!row) return null;
    if (row.expires_at < Date.now() || row.verified === 0) {
      this.db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
      return null;
    }
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      defaultCep: row.default_cep,
      verified: true,
      createdAt: row.created_at,
    };
  }

  logoutSession(token: string) {
    this.db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
  }

  deleteAccount(userId: string) {
    this.db.exec("BEGIN");
    try {
      this.db.prepare("DELETE FROM saved_lists WHERE user_id = ?").run(userId);
      this.db.prepare("DELETE FROM price_alerts WHERE user_id = ?").run(userId);
      this.db.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
      this.db.prepare("DELETE FROM users WHERE id = ?").run(userId);
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  getCachedRegion(retailerSlug: string, cep: string): StoreRegion | null {
    const stmt = this.db.prepare(
      "SELECT region_json, cached_at FROM region_cache WHERE retailer_slug = ? AND cep = ?",
    );
    const row = stmt.get(retailerSlug, cep) as { region_json: string; cached_at: number } | undefined;
    if (!row) return null;
    if (Date.now() - row.cached_at > REGION_TTL_MS) return null;
    return JSON.parse(row.region_json) as StoreRegion;
  }

  setCachedRegion(region: StoreRegion) {
    const stmt = this.db.prepare(
      `INSERT INTO region_cache (retailer_slug, cep, region_json, cached_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT (retailer_slug, cep) DO UPDATE SET region_json = excluded.region_json, cached_at = excluded.cached_at`,
    );
    stmt.run(region.retailerSlug, region.cep, JSON.stringify(region), Date.now());
  }

  getCachedSearch(
    retailerSlug: string,
    regionKey: string,
    queryKey: string,
  ): { offers: ProductOffer[]; cachedAt: string } | null {
    const stmt = this.db.prepare(
      "SELECT offers_json, cached_at FROM search_cache WHERE retailer_slug = ? AND region_key = ? AND query_key = ?",
    );
    const row = stmt.get(retailerSlug, regionKey, queryKey) as
      | { offers_json: string; cached_at: number }
      | undefined;
    if (!row) return null;
    if (Date.now() - row.cached_at > SEARCH_TTL_MS) return null;
    return {
      offers: JSON.parse(row.offers_json) as ProductOffer[],
      cachedAt: new Date(row.cached_at).toISOString(),
    };
  }

  setCachedSearch(retailerSlug: string, regionKey: string, queryKey: string, offers: ProductOffer[]) {
    const stmt = this.db.prepare(
      `INSERT INTO search_cache (retailer_slug, region_key, query_key, offers_json, cached_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (retailer_slug, region_key, query_key)
       DO UPDATE SET offers_json = excluded.offers_json, cached_at = excluded.cached_at`,
    );
    stmt.run(retailerSlug, regionKey, queryKey, JSON.stringify(offers), Date.now());
  }

  recordPriceHistory(offer: ProductOffer, cep: string) {
    if (!offer.ean || offer.price <= 0) return;
    const cleanEan = offer.ean.replace(/\D/g, "");
    if (cleanEan.length < 8) return;
    const cepPrefix = cep.slice(0, 5);
    const recordedDate = offer.collectedAt.slice(0, 10);

    const stmt = this.db.prepare(
      `INSERT INTO price_history
        (retailer_slug, retailer_name, ean, sku_name, cep_prefix, recorded_date, price, unit_price, base_unit, is_promo, collected_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (retailer_slug, ean, cep_prefix, recorded_date)
       DO UPDATE SET price = excluded.price, unit_price = excluded.unit_price, is_promo = excluded.is_promo, collected_at = excluded.collected_at`,
    );
    stmt.run(
      offer.retailerSlug,
      offer.retailerName,
      cleanEan,
      offer.name,
      cepPrefix,
      recordedDate,
      offer.price,
      offer.unitPrice,
      offer.pkg.baseUnit,
      offer.isPromo ? 1 : 0,
      offer.collectedAt,
    );
  }

  getPriceHistory(ean: string): PriceHistoryPoint[] {
    const cleanEan = ean.replace(/\D/g, "");
    const stmt = this.db.prepare(
      `SELECT retailer_slug, retailer_name, ean, sku_name, price, unit_price, base_unit, is_promo, recorded_date, collected_at
       FROM price_history
       WHERE ean = ?
       ORDER BY recorded_date DESC, price ASC
       LIMIT 100`,
    );
    const rows = stmt.all(cleanEan) as Array<{
      retailer_slug: string;
      retailer_name: string;
      ean: string;
      sku_name: string;
      price: number;
      unit_price: number;
      base_unit: string;
      is_promo: number;
      recorded_date: string;
      collected_at: string;
    }>;

    return rows.map((r) => ({
      retailerSlug: r.retailer_slug,
      retailerName: r.retailer_name,
      ean: r.ean,
      skuName: r.sku_name,
      price: r.price,
      unitPrice: r.unit_price,
      baseUnit: r.base_unit,
      isPromo: r.is_promo === 1,
      recordedDate: r.recorded_date,
      collectedAt: r.collected_at,
    }));
  }

  listSavedLists(userId: string | null = null): SavedList[] {
    const stmt = userId
      ? this.db.prepare(
          "SELECT id, name, cep, items_json, updated_at FROM saved_lists WHERE user_id = ? ORDER BY updated_at DESC LIMIT 20",
        )
      : this.db.prepare(
          "SELECT id, name, cep, items_json, updated_at FROM saved_lists WHERE user_id IS NULL ORDER BY updated_at DESC LIMIT 20",
        );
    const rows = (userId ? stmt.all(userId) : stmt.all()) as Array<{
      id: string;
      name: string;
      cep: string;
      items_json: string;
      updated_at: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      cep: r.cep,
      items: JSON.parse(r.items_json) as BasketItem[],
      updatedAt: r.updated_at,
    }));
  }

  saveList(list: SavedList, userId: string | null = null): SavedList {
    const updatedAt = new Date().toISOString();
    const stmt = this.db.prepare(
      `INSERT INTO saved_lists (id, user_id, name, cep, items_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET name = excluded.name, cep = excluded.cep, items_json = excluded.items_json, updated_at = excluded.updated_at`,
    );
    stmt.run(list.id, userId, list.name, list.cep, JSON.stringify(list.items), updatedAt);
    return { ...list, updatedAt };
  }

  deleteList(id: string, userId: string | null = null) {
    if (userId) {
      this.db.prepare("DELETE FROM saved_lists WHERE id = ? AND user_id = ?").run(id, userId);
    } else {
      this.db.prepare("DELETE FROM saved_lists WHERE id = ? AND user_id IS NULL").run(id);
    }
  }

  listAlerts(userId: string | null = null): PriceAlert[] {
    const stmt = userId
      ? this.db.prepare(
          "SELECT id, query, ean, cep, target_price, active, created_at FROM price_alerts WHERE active = 1 AND user_id = ? ORDER BY created_at DESC LIMIT 50",
        )
      : this.db.prepare(
          "SELECT id, query, ean, cep, target_price, active, created_at FROM price_alerts WHERE active = 1 AND user_id IS NULL ORDER BY created_at DESC LIMIT 50",
        );
    const rows = (userId ? stmt.all(userId) : stmt.all()) as Array<{
      id: string;
      query: string;
      ean: string | null;
      cep: string;
      target_price: number;
      active: number;
      created_at: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      query: r.query,
      ean: r.ean,
      cep: r.cep,
      targetPrice: r.target_price,
      active: r.active === 1,
      createdAt: r.created_at,
    }));
  }

  createAlert(
    input: { query: string; ean?: string | null; cep: string; targetPrice: number },
    userId: string | null = null,
  ): PriceAlert {
    const alert: PriceAlert = {
      id: `alert-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      query: input.query.trim(),
      ean: input.ean ? input.ean.replace(/\D/g, "") : null,
      cep: input.cep.replace(/\D/g, ""),
      targetPrice: input.targetPrice,
      active: true,
      createdAt: new Date().toISOString(),
    };
    this.db
      .prepare(
        `INSERT INTO price_alerts (id, user_id, query, ean, cep, target_price, active, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
      )
      .run(alert.id, userId, alert.query, alert.ean, alert.cep, alert.targetPrice, alert.createdAt);
    return alert;
  }

  deleteAlert(id: string, userId: string | null = null) {
    if (userId) {
      this.db.prepare("DELETE FROM price_alerts WHERE id = ? AND user_id = ?").run(id, userId);
    } else {
      this.db.prepare("DELETE FROM price_alerts WHERE id = ? AND user_id IS NULL").run(id);
    }
  }

  evaluateAlerts(offers: ProductOffer[], cep: string, userId: string | null = null): TriggeredAlert[] {
    const alerts = this.listAlerts(userId);
    const cepPrefix = cep.slice(0, 5);
    const triggered: TriggeredAlert[] = [];

    for (const alert of alerts) {
      if (alert.cep && alert.cep.slice(0, 5) !== cepPrefix) continue;
      let bestMatch: ProductOffer | null = null;
      for (const offer of offers) {
        if (!offer.available || offer.price <= 0 || offer.price > alert.targetPrice) continue;
        const eanMatch = alert.ean && offer.ean && offer.ean.replace(/\D/g, "") === alert.ean;
        const textMatch =
          !alert.ean && offer.name.toLowerCase().includes(alert.query.toLowerCase().split(" ")[0]);
        if (eanMatch || textMatch) {
          if (!bestMatch || offer.price < bestMatch.price) {
            bestMatch = offer;
          }
        }
      }
      if (bestMatch) {
        triggered.push({
          alert,
          retailerName: bestMatch.retailerName,
          productName: bestMatch.name,
          currentPrice: bestMatch.price,
          url: bestMatch.url,
        });
      }
    }

    return triggered;
  }
}
