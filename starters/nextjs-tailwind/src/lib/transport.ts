import { createTransport, fetchJson } from '@pallattu/transport';

export interface OrderRecord {
  [key: string]: string | number;
  id: string;
  region: string;
  revenue: number;
  orders: number;
}

/**
 * Composable @pallattu/transport client configured with timeout, retry,
 * and short-lived caching for host Next.js API routes.
 */
export const ordersTransport = createTransport({
  timeoutMs: 8000,
  retry: { maxRetries: 2 },
  cache: { ttlMs: 30_000 },
});

export async function fetchOrdersFromApi(endpoint = '/api/orders'): Promise<OrderRecord[]> {
  const payload = await fetchJson<{ rows: OrderRecord[] }>(ordersTransport, endpoint);
  return Array.isArray(payload.rows) ? payload.rows : [];
}
