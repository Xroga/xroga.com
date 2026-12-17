// Site-published skills on real sites: Supabase and Cloudflare publish /.well-known/agent-skills with archive skills; the digest is checked, the archive unpacked in memory, and its files listed.
import { discoverSiteSkills, type FetchLike } from '../../agent/well-known-skills';
import { defineScenario, outcome } from './registry';

defineScenario({
  id: 'S7-wellknown-archive',
  set: 'C',
  title: 'real sites publish skills as archives: digest verified, unpacked in memory, files listed',
  covers: 'discoverSiteSkills with archive type (.tar.gz or .zip), sha256 check, safe unpack, SKILL.md name match, reference files readable',
  async run() {
    const f: FetchLike = async (url, init) => {
      const r = await fetch(url, init);
      return { ok: r.ok, status: r.status, headers: { get: (n: string) => r.headers.get(n) }, arrayBuffer: () => r.arrayBuffer() };
    };
    const out: Record<string, unknown> = {};
    let archives = 0;
    let withFiles = 0;
    let loaded = 0;
    let rejected = 0;
    for (const origin of ['https://supabase.com', 'https://developers.cloudflare.com', 'https://vercel.com', 'https://agentskills.io']) {
      const d = await discoverSiteSkills(origin, f, { loadText: true });
      out[origin] = [d.status, d.reason, d.skills.map(s => `${s.name}:${s.kind}:${Object.keys(s.files ?? {}).length}`).slice(0, 6)];
      for (const s of d.skills) {
        loaded++;
        if (s.kind === 'archive') { archives++; if (Object.keys(s.files ?? {}).length) withFiles++; }
        if ((s as { rejected?: string }).rejected) rejected++;
      }
    }
    const checks: Record<string, boolean> = { loadedSome: loaded >= 3, archiveSkill: archives >= 1, archiveFiles: withFiles >= 1 };
    return outcome(
      'verified skills from several real sites, at least one of them an archive with files beside SKILL.md',
      JSON.stringify({ failed: Object.entries(checks).filter(([, v]) => !v).map(([k]) => k), loaded, archives, withFiles, rejected, out }),
      Object.values(checks).every(Boolean),
    );
  },
});
