// The facility's pseudonymisation key: 256 random bits, created at the first detailed
// export and kept encrypted in the facility's settings (same cipher as the Mobile Money
// credentials). It never leaves the server and no route returns it.
//
// The key is deliberately stable: a partner who receives an export every month can follow a
// pseudonym from one file to the next. The price is that anyone holding BOTH the key and a
// patient id can recompute the pseudonym; both live in this database only.

import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { decryptSecret, encryptSecret } from "@/lib/payments/crypto";
import { AnalyticsError } from "@/lib/analytics/errors";

const SETTING_KEY = "analytics_pseudonym_key";
const KEY_BYTES = 32;

interface StoredKey {
  encryptedKey: string;
}

function readStoredKey(value: unknown): Buffer {
  const encryptedKey = value && typeof value === "object" ? (value as Partial<StoredKey>).encryptedKey : undefined;
  if (typeof encryptedKey !== "string") throw new AnalyticsError("pseudonym_key_unreadable", 500);
  try {
    const key = Buffer.from(decryptSecret(encryptedKey), "base64");
    if (key.length !== KEY_BYTES) throw new Error("unexpected key length");
    return key;
  } catch {
    // Typically the server secret changed since the key was stored. Creating a new key here
    // would silently change every pseudonym, so the export fails instead and says why.
    throw new AnalyticsError("pseudonym_key_unreadable", 500);
  }
}

export async function getOrCreatePseudonymKey(tenantId: string, userId: string): Promise<Buffer> {
  const where = { tenantId_key: { tenantId, key: SETTING_KEY } };
  const existing = await prisma.tenantSetting.findUnique({ where, select: { value: true } });
  if (existing) return readStoredKey(existing.value);

  const key = randomBytes(KEY_BYTES);
  const value: StoredKey = { encryptedKey: encryptSecret(key.toString("base64")) };
  try {
    await prisma.tenantSetting.create({ data: { tenantId, key: SETTING_KEY, value: value as unknown as Prisma.InputJsonValue, updatedBy: userId } });
    return key;
  } catch (error) {
    // Two first exports at once: the other one stored its key first, and that key is the
    // facility's. Using ours would give this export pseudonyms no later file can match.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const winner = await prisma.tenantSetting.findUnique({ where, select: { value: true } });
      if (winner) return readStoredKey(winner.value);
    }
    throw error;
  }
}
