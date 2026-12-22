// Equipment registry of the Logistics module. It reuses the table of the RMA3 biomedical park
// (see the model): equipment of the RMA3's types keeps feeding section V.9, any other is `other`.
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import type { EquipmentInput } from "@/lib/logistics/equipment-input";
import { audit, LIST_LIMIT, ServicesError, type Actor } from "@/lib/logistics/services-core";

const SELECT = {
  id: true,
  code: true,
  type: true,
  label: true,
  status: true,
  serialNumber: true,
  category: true,
  brand: true,
  model: true,
  acquiredAt: true,
  acquisitionCost: true,
  warrantyUntil: true,
  notes: true,
  supplier: { select: { id: true, name: true } },
  storageLocation: { select: { id: true, name: true } },
} as const;

type Row = Prisma.BiomedicalEquipmentGetPayload<{ select: typeof SELECT }>;
const present = ({ acquisitionCost, ...row }: Row) => ({ ...row, acquisitionCost: acquisitionCost === null ? null : Number(acquisitionCost) });

export async function listEquipment(tenantId: string, filter: { search?: string; status?: string; locationId?: string }) {
  const search = filter.search?.trim();
  const rows = await prisma.biomedicalEquipment.findMany({
    where: {
      tenantId,
      ...(filter.status ? { status: filter.status as never } : {}),
      ...(filter.locationId ? { storageLocationId: filter.locationId } : {}),
      ...(search
        ? { OR: [{ code: { contains: search, mode: "insensitive" } }, { label: { contains: search, mode: "insensitive" } }, { serialNumber: { contains: search, mode: "insensitive" } }, { brand: { contains: search, mode: "insensitive" } }] }
        : {}),
    },
    orderBy: [{ label: "asc" }, { code: "asc" }],
    take: LIST_LIMIT,
    select: SELECT,
  });
  return rows.map(present);
}

export async function getEquipment(tenantId: string, id: string) {
  const row = await prisma.biomedicalEquipment.findFirst({ where: { id, tenantId }, select: SELECT });
  if (!row) throw new ServicesError("equipment_not_found");
  return present(row);
}

// The supplier and the depot named by the form belong to this facility.
async function checkReferences(tenantId: string, input: EquipmentInput) {
  if (input.supplierId && !(await prisma.supplier.count({ where: { id: input.supplierId, tenantId } }))) throw new ServicesError("supplier_not_found");
  if (input.storageLocationId && !(await prisma.storageLocation.count({ where: { id: input.storageLocationId, tenantId, isActive: true } }))) throw new ServicesError("location_not_found");
}

const duplicate = (error: unknown): error is Prisma.PrismaClientKnownRequestError => error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

export async function createEquipment(actor: Actor, input: EquipmentInput) {
  await checkReferences(actor.tenantId, input);
  try {
    const created = await prisma.biomedicalEquipment.create({
      data: { ...(input as Required<Pick<EquipmentInput, "code" | "label" | "type">> & EquipmentInput), tenantId: actor.tenantId },
      select: { id: true },
    });
    await audit(actor, "logistics.equipment.create", "BiomedicalEquipment", created.id, { code: input.code, label: input.label });
    return created;
  } catch (error) {
    if (duplicate(error)) throw new ServicesError("duplicate_code");
    throw error;
  }
}

export async function updateEquipment(actor: Actor, id: string, input: EquipmentInput) {
  if (!(await prisma.biomedicalEquipment.count({ where: { id, tenantId: actor.tenantId } }))) throw new ServicesError("equipment_not_found");
  await checkReferences(actor.tenantId, input);
  try {
    const changed = await prisma.biomedicalEquipment.updateMany({ where: { id, tenantId: actor.tenantId }, data: input });
    if (changed.count === 0) throw new ServicesError("equipment_not_found");
    await audit(actor, "logistics.equipment.update", "BiomedicalEquipment", id, { fields: Object.keys(input) });
  } catch (error) {
    if (duplicate(error)) throw new ServicesError("duplicate_code");
    throw error;
  }
}
