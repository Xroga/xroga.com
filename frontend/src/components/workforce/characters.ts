/**
 * The cat collection: original faces drawn for Xroga, one per character id. An employee keeps its id for good, so it always
 * looks the same. "bot" cats wear a dark screen face with glowing eyes; "fur" cats have painted faces.
 */
export type Eyes = "round" | "shine" | "happy" | "sleepy" | "fierce" | "star" | "heart" | "spiral" | "wink" | "pixel" | "clover" | "slit" | "dot";
export type Mouth = "smile" | "grin" | "open" | "fang" | "tongue" | "cat" | "flat" | "smirk" | "o";
export type Extra =
  | "glasses" | "round-glasses" | "shades" | "monocle" | "visor" | "goggles" | "headphones" | "headset" | "crown" | "tophat" | "beret"
  | "cap" | "beanie" | "detective" | "horns" | "stitches" | "bandage" | "flower" | "bow" | "bowtie" | "tie" | "leaf" | "bolt" | "star-pin"
  | "greybrows" | "moustache" | "mask" | "freckles" | "blush" | "antenna" | "halo" | "pencil" | "bandana";
export type Outfit = "none" | "hoodie" | "suit" | "shirt" | "scarf" | "turtleneck" | "apron" | "space" | "sweater";
export interface Look {
  outfit: Outfit; cloth: string; tilt: number; fluff: number;
  vibe: string; kind: "fur" | "bot"; back: [string, string]; head: string; second: string; glow: string;
  eyes: Eyes; mouth: Mouth; ears: "point" | "round" | "fold" | "tuft" | "tall"; markings: "none" | "stripes" | "patch" | "mask" | "muzzle" | "blaze";
  extras: Extra[];
}

const OUTFITS: Outfit[] = ["hoodie", "suit", "shirt", "scarf", "turtleneck", "apron", "sweater", "none", "space"];
const CLOTHS = ["#2563eb", "#e11d48", "#0f172a", "#16a34a", "#f59e0b", "#7c3aed", "#f1f5f9", "#0891b2", "#db2777", "#475569", "#ea580c"];
const hash = (text: string) => [...text].reduce((sum, letter) => Math.imul(sum ^ letter.charCodeAt(0), 16777619) >>> 0, 2166136261);

/** Clothes, head tilt and fluffiness come from the face's own details, so each one stays the same for good. */
function dress(key: string) {
  const n = hash(key);
  return { outfit: OUTFITS[n % OUTFITS.length]!, cloth: CLOTHS[(n >>> 5) % CLOTHS.length]!, tilt: ((n >>> 9) % 15) - 7, fluff: 2.2 + ((n >>> 13) % 4) * 0.9 };
}

const look = (
  vibe: string, kind: Look["kind"], back: string, head: string, second: string, glow: string,
  eyes: Eyes, mouth: Mouth, ears: Look["ears"], markings: Look["markings"], extras: string,
): Look => ({ vibe, kind, back: back.split(",") as [string, string], head, second, glow, eyes, mouth, ears, markings, extras: extras ? (extras.split(",") as Extra[]) : [], ...dress(`${vibe}${head}`) });

