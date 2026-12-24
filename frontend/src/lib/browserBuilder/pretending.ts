/**
 * Code that only looks as if it worked: an order confirmed by a timer, a sign-in nobody checked, a wait added on
 * purpose. The person is told in plain words; nothing is repaired or paid for because of it. Reads text only.
 */
type Files = Record<string, string>;
const PAGE = /\.(?:tsx|ts|jsx|js|mjs|vue|svelte|html)$/i;
const TEST = /(?:^|\/)(?:tests?|__tests__|e2e|mocks?|scripts)\/|\.(?:test|spec|stories)\./i;
const bare = (body: string) => body.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
/** The page itself already says so. */
const SAID = /\b(?:demo|stand-in|simulat\w+|sandbox|test mode|sample (?:order|payment|checkout)|no real (?:payment|order|money))\b/i;
/** A request that really leaves the page. */
const ASKS = /\bfetch\s*\(|\baxios\b|\.(?:rpc|functions\.invoke|signInWith\w*|signUp|insert)\s*\(|\bstripe\b|useMutation|XMLHttpRequest|\baction=/i;

/** What runs when a timer ends, and how long it waits. */
function timers(body: string): Array<{ wait: number; then: string; before: string }> {
  const found: Array<{ wait: number; then: string; before: string }> = [];
  for (const match of body.matchAll(/\bsetTimeout\s*\(/g)) {
    let depth = 1, at = match.index + match[0].length;
    const from = at;
    // Quotes are skipped so that a bracket in a sentence does not end the call.
    for (; at < body.length && depth && at - from < 3000; at += 1) {
      const letter = body[at]!;
      if (letter === '"' || letter === "'") { const end = body.indexOf(letter, at + 1); if (end > 0 && !body.slice(at, end).includes('\n')) at = end; } else if (letter === '(') depth += 1; else if (letter === ')') depth -= 1;
    }
    const inside = body.slice(from, at - 1), wait = Number(/,\s*(\d[\d_]*)\s*,?\s*$/.exec(inside)?.[1]?.replace(/_/g, '') ?? NaN);
    const waited = /^\s*(?:\w+|\(\)\s*=>\s*\w+\([^)]*\))\s*,/.test(inside);
    // `await new Promise(done => setTimeout(done, 900))`: what matters is what follows it.
    found.push({ wait, then: waited ? body.slice(at, at + 500) : inside, before: body.slice(Math.max(0, match.index - 300), match.index) });
  }
  return found;
}
const ORDERED = /\b(?:set(?:Order\w*|Is(?:Success|Complete|Confirmed|Placed|Paid)\w*|Success|Paid|Confirmed|Payment\w*)\s*\(\s*(?!false|null|''|""|\[\]|undefined)|orderNumber\s*[=:]|clearCart\s*\(|(?:push|navigate|replace)\s*\(\s*['"`][^'"`]*(?:success|confirm|thank))/i;
const SIGNED_IN = /\b(?:set(?:User|IsLoggedIn|LoggedIn|IsAuthenticated|Authenticated|Session)\s*\(\s*(?!false|null|undefined)|(?:login|signIn)\s*\(\s*\{)/;

export function pretending(files: Files, base: Files = {}): string[] {
  const notes: string[] = [];
  for (const [name, raw] of Object.entries(files)) {
    if (!PAGE.test(name) || TEST.test(name) || raw === base[name] || raw.length > 400_000) continue;
    const body = bare(raw), set = timers(body), asks = ASKS.test(body), said = SAID.test(body);
    if (!asks && !said && set.some(one => ORDERED.test(one.then)) && /checkout|payment|place.?order|card.?number/i.test(name + body)) {
      notes.push(`${name} shows an order as confirmed after a short wait. No payment is taken and no order is sent anywhere yet: connect a payment provider or an order table before selling.`);
    } else if (!asks && !said && /password/i.test(body) && (set.some(one => SIGNED_IN.test(one.then)))) {
      notes.push(`${name} signs anyone in without checking the password. Connect accounts before using it for real people.`);
    } else {
      const slow = set.find(one => one.wait >= 200 && one.wait <= 5000 && /new\s+Promise\s*(?:<[^>]*>)?\s*\(\s*(?:async\s*)?\(?\w*\)?\s*=>\s*\{?\s*$/.test(one.before) && !/retr|attempt|backoff|poll|debounce|throttle|rate.?limit|animat|toast/i.test(one.before + one.then.slice(0, 200)));
      if (slow && !/setTimeout[\s\S]*\bfetch\s*\(/.test(body)) notes.push(`${name} waits ${slow.wait} ms on purpose, although nothing is loading. Removing that wait makes the page faster.`);
    }
  }
  return notes.slice(0, 6);
}

/** Two sizes of one product become one cart line, so a buyer gets the wrong goods. The body of the first function that does this, by file. */
export function mergesVariants(body: string): boolean {
  const text = bare(body);
  for (const match of text.matchAll(/\b(?:add(?:To(?:Cart|Bag|Basket)|Item|Product|CartItem)|ADD_(?:TO_CART|ITEM)|cart\/add)\b/g)) {
    const near = text.slice(match.index, match.index + 700);
    const same = /\.(?:find|findIndex|some|map)\s*\(\s*\(?\s*(\w+)[^)=]*\)?\s*=>\s*\(?\s*\{?\s*(?:return\s+)?([^;{}?\n]{0,200})/.exec(near);
    if (!same || !/\b(?:id|productId|_id)\s*===?/.test(same[2]!) || /size|colou?r|variant|sku|key/i.test(same[2]!)) continue;
    // Only when the same function is given a choice, and the id is not already made from it.
    if (/\b(?:size|colou?r|variant|selected\w+)\b/i.test(near.slice(0, same.index + 40)) && !/\bid\s*:\s*`|\bid\s*=\s*`|\[[^\]]*(?:size|colou?r)[^\]]*\]\.join/i.test(near) && /quantity|qty/i.test(near)) return true;
  }
  return false;
}
