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

/**
 * A website draws its layout, motion and depth from its own lists, every one of them lively: a drawn lot once gave a
 * calm page to a person who asked for it to feel alive (seen live 2026-12-31), and with no lot at all every site of one
 * kind came out the same shape (told by the owner 2027-01-02).
 */
const SITE: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['layout', ['an asymmetric editorial with oversized numerals', 'a pinned stage where the subject changes as the text passes', 'a sideways gallery driven by scrolling', 'full-screen chapters, each with its own colour world', 'one giant word the imagery shows through', 'layered depth with cut-outs passing in front of type', 'a split screen with one half held still', 'an overlapping magazine spread', 'a single object at the centre with facts orbiting it', 'stacked panels that fold away one over another']],
  ['motion', ['a camera travelling through depth as the page scrolls', 'masked picture reveals and wipes between parts', 'type that assembles, stretches and splits', 'tilt, magnetism and light that follow the pointer', 'liquid distortion over pictures', 'particles that gather into shapes and scatter', 'parts that assemble and come apart on scroll', 'a looping ribbon or marquee that reacts to scroll speed']],
  ['depth', ['a real-time 3D object the pointer can turn', 'a landscape or terrain in perspective behind the content', 'cards floating at different depths', 'a light shader backdrop that shifts with the section', 'photographs layered into a parallax scene', 'shadows and reflections that give the main subject a floor']],
];

export function designDirection(seed: string, website = false): string {
  let hash = 2166136261;
  for (const char of seed) hash = Math.imul(hash ^ char.codePointAt(0)!, 16777619) >>> 0;
  const axes = website ? [...AXES.filter(([name]) => name !== 'layout' && name !== 'motion'), ...SITE] : AXES;
  const picks = axes.map(([name, list], index) => {
    hash = Math.imul(hash ^ (hash >>> 15), 2246822507 + index * 2) >>> 0;
    return `${name}: ${list[hash % list.length]}`;
  });
  return `A starting direction for this one, so it looks like no other: ${picks.join('; ')}. It gives way wherever the request, its pictures, its brand or its subject point elsewhere; a business tool keeps it restrained.`;
}
