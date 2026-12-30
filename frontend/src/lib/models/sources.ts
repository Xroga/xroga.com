/**
 * Where a model can be found, with no account and no key. Each source is searched straight from the person's browser.
 *
 * Grab3D (CC0): 3,800 models, its realistic animals among them. Its catalogue may be read by a web page; on 2026-12-31
 * its model files still could not be, so asking for one fails until Grab3D allows it, and then works with no change here.
 * Polyfork (CC BY 4.0): low-poly drawn models, found through 3d.shep.bot; a web page may read both.
 */
export interface ModelChoice {
  /** The name the file is kept under on this computer. */
  file: string;
  name: string;
  url: string;
  /** Known for Grab3D, so a kept copy can be checked for wholeness. */
  bytes?: number;
  animations: string[];
  /** Longest real side in metres, when the source gives it. */
  metres?: number;
  triangles?: number;
  source: 'Grab3D' | 'Polyfork';
  licence: 'CC0-1.0' | 'CC-BY-4.0';
  /** What must stay on screen with the model. */
  credit?: string;
}

export interface ModelWish { words: string; detail?: 'full' | 'light'; still?: boolean }

export interface Source { name: ModelChoice['source']; find(wish: ModelWish): Promise<ModelChoice[]> }

const DRAWN = /\b(low[ -]?poly|cartoon|styli[sz]ed|voxel|toon)\b/i;
export const wantsDrawn = (words: string) => DRAWN.test(words);
const say = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const wantedWords = (words: string) => say(words.replace(new RegExp(DRAWN, 'gi'), ' ')).split(' ').filter((word) => word && !/^(a|an|the|of|with|realistic|real|model|3d)$/.test(word));
const has = (text: string, word: string) => ` ${text} `.includes(` ${word} `) || ` ${text} `.includes(` ${word}s `);

/** How well a model fits: every word must be somewhere, the name counts most, and extra words in a name count against it. */
export function fit(words: string, name: string, tags = '', summary = ''): number {
  const wanted = wantedWords(words), called = say(name);
  if (!wanted.length) return 0;
  let score = 0;
  for (const word of wanted) {
    if (has(called, word)) score += 10;
    else if (has(say(tags), word)) score += 4;
    else if (has(say(summary), word)) score += 1;
    else return 0;
  }
  return score + 8 - Math.min(8, called.split(' ').length - wanted.filter((word) => has(called, word)).length) * 2;
}

/* ---------- Grab3D ---------- */

export const GRAB3D = 'https://grab3d.com/api/v1/models.json';
const CACHE = 'xroga-assets';
const DAY = 86_400_000;

interface GrabFile { format: string; variant: string; bytes: number; url: string }
export interface GrabModel {
  slug: string;
  name: { en: string };
  summary?: string | { en: string };
  style?: string;
  tags?: string[];
  specs?: { triangles?: number; trianglesLight?: number; dimensionsMeters?: number[] };
  files: GrabFile[];
  rigged?: { animations?: string[]; files: GrabFile[] } | null;
}

export function rankGrab(models: readonly GrabModel[], words: string): GrabModel[] {
  const drawn = wantsDrawn(words);
  return models
    .map((model) => {
      let score = fit(words, model.name.en, (model.tags ?? []).join(' '), typeof model.summary === 'string' ? model.summary : model.summary?.en);
      // A realistic thing is asked for unless the words say otherwise, and neither kind stands in for the other.
      if (drawn === (model.style === 'realistic')) score = 0;
      else if (score && model.rigged) score += 3;
      return { model, score };
    })
    .filter((one) => one.score > 0)
    .sort((a, b) => b.score - a.score || a.model.slug.localeCompare(b.model.slug))
    .map((one) => one.model);
}

/** The moving version when there is one, else the full model unless the lighter one was asked for. */
export function grabChoice(model: GrabModel, wish: ModelWish): ModelChoice | undefined {
  const glb = (files: readonly GrabFile[] | undefined, variant: string) => files?.find((file) => file.format === 'glb' && file.variant === variant);
  const moving = wish.still ? undefined : glb(model.rigged?.files, wish.detail ?? 'full') ?? glb(model.rigged?.files, 'full');
  const file = moving ?? glb(model.files, wish.detail ?? 'full') ?? glb(model.files, 'full');
  if (!file || !file.url.startsWith('https://grab3d.com/dl/')) return;
  const sides = model.specs?.dimensionsMeters;
  return {
    file: file.url.split('/').pop()!,
    name: model.name.en,
    url: file.url,
    bytes: file.bytes,
    animations: moving ? model.rigged?.animations ?? [] : [],
    metres: sides?.length ? Math.max(...sides) : undefined,
    triangles: file.variant === 'light' ? model.specs?.trianglesLight : model.specs?.triangles,
    source: 'Grab3D',
    licence: 'CC0-1.0',
  };
}

/** The catalogue, kept for a day in this browser; an older copy is better than none when grab3d.com is down. */
export async function grabCatalogue(now = Date.now()): Promise<GrabModel[]> {
  const kept = await globalThis.caches?.open(CACHE).catch(() => undefined);
  const old = await kept?.match(GRAB3D);
  const read = async (response: Response) => ((await response.json()) as { models: GrabModel[] }).models;
  if (old && now - Number(old.headers.get('x-kept') ?? 0) < DAY) return read(old);
  try {
    const response = await fetch(GRAB3D, { credentials: 'omit' });
    if (!response.ok) throw new Error(`Grab3D answered ${response.status}.`);
    const text = await response.text();
    await kept?.put(GRAB3D, new Response(text, { headers: { 'x-kept': String(now) } })).catch(() => undefined);
    return (JSON.parse(text) as { models: GrabModel[] }).models;
  } catch (error) {
    if (old) return read(old);
    throw error;
  }
}

const grab3d: Source = {
  name: 'Grab3D',
  async find(wish) {
    return rankGrab(await grabCatalogue(), wish.words).slice(0, 2).map((model) => grabChoice(model, wish)).filter((one): one is ModelChoice => !!one);
  },
};

/* ---------- Polyfork, through 3d.shep.bot ---------- */

interface ShepResult { provider: string; nativeId: string; title: string; tags?: string[] }

export function polyforkChoices(results: readonly ShepResult[], words: string): ModelChoice[] {
  return results
    .filter((one) => one.provider === 'polyfork' && /^[a-z0-9-]{1,120}$/.test(one.nativeId))
    .map((one) => ({ one, score: fit(words, one.title, (one.tags ?? []).join(' ')) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
    .map(({ one }) => ({
      file: `polyfork-${one.nativeId}.glb`,
      name: one.title,
      url: `https://polyfork.dev/cdn/${one.nativeId}.glb`,
      animations: [],
      source: 'Polyfork' as const,
      licence: 'CC-BY-4.0' as const,
      credit: `${one.title} by Polyfork (polyfork.dev), CC BY 4.0`,
    }));
}

const polyfork: Source = {
  name: 'Polyfork',
  async find(wish) {
    // Drawn models only: they are never put where a realistic one was asked for.
    if (!wantsDrawn(wish.words)) return [];
    const q = wantedWords(wish.words).join(' ');
    const response = await fetch(`https://3d.shep.bot/v1/search?q=${encodeURIComponent(q)}&type=model&free=true&downloadable=true&limit=100`, { credentials: 'omit' });
    if (!response.ok) throw new Error(`3d.shep.bot answered ${response.status}.`);
    return polyforkChoices(((await response.json()) as { results: ShepResult[] }).results, wish.words);
  },
};

export const SOURCES: readonly Source[] = [grab3d, polyfork];
