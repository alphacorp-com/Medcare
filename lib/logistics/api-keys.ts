// Access keys of the public API (Lot 6). The key is shown once, at creation: only its SHA-256 is
// stored. The key is 256 random bits, so a plain hash is enough (nothing to brute-force). A key
// belongs to one facility, carries scopes, can expire and be revoked.
import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { LOGISTICS_MODULE } from "@/lib/logistics/guard";
import { audit, LIST_LIMIT, ServicesError, type Actor } from "@/lib/logistics/services-core";
import { checkRateLimit } from "@/lib/rate-limit";
import { isModuleActiveForTenant } from "@/lib/tenant-licensing";

export const API_SCOPES = ["logistics:read"] as const;
export type ApiScope = (typeof API_SCOPES)[number];

const KEY_FORMAT = /^mck_[A-Za-z0-9_-]{43}$/;
const MAX_ACTIVE_KEYS = 20;
const REQUESTS_PER_MINUTE = 120;
const BAD_ATTEMPTS_PER_MINUTE = 30;
const TOUCH_EVERY_MS = 60_000;

export const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");

export async function createApiKey(actor: Actor, input: { name: string; expiresAt: Date | null }) {
  const active = await prisma.apiKey.count({ where: { tenantId: actor.tenantId, revokedAt: null } });
  if (active >= MAX_ACTIVE_KEYS) throw new ServicesError("too_many_keys");
  const key = `mck_${randomBytes(32).toString("base64url")}`;
  const created = await prisma.apiKey.create({
    data: { tenantId: actor.tenantId, name: input.name, keyPrefix: key.slice(0, 12), keyHash: hashKey(key), scopes: [...API_SCOPES], expiresAt: input.expiresAt, createdById: actor.userId },
    select: { id: true, name: true, keyPrefix: true, scopes: true, expiresAt: true, createdAt: true },
  });
  await audit(actor, "logistics.api_key.create", "ApiKey", created.id, { name: input.name, expiresAt: input.expiresAt });
  // The only time the key is ever returned.
  return { ...created, key };
}

export async function listApiKeys(tenantId: string) {
  return prisma.apiKey.findMany({
    where: { tenantId },
    orderBy: { createdAt: "desc" },
    take: LIST_LIMIT,
    select: { id: true, name: true, keyPrefix: true, scopes: true, expiresAt: true, revokedAt: true, lastUsedAt: true, createdAt: true },
  });
}

export async function revokeApiKey(actor: Actor, id: string) {
  const key = await prisma.apiKey.findFirst({ where: { id, tenantId: actor.tenantId }, select: { revokedAt: true } });
  if (!key) throw new ServicesError("key_not_found");
  if (key.revokedAt) return;
  await prisma.apiKey.updateMany({ where: { id, tenantId: actor.tenantId, revokedAt: null }, data: { revokedAt: new Date() } });
  await audit(actor, "logistics.api_key.revoke", "ApiKey", id, {});
}

const refuse = (error: string, status: number, headers?: Record<string, string>) => NextResponse.json({ error, success: false }, { status, headers });

// Authenticates a request of the public API: `Authorization: Bearer mck_…`. A missing, malformed,
// unknown, revoked or expired key all get the same 401, so a caller learns nothing about keys.
export async function authenticateApiKey(request: Request, scope: ApiScope, now = new Date()) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const header = request.headers.get("authorization") ?? "";
  const key = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const row = KEY_FORMAT.test(key)
    ? await prisma.apiKey.findUnique({ where: { keyHash: hashKey(key) }, select: { id: true, tenantId: true, scopes: true, expiresAt: true, revokedAt: true, lastUsedAt: true } })
    : null;
  if (!row || row.revokedAt || (row.expiresAt && row.expiresAt <= now)) {
    // Guessing is throttled per caller address (best effort: the address comes from a proxy header).
    if (!checkRateLimit(`api-bad:${forwarded}`, BAD_ATTEMPTS_PER_MINUTE, 60_000).allowed) return { ok: false as const, response: refuse("rate_limited", 429, { "Retry-After": "60" }) };
    return { ok: false as const, response: refuse("invalid_api_key", 401, { "WWW-Authenticate": "Bearer" }) };
  }
  const limit = checkRateLimit(`api-key:${row.id}`, REQUESTS_PER_MINUTE, 60_000);
  if (!limit.allowed) return { ok: false as const, response: refuse("rate_limited", 429, { "Retry-After": String(Math.max(1, Math.ceil((limit.resetAt - now.getTime()) / 1000))) }) };
  if (!row.scopes.includes(scope)) return { ok: false as const, response: refuse("insufficient_scope", 403) };
  if (!(await isModuleActiveForTenant(row.tenantId, LOGISTICS_MODULE))) return { ok: false as const, response: refuse("module_not_licensed", 403) };
  if (!row.lastUsedAt || now.getTime() - row.lastUsedAt.getTime() > TOUCH_EVERY_MS) {
    await prisma.apiKey.updateMany({ where: { id: row.id }, data: { lastUsedAt: now } });
  }
  return { ok: true as const, tenantId: row.tenantId, keyId: row.id };
}
