import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";

type SupplierPrice = { itemId: string; packagingId: string | null; unitPrice: number };

// Last known prices of a supplier, as a lookup that suggests a price for an article and packaging.
export function useSupplierPrices(supplierId: string) {
  const query = useQuery({
    queryKey: ["logistics", "supplier-prices", supplierId],
    queryFn: () => apiFetch<{ data: SupplierPrice[] }>(`/api/v1/logistics/supplier-prices?supplierId=${supplierId}`),
    enabled: Boolean(supplierId),
    // No cache between forms: a quote accepted or an order approved since must show its new price.
    gcTime: 0,
  });
  const prices = query.data?.data ?? [];
  return (itemId: string, packagingId: string) => prices.find((p) => p.itemId === itemId && (p.packagingId ?? "") === packagingId)?.unitPrice;
}
