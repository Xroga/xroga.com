/**
 * Checking a finished page instead of assuming it: what a person with a screen reader or weak sight would hit, and what
 * changed on screen. Xroga's own code; the accessibility rules are Deque's axe-core (MPL 2.0), fetched unchanged when
 * asked. The picture comparison follows the idea of reg-suit.
 */

const AXE = 'https://cdn.jsdelivr.net/npm/axe-core@4.10.2/axe.min.js';

/**
 * const report = await checkAccess(); report is { ok, problems: [{ rule, impact, help, at: [selectors] }] }. Run it in
 * the app's own tests or a check button, and fix what it names.
 */
async function checkAccess(target = document, { engine } = {}) {
  const axe = engine || globalThis.axe || await new Promise((done, fail) => { const tag = document.createElement('script'); tag.src = AXE; tag.onload = () => done(globalThis.axe); tag.onerror = () => fail(new Error('The accessibility rules could not be fetched')); document.head.append(tag); });
  const found = await axe.run(target, { resultTypes: ['violations'] });
  const problems = found.violations.map((v) => ({ rule: v.id, impact: v.impact, help: v.help, at: v.nodes.slice(0, 5).map((n) => n.target.join(' ')) }));
  return { ok: !problems.some((p) => p.impact === 'critical' || p.impact === 'serious'), problems };
}

/** How two pictures of the same size differ: comparePixels(before.data, after.data, width) gives { share, box }. */
function comparePixels(before, after, width, { slack = 24 } = {}) {
  let changed = 0, left = Infinity, top = Infinity, right = -1, bottom = -1;
  const many = Math.min(before.length, after.length) / 4;
  for (let i = 0; i < many; i += 1) {
    const at = i * 4;
    if (Math.abs(before[at] - after[at]) + Math.abs(before[at + 1] - after[at + 1]) + Math.abs(before[at + 2] - after[at + 2]) <= slack) continue;
    const x = i % width, y = (i - x) / width;
    changed += 1; left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  return { share: many ? changed / many : 0, box: changed ? { x: left, y: top, w: right - left + 1, h: bottom - top + 1 } : null };
}

export { checkAccess, comparePixels };
