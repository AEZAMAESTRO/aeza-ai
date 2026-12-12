/*
 * A$ token system — shared by the Discord bot (writer) and the web app
 * (reader/spender).
 *
 * Storage is one JSON file per key: data/keys/<KEY>.json
 *   { key, balance, total, createdAt, createdBy, notes, history[] }
 *
 * Flat files are deliberate: this runs on a single Render instance, they
 * survive a restart, and they're trivial to inspect by hand. If this ever
 * needs multi-instance it should move to Postgres, not SQLite.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

export type Power = "light" | "medium" | "high" | "max" | "custom";

/*
 * A$ price per message by power level.
 *
 * These were originally 5,000 / 15,000 / 40,000 / 75,000, which looked like a
 * reasonable ladder but bore no relation to what the model actually costs:
 * Sandbase bills deepseek-v4.1-flash at $0.15 in / $0.60 out per 1M tokens, so
 * a High message is about $0.0008. At the old prices 1,000,000 A$ bought two
 * cents of inference — a 6,000,000 A$ top-up lasted a handful of messages.
 *
 * The ladder below keeps the same 1 : 2.5 : 6 : 12 shape while making
 * 1,000,000 A$ roughly $1 of real spend, so a top-up lasts what it looks like
 * it should. Ratio is preserved, so every balance already issued keeps its
 * relative value.
 *
 * A vision message costs the same — the charge is for the reply, not the input.
 */
export const PRICES: Record<Power, number> = {
  light: 100,
  medium: 250,
  high: 600,
  max: 1_200,
  // Custom is priced at high; it is not exposed as a public choice.
  custom: 600,
};

export const PRICE_TABLE: { power: Exclude<Power, "custom">; price: number; label: string }[] = [
  { power: "light", price: PRICES.light, label: "Light" },
  { power: "medium", price: PRICES.medium, label: "Medium" },
  { power: "high", price: PRICES.high, label: "High" },
  { power: "max", price: PRICES.max, label: "Max" },
];

export interface KeyRecord {
  key: string;
  /** Remaining A$ */
  balance: number;
  /** Lifetime A$ granted (grants - this is not reduced by spending) */
  granted: number;
  /** Lifetime A$ spent */
  spent: number;
  createdAt: string;
  createdBy: string;
  notes: string;
  /** Most recent first, capped at 50 */
  history: { at: string; amount: number; kind: "grant" | "spend" | "refund"; note: string }[];
  revoked?: boolean;
}

const DATA_DIR = process.env.AEZA_DATA_DIR || path.join(process.cwd(), "data");
const KEYS_DIR = path.join(DATA_DIR, "keys");

function ensureDirs() {
  fs.mkdirSync(KEYS_DIR, { recursive: true });
}

/** Keys are uppercase alphanumeric with dashes, e.g. AEZA-7K2M-9XQP. */
export function normalizeKey(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, "");
}

export function isValidKeyShape(key: string): boolean {
  return /^AEZA-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(normalizeKey(key));
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no I/O/0/1

function block(len = 4): string {
  let out = "";
  for (let i = 0; i < len; i++) out += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return out;
}

export function generateKey(): string {
  return `AEZA-${block()}-${block()}`;
}

function keyPath(key: string): string {
  return path.join(KEYS_DIR, `${normalizeKey(key)}.json`);
}

export function readKey(raw: string): KeyRecord | null {
  const key = normalizeKey(raw);
  if (!isValidKeyShape(key)) return null;
  try {
    const file = keyPath(key);
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, "utf8")) as KeyRecord;
  } catch {
    return null;
  }
}

export function listKeys(): KeyRecord[] {
  ensureDirs();
  return fs
    .readdirSync(KEYS_DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      try {
        return JSON.parse(fs.readFileSync(path.join(KEYS_DIR, f), "utf8")) as KeyRecord;
      } catch {
        return null;
      }
    })
    .filter((k): k is KeyRecord => !!k)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function writeKey(rec: KeyRecord) {
  ensureDirs();
  const tmp = keyPath(rec.key) + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(rec, null, 2));
  fs.renameSync(tmp, keyPath(rec.key));
}

