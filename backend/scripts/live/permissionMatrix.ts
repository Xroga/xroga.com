/**
 * Prints, for a list of real app actions, the risk Xroga assigns and whether each runs without asking under every
 * permission setting. Offline: no network, no credentials. Usage: tsx scripts/live/permissionMatrix.ts SLUG...
 */
import { classifyComposioToolRisk } from '../../src/services/integrations/composioClient.js';
import { runsWithoutAsking } from '../../src/services/integrations/standingConsent.js';

const modes = ['always_ask', 'read_only', 'low_risk', 'full_access', 'no_ask'] as const;
const rows = process.argv.slice(2).map((slug) => {
  const toolkit = slug.split('_')[0]!.toLowerCase();
  const risk = classifyComposioToolRisk(slug);
  const auto = Object.fromEntries(modes.map((mode) => [mode,
    risk === 'read' ? mode !== 'always_ask' : runsWithoutAsking({ toolkit, toolSlug: slug, risk, arguments: {} }, mode)]));
  return { slug, risk, ...auto };
});
console.table(rows);
