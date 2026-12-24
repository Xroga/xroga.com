// Buying-signal labels for a post, after the eight patterns in dancolta/subscope (MIT, https://github.com/dancolta/subscope):
// price anger, leaving a vendor, build-or-buy, comparing providers, a stack review, asking for alternatives, and an old thread
// that still draws readers. Written here for the browser. It only labels: nothing is dropped or reordered by it, and which
// post is a real prospect stays the model's judgement.
export interface Signal {
  id: string;
  /** What the pattern means for someone doing outreach. */
  meaning: string;
}

const PATTERNS: { id: string; meaning: string; phrases: RegExp }[] = [
  { id: 'price-anger', meaning: 'unhappy with a price or a price rise', phrases: /\b(price (hike|increase|jump)|raised (the |our )?price|renewal (quote|price|jump|increase)|jack(ed|ing) up|ripp(ed|ing) (us )?off|nickel[- ]and[- ]dim|forced upgrade|doubled the price|can'?t afford|no longer worth|too expensive|overpriced)\b/i },
  { id: 'leaving', meaning: 'leaving or switching away from a provider', phrases: /\b(switch(ed|ing) from|moved? (off|from)|moving off|fed up with|ditch(ed|ing)|had enough of|done with|cancel(l?ed|l?ing)|dropping|replacing)\b/i },
  { id: 'build-or-buy', meaning: 'deciding whether to build it or pay someone', phrases: /\b(build (vs\.?|or|versus) buy|buy (vs\.?|or|versus) build|make vs\.? buy|in[- ]house|roll(ed)? our own|off[- ]the[- ]shelf|total cost of ownership|engineer(ing)? (time|hours)|dev(eloper)? time)\b/i },
  { id: 'comparing', meaning: 'comparing providers or asking for proposals', phrases: /\b(rfp|request for proposal|comparing (a few |several |some )?(vendors|providers|agencies|options)|shortlist|got (a |some )?quotes?|evaluating (vendors|providers|alternatives)|which (agency|vendor|provider|freelancer))\b/i },
  { id: 'stack-review', meaning: 'reviewing the tools they use', phrases: /\b(our (tech )?stack|audit(ing)? (our|the) (tools|stack|software)|tool sprawl|consolidat(e|ing) (our )?(tools|software)|what (tools|software) do you use)\b/i },
  { id: 'asking-alternatives', meaning: 'asking for a recommendation or an alternative', phrases: /\b(alternatives? to|any (good )?alternatives?|looking for (a|an|someone)|anyone (use|recommend|know)|can (anyone|someone) recommend|recommendations? for|what do you use (for|instead)|need (a|an|someone to|help with))\b/i },
];

const OLD_DAYS = 180;

/** The patterns a post's words fit. `posted` is an ISO day, when the source gives one; `today` is the day it is read. */
export function buyingSignals(text: string, posted?: string, today = new Date()): Signal[] {
  const found = PATTERNS.filter(p => p.phrases.test(text)).map(({ id, meaning }) => ({ id, meaning }));
  const asked = found.some(s => s.id === 'asking-alternatives');
  const age = posted ? (today.getTime() - Date.parse(posted)) / 86_400_000 : NaN;
  if (asked && age >= OLD_DAYS) found.push({ id: 'old-thread', meaning: 'an old thread that still draws readers: a late, useful reply can still be found' });
  return found;
}

export const signalLine = (signals: Signal[]): string => (signals.length ? `buying signal: ${signals.map(s => s.id).join(', ')}` : '');
