import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";

export type Depot = { id: string; code: string; name: string; isCentral: boolean; isTracked: boolean };

// The facility's depots with their logistics role (same query as the Depots tab, so it is shared).
export function useDepots() {
  const query = useQuery({ queryKey: ["logistics", "depots"], queryFn: () => apiFetch<{ data: Depot[] }>("/api/v1/logistics/depots") });
  return query.data?.data ?? [];
}

export const JSON_HEADERS = { "Content-Type": "application/json" };
