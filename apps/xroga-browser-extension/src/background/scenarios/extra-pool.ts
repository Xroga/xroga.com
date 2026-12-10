// The extra skill pools on the real internet: an Amazon seller skill, a marketing skill and a Remotion skill are ranked on the device, fetched from their pinned GitHub commits, and a reference file
// beside one of them is read.
import { extraCandidate, extraFiles, searchExtra } from '../../agent/extra-pool';
import { loadCandidate, loadSkillFile } from '../../agent/online-skills';
import type { FetchLike } from '../../agent/well-known-skills';
import { defineScenario, outcome } from './registry';

defineScenario({
  id: 'S7-extra-pool',
  set: 'C',
  title: 'Amazon seller, marketing and Remotion skills are found locally and read from their pinned commits',
  covers: 'extra pool: local ranking, pinned raw.githubusercontent fetch, allowlist, a listed reference file',
  async run() {
    const f: FetchLike = async (url, init) => {
      const r = await fetch(url, init);
      return { ok: r.ok, status: r.status, headers: { get: (n: string) => r.headers.get(n) }, arrayBuffer: () => r.arrayBuffer() };
    };
    const amz = await searchExtra('my amazon listing is suppressed because of an attribute issue');
    const mkt = await searchExtra('design a paywall and upgrade screen for free users');
    const rmt = await searchExtra('preview my remotion composition in the studio');
    const a = amz[0] ? await extraCandidate(amz[0].id) : undefined;
    const m = mkt[0] ? await extraCandidate(mkt[0].id) : undefined;
    const r = rmt[0] ? await extraCandidate(rmt[0].id) : undefined;
    const la = a ? await loadCandidate(a as never, f as never) : null;
    const lm = m ? await loadCandidate(m as never, f as never) : null;
    const lr = r ? await loadCandidate(r as never, f as never) : null;
    const files = a ? await extraFiles(a.id.replace('online:xpool:', '')) : [];
    const file = a && files[0] ? await loadSkillFile(a as never, files[0], f as never) : null;
    const checks: Record<string, boolean> = {
      amazon: /^amzn-/.test(amz[0]?.id ?? '') && (la?.text?.length ?? 0) > 500,
      marketing: mkt[0]?.id === 'mkt-paywalls' && (lm?.text?.length ?? 0) > 500,
      remotion: /^rmt-/.test(rmt[0]?.id ?? '') && (lr?.text?.length ?? 0) > 200,
      reference: !files.length || (file?.length ?? 0) > 200,
    };
    return outcome(
      'each pool skill is ranked on the device and its pinned text loads over the network, with a reference file',
      JSON.stringify({ failed: Object.entries(checks).filter(([, v]) => !v).map(([k]) => k), amz: amz.map(h => h.id), mkt: mkt.map(h => h.id), rmt: rmt.map(h => h.id), chars: [la?.text?.length, lm?.text?.length, lr?.text?.length, file?.length], files }),
      Object.values(checks).every(Boolean),
    );
  },
});
