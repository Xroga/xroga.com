/**
 * A starting direction for a new app's look, so that two people asking for the same thing do not get the same page.
 * No model call: it is read off the words of the request and its plan, which every writer of one build shares.
 */
const AXES: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['layout', ['editorial columns with large side notes', 'a bento grid of unequal tiles', 'full-height chapters, one idea each', 'a split screen with a fixed half', 'a quiet side rail with a wide working area', 'a magazine spread with overlapping pictures and type', 'one centred monument of type with detail below', 'a horizontal gallery between vertical sections', 'stacked sheets that slide over one another', 'a dense instrument panel with one large readout']],
  ['type', ['Fraunces with Inter', 'Space Grotesk with IBM Plex Sans', 'Playfair Display with Source Sans 3', 'Syne with Manrope', 'DM Serif Display with DM Sans', 'Bricolage Grotesque with Figtree', 'Instrument Serif with Instrument Sans', 'Unbounded with Outfit', 'Libre Caslon Display with Karla', 'Archivo Black with Archivo']],
  ['colour', ['warm paper, ink and one rust accent', 'deep green, cream and brass', 'near-black with one electric lime', 'porcelain, cobalt and coral', 'sand, terracotta and petrol blue', 'charcoal, bone and vermilion', 'pale lilac, plum and apricot', 'white, black and one signal red', 'midnight blue, ice and amber', 'olive, oat and tomato']],
  ['motion', ['liquid: blobs, ripples and soft morphing', 'crisp and mechanical: snaps and counters', 'slow and cinematic: long fades and depth', 'springy: things that bounce back', 'typographic: letters and lines that move', 'layered parallax with depth', 'drawn lines that trace themselves', 'calm: only what answers a touch']],
  ['surface', ['flat colour fields with hairlines', 'soft layered shadows', 'frosted glass over colour', 'bold borders and offset shadows', 'grain and printed texture', 'glowing edges on dark']],
];

/** A website's layout and motion come from the website directions, fitted to its subject: a drawn lot gave a "calm" page to a person who asked for it to feel alive (seen live 2026-12-31). */
export function designDirection(seed: string, website = false): string {
  let hash = 2166136261;
  for (const char of seed) hash = Math.imul(hash ^ char.codePointAt(0)!, 16777619) >>> 0;
  const picks = AXES.map(([name, list], index) => {
    hash = Math.imul(hash ^ (hash >>> 15), 2246822507 + index * 2) >>> 0;
    return `${name}: ${list[hash % list.length]}`;
  }).filter((pick) => !website || !/^(?:layout|motion):/.test(pick));
  return `A starting direction for this one, so it looks like no other: ${picks.join('; ')}. It gives way wherever the request, its pictures, its brand or its subject point elsewhere; a business tool keeps it restrained.`;
}
