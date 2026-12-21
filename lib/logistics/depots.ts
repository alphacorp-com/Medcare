import prisma from "@/lib/prisma";

// The facility's central store, or null while none is named.
export async function centralDepotId(tenantId: string): Promise<string | null> {
  const depot = await prisma.storageLocation.findFirst({ where: { tenantId, isCentral: true, isActive: true }, select: { id: true } });
  return depot?.id ?? null;
}
