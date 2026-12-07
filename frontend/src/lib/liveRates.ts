/** Published exchange rates from ExchangeRate-API's open endpoint; only the base currency code is sent. */
export const RATES_SOURCE = 'https://www.exchangerate-api.com';

export interface LiveRate { rate: number; updated: string }

export async function liveRate(from: string, to: string, read: typeof fetch = fetch): Promise<LiveRate | undefined> {
  if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) return;
  try {
    const response = await read('https://open.er-api.com/v6/latest/' + from, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(8_000) });
    const body = await response.json() as { result?: string; rates?: Record<string, number>; time_last_update_unix?: number };
    const rate = body.result === 'success' ? body.rates?.[to] : undefined;
    return typeof rate === 'number' && rate > 0 ? { rate, updated: new Date((body.time_last_update_unix ?? 0) * 1000).toISOString().slice(0, 10) } : undefined;
  } catch { return; }
}
