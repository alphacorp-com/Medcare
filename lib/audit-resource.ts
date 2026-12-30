// Where an audited resource's reference is stored. Pure, unit-tested in audit-resource.test.ts.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// audit_logs.resource_id is a UUID column, but some resources have no UUID (a reporting month, a
// setting key, a backup file). PostgreSQL would refuse the whole line and, as audit writes never
// throw, the event would be lost: such a reference is kept in the payload, as `resourceRef`.
export function auditResource(resourceId: string | undefined, payload: Record<string, unknown> | undefined): { resourceId?: string; payload?: Record<string, unknown> } {
  if (!resourceId || UUID.test(resourceId)) return { resourceId: resourceId || undefined, payload };
  return { resourceId: undefined, payload: { ...payload, resourceRef: resourceId } };
}
