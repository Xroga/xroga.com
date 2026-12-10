// The two public skill registries, asked for real from the extension: skills.sh for a marketing task and browse.sh for a site task; the skills they point to are downloaded and read back.
import { loadCandidate, loadSkillFile } from '../../agent/online-skills';
import { BROWSE_SH, SKILLS_SH, resolveRegistries } from '../../agent/skill-registries';
import { defineScenario, outcome } from './registry';

defineScenario({
  id: 'S7-skill-registries',
  set: 'C',
  title: 'skills.sh and browse.sh answer a real search and their skills load',
  covers: 'online providers skillssh and browsesh: search with keyword fallback, ranking, download of SKILL.md and a reference file, site skill by hostname',
  async run() {
    const f = ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init)) as typeof fetch;
    const seo = await resolveRegistries('seo audit website', 3, f, [SKILLS_SH, BROWSE_SH]);
    const flights = await BROWSE_SH.resolve('flightaware flight status', 3, f);
    const firstSkillsSh = seo.find(c => c.provider === 'skillssh');
    const loaded = firstSkillsSh ? await loadCandidate(firstSkillsSh, f) : null;
    // the files the loader itself lists beside the skill (not a path the body merely mentions)
    const fileName = /Files beside this skill[^:]*: ([^\n]+)/.exec(loaded?.text ?? '')?.[1]?.split(', ').find(p => p.endsWith('.md'));
    const file = firstSkillsSh && fileName ? await loadSkillFile(firstSkillsSh, fileName, f) : null;
    const niche = await SKILLS_SH.resolve('fba inbound', 3, f);
    const site = flights[0] ? await loadCandidate(flights[0], f) : null;
    const checks: Record<string, boolean> = {
      skillsShFound: !!firstSkillsSh,
      skillLoaded: (loaded?.text?.length ?? 0) > 500,
      referenceLoaded: !fileName || (file?.length ?? 0) > 100,
      siteSkillFound: flights.some(c => c.id.includes('flightaware.com')),
      nicheFound: niche.some(c => c.id.includes('amzn/selling-partner-agentic-toolkit')),
      siteSkillLoaded: (site?.text?.length ?? 0) > 500,
    };
    return outcome(
      'a skill from skills.sh with its text and a reference file, and the flightaware site skill from browse.sh with its text',
      JSON.stringify({ failed: Object.entries(checks).filter(([, v]) => !v).map(([k]) => k), seo: seo.map(c => c.id), flights: flights.map(c => c.id), niche: niche.map(c => c.id), skillChars: loaded?.text?.length, fileName, fileChars: file?.length, siteChars: site?.text?.length }),
      Object.values(checks).every(Boolean),
    );
  },
});
