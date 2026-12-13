import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { BasketItem, ProductOffer, StoreRegion } from "./types.ts";

const DEFAULT_DB_PATH = resolve(process.cwd(), "data/comparador.sqlite");
const REGION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const SEARCH_TTL_MS = 3 * 60 * 60 * 1000; // 3 hours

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
        name TEXT NOT NULL,
        cep TEXT NOT NULL,
        items_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS price_alerts (
        id TEXT PRIMARY KEY,
        query TEXT NOT NULL,
        ean TEXT,
        cep TEXT NOT NULL,
        target_price REAL NOT NULL,
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );
    `);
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

  listSavedLists(): SavedList[] {
    const stmt = this.db.prepare(
      "SELECT id, name, cep, items_json, updated_at FROM saved_lists ORDER BY updated_at DESC LIMIT 20",
    );
    const rows = stmt.all() as Array<{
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

  saveList(list: SavedList): SavedList {
    const updatedAt = new Date().toISOString();
    const stmt = this.db.prepare(
      `INSERT INTO saved_lists (id, name, cep, items_json, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET name = excluded.name, cep = excluded.cep, items_json = excluded.items_json, updated_at = excluded.updated_at`,
    );
    stmt.run(list.id, list.name, list.cep, JSON.stringify(list.items), updatedAt);
    return { ...list, updatedAt };
  }

  deleteList(id: string) {
    this.db.prepare("DELETE FROM saved_lists WHERE id = ?").run(id);
  }

  listAlerts(): PriceAlert[] {
    const stmt = this.db.prepare(
      "SELECT id, query, ean, cep, target_price, active, created_at FROM price_alerts WHERE active = 1 ORDER BY created_at DESC LIMIT 50",
    );
    const rows = stmt.all() as Array<{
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

  createAlert(input: { query: string; ean?: string | null; cep: string; targetPrice: number }): PriceAlert {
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
        `INSERT INTO price_alerts (id, query, ean, cep, target_price, active, created_at)
         VALUES (?, ?, ?, ?, ?, 1, ?)`,
      )
      .run(alert.id, alert.query, alert.ean, alert.cep, alert.targetPrice, alert.createdAt);
    return alert;
  }

  deleteAlert(id: string) {
    this.db.prepare("DELETE FROM price_alerts WHERE id = ?").run(id);
  }

  evaluateAlerts(offers: ProductOffer[], cep: string): TriggeredAlert[] {
    const alerts = this.listAlerts();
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