function pushHistory(rec: KeyRecord, amount: number, kind: KeyRecord["history"][number]["kind"], note: string) {
  rec.history.unshift({ at: new Date().toISOString(), amount, kind, note });
  rec.history = rec.history.slice(0, 50);
}

/*
 * Creating a key with an existing name is treated as a top-up, so re-running
 * /gen with the same key doesn't silently wipe someone's balance.
 */
export function createOrTopUp(
  amount: number,
  createdBy: string,
  notes = "",
  explicitKey?: string
): { key: string; created: boolean; record: KeyRecord } {
  ensureDirs();
  const existing = explicitKey ? readKey(explicitKey) : null;
  if (existing) {
    existing.balance += amount;
    existing.granted += amount;
    if (notes) existing.notes = notes;
    pushHistory(existing, amount, "grant", notes || "top-up");
    writeKey(existing);
    return { key: existing.key, created: false, record: existing };
  }

  let key = explicitKey ? normalizeKey(explicitKey) : generateKey();
  // Avoid a filename collision if a generated key already exists.
  for (let i = 0; i < 5 && !explicitKey && fs.existsSync(keyPath(key)); i++) key = generateKey();

  const now = new Date().toISOString();
  const rec: KeyRecord = {
    key,
    balance: amount,
    granted: amount,
    spent: 0,
    createdAt: now,
    createdBy,
    notes,
    history: [{ at: now, amount, kind: "grant", note: notes || "created" }],
  };
  writeKey(rec);
  return { key, created: true, record: rec };
}

/** Add A$ to an existing key. Returns null if the key doesn't exist. */
export function refill(raw: string, amount: number, note = ""): KeyRecord | null {
  const rec = readKey(raw);
  if (!rec) return null;
  rec.balance += amount;
  rec.granted += amount;
  pushHistory(rec, amount, "grant", note || "refill");
  writeKey(rec);
  return rec;
}

export function setBalance(raw: string, amount: number, note = ""): KeyRecord | null {
  const rec = readKey(raw);
  if (!rec) return null;
  const delta = amount - rec.balance;
  rec.balance = amount;
  if (delta > 0) rec.granted += delta;
  pushHistory(rec, delta, delta >= 0 ? "grant" : "spend", note || "balance set");
  writeKey(rec);
  return rec;
}

export function revoke(raw: string, on = true): KeyRecord | null {
  const rec = readKey(raw);
  if (!rec) return null;
  rec.revoked = on;
  writeKey(rec);
  return rec;
}

/*
 * Spend is synchronous and atomic-enough for one process: read, check, write.
 * Returns the updated record, or null when the key is unknown / revoked, or
 * { error: "insufficient", balance } when it can't afford the message.
 */
export function spend(
  raw: string,
  cost: number
): { ok: true; record: KeyRecord } | { ok: false; reason: "missing" | "revoked" | "insufficient"; balance: number } {
  const rec = readKey(raw);
  if (!rec) return { ok: false, reason: "missing", balance: 0 };
  if (rec.revoked) return { ok: false, reason: "revoked", balance: rec.balance };
  if (rec.balance < cost) return { ok: false, reason: "insufficient", balance: rec.balance };

  rec.balance -= cost;
  rec.spent += cost;
  pushHistory(rec, -cost, "spend", "chat message");
  writeKey(rec);
  return { ok: true, record: rec };
}

export function formatA(n: number): string {
  return n.toLocaleString("en-US");
}

/*
 * Give a charge back. Used when the model call fails before any text reaches
 * the user — the key was debited up front, and a provider 500 (out of credit,
 * timeout, dropped socket) is not the user's fault.
 */
export function refund(raw: string, cost: number, note = "refund: request failed"): number | null {
  const rec = readKey(raw);
  if (!rec) return null;
  rec.balance += cost;
  rec.spent = Math.max(0, rec.spent - cost);
  pushHistory(rec, cost, "refund", note);
  writeKey(rec);
  return rec.balance;
}
