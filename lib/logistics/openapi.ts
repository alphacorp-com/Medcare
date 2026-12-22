// OpenAPI description of the public API (served as JSON, no authentication needed to read it).
const page = [
  { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 50 }, description: "Rows per page." },
  { name: "after", in: "query", schema: { type: "string", format: "uuid" }, description: "The nextCursor of the previous page." },
];

const list = (summary: string, item: object) => ({
  get: {
    summary,
    parameters: page,
    security: [{ accessKey: [] }],
    responses: {
      "200": { description: "A page of rows.", content: { "application/json": { schema: { type: "object", properties: { data: { type: "array", items: item }, nextCursor: { type: ["string", "null"], format: "uuid" }, success: { type: "boolean" } } } } } },
      "400": { description: "invalid_paging" },
      "401": { description: "invalid_api_key: missing, unknown, revoked or expired key." },
      "403": { description: "insufficient_scope, or module_not_licensed." },
      "429": { description: "rate_limited: 120 requests per minute and per key; see Retry-After." },
    },
  },
});

const uuid = { type: "string", format: "uuid" };
const nullable = (type: string, format?: string) => ({ type: [type, "null"], ...(format ? { format } : {}) });

export const OPENAPI = {
  openapi: "3.1.0",
  info: {
    title: "MedCare Logistics public API",
    version: "1.0.0",
    description: "Read-only access to the facility's logistics data. Each access key belongs to one facility and is created by an administrator in Logistics → API. Amounts are in the document's currency; stock quantities in the article's stock unit.",
  },
  servers: [{ url: "/api/public/v1/logistics" }],
  components: { securitySchemes: { accessKey: { type: "http", scheme: "bearer", description: "Access key (mck_…), sent as Authorization: Bearer <key>." } } },
  paths: {
    "/articles": list("Articles", { type: "object", properties: { id: uuid, name: { type: "string" }, manufacturer: nullable("string"), category: nullable("string"), articleType: nullable("string"), unit: nullable("string"), stock: { type: "number" }, threshold: { type: "number" }, supplierId: nullable("string", "uuid") } }),
    "/suppliers": list("Suppliers", { type: "object", properties: { id: uuid, code: { type: "string" }, name: { type: "string" }, phone: nullable("string"), email: nullable("string"), address: nullable("string"), isActive: { type: "boolean" } } }),
    "/orders": list("Purchase orders with their lines", { type: "object", properties: { id: uuid, number: { type: "string" }, status: { type: "string", enum: ["draft", "approved", "partially_received", "received", "closed", "cancelled"] }, supplierId: uuid, expectedAt: nullable("string", "date"), currency: { type: "string" }, createdAt: { type: "string", format: "date-time" }, lines: { type: "array", items: { type: "object", properties: { id: uuid, itemId: uuid, quantity: { type: "number" }, unitsPerPackage: { type: "number" }, unitPrice: { type: "number" }, receivedUnits: { type: "number" } } } } } }),
    "/invoices": list("Supplier invoices", { type: "object", properties: { id: uuid, number: { type: "string" }, supplierId: uuid, orderId: nullable("string", "uuid"), supplierRef: { type: "string" }, status: { type: "string", enum: ["recorded", "validated", "partially_paid", "paid", "cancelled"] }, invoiceDate: { type: "string", format: "date" }, dueDate: nullable("string", "date"), currency: { type: "string" }, subtotal: { type: "number" }, taxAmount: { type: "number" }, total: { type: "number" }, paidAmount: { type: "number" } } }),
    "/stock": list("Stock by lot and depot (lots with a positive quantity)", { type: "object", properties: { id: uuid, itemId: uuid, locationId: uuid, lotNumber: { type: "string" }, expiryDate: nullable("string", "date"), quantity: { type: "number" } } }),
  },
} as const;