export const LOOKS: Record<string, Look> = {
  "wise-orange": look("Wise elder", "fur", "#ffb347,#c2410c", "#f08c2e", "#ffe0ae", "#2f855a", "sleepy", "smile", "round", "stripes", "round-glasses,greybrows,moustache"),
  "navy-director": look("The boss", "bot", "#60a5fa,#1e3a8a", "#f4f7ff", "#2563eb", "#7dd3fc", "shine", "smirk", "point", "none", "headset,tie"),
  "blazer-ginger": look("Fancy", "fur", "#f472b6,#7c2d6b", "#e8702a", "#ffe6c7", "#16a34a", "shine", "smirk", "point", "blaze", "glasses,flower,blush"),
  "nerd-grey": look("Genius", "fur", "#5eead4,#115e59", "#8b93a3", "#d5dae4", "#f59e0b", "round", "open", "round", "stripes", "round-glasses,headphones,freckles"),
  "beret-white": look("Artsy", "fur", "#fda4af,#be123c", "#fbf8f2", "#f1e3cb", "#2563eb", "shine", "cat", "point", "none", "beret,blush,pencil"),
  "calico-bright": look("Bubbly", "fur", "#f9a8d4,#a21caf", "#fff6ea", "#f08c2e", "#65a30d", "heart", "open", "point", "patch", "bow,blush"),
  "captain-brown": look("Captain", "fur", "#86efac,#14532d", "#9a6636", "#f4dfc0", "#b45309", "round", "grin", "round", "muzzle", "cap,moustache"),
  "rockstar-black": look("Rockstar", "fur", "#fde047,#b91c1c", "#22222b", "#454556", "#fbbf24", "fierce", "tongue", "point", "none", "shades,bolt"),
  "cardigan-tan": look("Cosy", "fur", "#fdba74,#9a3412", "#d9aa72", "#fff2da", "#92400e", "happy", "cat", "fold", "muzzle", "glasses,blush"),
  "hoodie-sleepy": look("Chill", "bot", "#a5b4fc,#3730a3", "#c7ccd8", "#6366f1", "#86efac", "sleepy", "cat", "point", "none", "headphones"),
  "detective-smoke": look("Detective", "fur", "#fcd34d,#713f12", "#6f7482", "#dde0e8", "#eab308", "fierce", "flat", "point", "mask", "detective,monocle"),
  "explorer-sand": look("Curious", "fur", "#7dd3fc,#075985", "#e8c893", "#fff6e0", "#0ea5e9", "shine", "o", "tuft", "stripes", "bandana,freckles"),
  "visor-night": look("Night owl", "bot", "#38bdf8,#0f172a", "#33415c", "#38bdf8", "#38bdf8", "pixel", "smile", "tuft", "none", "antenna,star-pin"),
  "cyber-black": look("Cyber", "bot", "#d946ef,#1e1b4b", "#16161d", "#a855f7", "#22d3ee", "slit", "grin", "tuft", "none", "visor,bolt"),
  "labcoat-white": look("Amazing", "fur", "#c4b5fd,#5b21b6", "#fdfdff", "#dcdce6", "#7c3aed", "star", "open", "point", "none", "goggles,blush"),
  "goggles-cream": look("Inventor", "fur", "#93c5fd,#1d4ed8", "#f6e7c8", "#b98a52", "#2563eb", "round", "smirk", "point", "mask", "goggles,pencil"),
  "vest-tabby": look("Sharp", "fur", "#5eead4,#0369a1", "#b38455", "#eed9ba", "#16a34a", "wink", "smile", "point", "stripes", "pencil,bowtie"),
  "bow-grey": look("Sweet", "fur", "#a7f3d0,#4338ca", "#bfc4ce", "#ffffff", "#0d9488", "shine", "cat", "round", "muzzle", "bow,blush"),
  "pinstripe-charcoal": look("Senior banker", "fur", "#d6d3d1,#292524", "#46464f", "#f4f4f5", "#84cc16", "sleepy", "flat", "point", "muzzle", "monocle,tophat,greybrows,moustache"),
  "suit-brown": look("Serious", "fur", "#fbbf24,#334155", "#77513a", "#dfc09a", "#ca8a04", "fierce", "flat", "round", "stripes", "glasses,tie"),
  "visor-cream": look("Lucky", "fur", "#bbf7d0,#166534", "#f8edd8", "#a16207", "#16a34a", "clover", "smile", "fold", "patch", "leaf,blush"),
  "monocle-sable": look("Posh", "fur", "#fde68a,#7f1d1d", "#503a2f", "#ecd4b2", "#38bdf8", "slit", "smirk", "point", "mask", "monocle,bowtie,crown"),
  "scarf-honey": look("Warm heart", "fur", "#fcd34d,#6d28d9", "#eeae55", "#fff3d6", "#78350f", "happy", "open", "fold", "blaze", "flower,blush,halo"),
  "tie-plum": look("Organised", "bot", "#f0abfc,#581c87", "#ece6f6", "#a855f7", "#f9a8d4", "shine", "smile", "point", "none", "bowtie,glasses"),
  "cardigan-cream": look("Welcoming", "fur", "#fdba74,#ea580c", "#fff3dd", "#f5c58f", "#0891b2", "happy", "grin", "round", "patch", "bow,freckles,blush"),
  "headset-blue": look("Helper bot", "bot", "#93c5fd,#1d4ed8", "#eef4ff", "#3b82f6", "#fde047", "happy", "cat", "round", "none", "headset,antenna"),
  "headset-peach": look("Friendly", "fur", "#fed7aa,#0e7490", "#f4b890", "#fff4ea", "#15803d", "shine", "open", "point", "blaze", "headset,flower"),
  "beret-teal": look("Crazy creative", "fur", "#22d3ee,#f59e0b", "#262b36", "#f4f4f4", "#f43f5e", "spiral", "tongue", "tuft", "patch", "beret,bolt"),
  "tee-coral": look("Trendy", "fur", "#fda4af,#1d4ed8", "#d3ac78", "#94602f", "#2563eb", "wink", "tongue", "point", "patch", "beanie,freckles"),
  "apron-green": look("Spooky", "fur", "#65a30d,#1c1917", "#6b5a7e", "#c4f542", "#c4f542", "slit", "fang", "tall", "mask", "horns,stitches,bandage"),
  "round-specs-silver": look("Data wizard", "bot", "#818cf8,#312e81", "#d8dce6", "#6366f1", "#a5f3fc", "dot", "smile", "fold", "none", "round-glasses,star-pin"),
  "bowtie-slate": look("Dapper", "fur", "#5eead4,#134e4a", "#6b7c93", "#f8fafc", "#f97316", "round", "smirk", "point", "blaze", "bowtie,glasses,tophat"),
};

