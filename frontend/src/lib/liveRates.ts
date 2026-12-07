/**
 * Current prices and their last 30 days for currencies, crypto and metals, from free public sources that need
 * no key: gold-api.com's current price for metals, bitcoin and ether (its terms permit commercial use), then the open (CC0) fawazahmed0 data and Frankfurter's central
 * bank rates. Only currency codes are sent.
 */
/** `live` is a price of this moment; without it the price is the one published for that day. */
export interface LiveRate { rate: number; updated: string; live?: boolean }
export interface RatePoint { date: string; rate: number }

type Body = { [key: string]: unknown };
interface Provider {
  address(from: string, to: string): string;
  read(body: Body, from: string, to: string): { rate: unknown; date: unknown };
}

const table = (value: unknown) => (value && typeof value === 'object' ? value : {}) as Body;
const openRead: Provider['read'] = (body, from, to) => ({ rate: table(body[from.toLowerCase()])[to.toLowerCase()], date: body.date });
// The same open data from two hosts; past days are read from the first.
const dated = (from: string, day: string) => 'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@' + day + '/v1/currencies/' + from.toLowerCase() + '.min.json';
const mirror = (from: string) => 'https://latest.currency-api.pages.dev/v1/currencies/' + from.toLowerCase() + '.min.json';

const daily: Provider[] = [{ address: from => dated(from, 'latest'), read: openRead }, { address: mirror, read: openRead }];
const central: Provider = {
  address: (from, to) => 'https://api.frankfurter.dev/v1/latest?base=' + from + '&symbols=' + to,
  read: (body, _from, to) => ({ rate: table(body.rates)[to], date: body.date }),
};

const CURRENCY_CODE = /^[A-Z][A-Z0-9]{2,4}$/;
/** Priced by the moment, in US dollars. */
const SPOT = new Set(['XAU', 'XAG', 'XPT', 'XPD', 'BTC', 'ETH']);

async function ask(address: string, read: typeof fetch): Promise<Body> {
  const response = await read(address, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(8_000) });
  return table(await response.json());
}
const positive = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;

export async function liveRate(from: string, to: string, read: typeof fetch = fetch): Promise<LiveRate | undefined> {
  if (!CURRENCY_CODE.test(from) || !CURRENCY_CODE.test(to)) return;
  if (SPOT.has(from)) {
    try {
      const body = await ask('https://api.gold-api.com/price/' + from, read);
      // Another currency is reached through that day's published dollar rate.
      const dollars = to === 'USD' ? 1 : (await liveRate('USD', to, read))?.rate;
      if (positive(body.price) && dollars && typeof body.updatedAt === 'string') {
        return { rate: body.price * dollars, updated: body.updatedAt.slice(0, 10), live: true };
      }
    } catch { /* the day's published price is used */ }
  }
  for (const provider of [...daily, central]) {
    try {
      const { rate, date } = provider.read(await ask(provider.address(from, to), read), from, to);
      if (positive(rate) && typeof date === 'string') return { rate, updated: date.slice(0, 10) };
    } catch { /* the next source is tried */ }
  }
  return;
}

/** One price every second day over the last 30; a day that cannot be read is left out, never filled in. */
export async function rateHistory(from: string, to: string, read: typeof fetch = fetch, now = Date.now()): Promise<RatePoint[]> {
  if (!CURRENCY_CODE.test(from) || !CURRENCY_CODE.test(to)) return [];
  const days = Array.from({ length: 15 }, (_, i) => new Date(now - (30 - i * 2) * 86_400_000).toISOString().slice(0, 10));
  const found = await Promise.all(days.map(async date => {
    try {
      const { rate } = openRead(await ask(dated(from, date), read), from, to);
      if (positive(rate)) return { date, rate };
    } catch { /* this day is left out */ }
    return undefined;
  }));
  return found.filter((point): point is RatePoint => Boolean(point));
}