/** Colours for the wider catalogue: face, second colour, eye glow, and the two halo colours. */
const COATS = [
  ["#8fd14f", "#e9fbcf", "#166534", "#bef264,#15803d"], ["#ff8fc7", "#ffe4f2", "#9d174d", "#f9a8d4,#9d174d"], ["#5aa9ff", "#dbeafe", "#1e3a8a", "#93c5fd,#1e40af"],
  ["#ffd23f", "#fff4c2", "#92400e", "#fde047,#b45309"], ["#b18cff", "#ede4ff", "#5b21b6", "#c4b5fd,#5b21b6"], ["#ff7a45", "#ffe0cc", "#7c2d12", "#fdba74,#c2410c"],
  ["#34d3c0", "#d5faf5", "#115e59", "#5eead4,#0f766e"], ["#f4ede1", "#d9c9ad", "#1d4ed8", "#fef3c7,#a8a29e"], ["#ff5a6a", "#ffd5d9", "#7f1d1d", "#fda4af,#be123c"],
  ["#3b3b4a", "#6b6b80", "#a3e635", "#a78bfa,#312e81"], ["#c9905a", "#f5ddc0", "#14532d", "#fcd34d,#78350f"], ["#a9b4c8", "#eef2f8", "#0369a1", "#cbd5e1,#475569"],
] as const;
const VIBES = ["Sunny", "Calm", "Bold", "Dreamy", "Sharp", "Playful", "Fancy", "Spooky", "Crazy", "Amazed", "Senior", "Cosy", "Cyber", "Sweet", "Cheeky", "Zen"];
const EYES: Eyes[] = ["round", "shine", "shine", "dot", "happy", "round", "wink", "sleepy", "star", "fierce", "slit", "spiral"];
const MOUTHS: Mouth[] = ["smile", "cat", "grin", "open", "smirk", "tongue", "o", "fang", "flat"];
const EARS_OF: Look["ears"][] = ["point", "round", "fold", "tuft", "tall"];
const MARKS: Look["markings"][] = ["none", "muzzle", "stripes", "patch", "blaze", "mask"];
const WEAR: Extra[] = ["glasses", "round-glasses", "shades", "headphones", "headset", "beret", "cap", "beanie", "flower", "bow", "leaf", "halo", "antenna", "crown", "goggles", "monocle", "bandana", "pencil", "star-pin", "bolt", "detective", "tophat"];

const made = new Map<string, Look>();

/** A character without a hand-drawn entry is built from its id: always the same for that id, different between ids. */
export function lookOf(id: string): Look {
  const known = LOOKS[id] ?? made.get(id);
  if (known) return known;
  const n = hash(id), m = hash(`${id}~`);
  const [head, second, glow, back] = COATS[n % COATS.length]!;
  const built: Look = {
    ...look(VIBES[m % VIBES.length]!, m % 7 === 0 ? "bot" : "fur", back, head, second, m % 7 === 0 ? "#7dd3fc" : glow,
      EYES[(n >>> 4) % EYES.length]!, MOUTHS[(n >>> 8) % MOUTHS.length]!, EARS_OF[(n >>> 12) % EARS_OF.length]!, MARKS[(n >>> 16) % MARKS.length]!,
      [WEAR[(m >>> 4) % WEAR.length]!, (m >>> 12) % 2 ? "blush" : ""].filter(Boolean).join()),
    ...dress(id),
  };
  made.set(id, built);
  return built;
}

/** For the custom builder: every face a person can pick from. */
export const PICKABLE = (ids: readonly string[]) => [...new Set([...Object.keys(LOOKS), ...ids])];
