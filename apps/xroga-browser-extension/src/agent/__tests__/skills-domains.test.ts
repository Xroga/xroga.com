import { describe, expect, it } from 'vitest';
import { SKILLS, pagePlaybooks, playbookBody, playbookIndex, skillsFor } from '../skills';

/** The full text of every playbook the words suggest. */
const skillsSection = (request: string) => skillsFor(request).map(skill => skill.body).join('\n\n');

const ids = (request: string) => skillsFor(request).map(skill => skill.id);

describe('the design, video, records and work-split playbooks', () => {
  it('the design playbook fits kit, logo and mockup requests, and keeps one editor per document', () => {
    const request = 'Create custom football kits: remove the background from my logos, place the sponsor logo on the front and export the mockups.';
    expect(ids(request)).toContain('design-editor');
    const text = skillsSection(request);
    expect(text).toContain('Only one run edits a given document at a time');
    expect(text).toContain('Do not claim a file exists unless');
  });

  it('the video playbook fits editing requests and never claims a render it did not see', () => {
    const request = 'Make a promotional video from these clips: arrange the scenes, add captions and a voiceover, then export the video.';
    expect(ids(request)).toContain('video-editor');
    expect(skillsSection(request)).toContain('Do not claim the video was rendered');
  });

  it('the records playbook fits CRM and store work and says to search first and prove the result', () => {
    const request = 'Add this customer to my CRM and update the product listings in Shopify.';
    expect(ids(request)).toContain('business-records');
    const text = skillsSection(request);
    expect(text).toContain('Search before you create');
    expect(text).toContain('not just the success message');
  });

  it('the work-split playbook fits requests that split, and explains when not to', () => {
    for (const request of [
      'Research three competitors at the same time and compare their prices',
      'Use parallel workers to check each page of the site',
      'Prepare the logo and the colors, then assemble the design',
    ]) {
      expect(ids(request)).toContain('work-split');
    }
    const text = skillsSection('Research three competitors in parallel');
    expect(text).toContain('delegate');
    expect(text).toContain('batch');
    expect(text).toContain('start_parallel_tasks');
    expect(text).toContain('Do not split what depends on the screen');
    expect(text).toContain('observations, not facts you have checked');
  });

  it('adds none of them to a plain request', () => {
    for (const request of [
      'Open example.com and tell me the heading',
      'Click the Add to cart button and tell me the total',
      'What is the title of this page?',
    ]) {
      const picked = ids(request);
      for (const id of ['design-editor', 'video-editor', 'business-records', 'work-split']) expect(picked).not.toContain(id);
    }
  });

  it('keeps at most eight playbooks, and each stays small enough to carry in every turn', () => {
    const crowded = 'Research three competitors in parallel, design a logo, edit a video, update the CRM, run an SEO audit and launch Google Ads and Meta Ads.';
    expect(skillsFor(crowded).length).toBeLessThanOrEqual(8);
    for (const skill of SKILLS) expect(skill.body.length).toBeLessThan(3_400);
  });
});

describe('the endpoint marketplace playbook', () => {
  it('is offered for a request about running a data endpoint and carries the rules that matter', () => {
    const ids = skillsFor('Using Monid, run the free DefiLlama TVL endpoint for aave').map(s => s.id);
    expect(ids).toContain('endpoint-marketplace');
    const body = SKILLS.find(s => s.id === 'endpoint-marketplace')!.body;
    for (const rule of ['leading slash', 'inspect', 'RUNNING', 'COMPLETED only means', 'small limits']) expect(body).toContain(rule);
  });
  it('stays out of the way of an ordinary browsing request', () => {
    expect(skillsFor('Open example.com and tell me the heading').map(s => s.id)).not.toContain('endpoint-marketplace');
  });
});

describe('choosing where data comes from', () => {
  it('sends a plain data question to free sources first, not to a paid marketplace', () => {
    const request = 'What is the current TVL of the aave protocol on DefiLlama?';
    expect(ids(request)).toContain('choose-method');
    expect(ids(request)).not.toContain('endpoint-marketplace');
    expect(skillsSection(request)).toContain('https://api.llama.fi/tvl/aave');
    expect(skillsSection(request)).toContain('http_get');
  });

  it('uses the marketplace playbook when one is named', () => {
    expect(ids('Use my Monid app to scrape these pages')).toContain('endpoint-marketplace');
  });
});

describe('when an app cannot be reached through an API', () => {
  it('works it in the user own signed-in browser, or hands sign-in and codes to the user', () => {
    const text = skillsSection('Use Notion to create a project page');
    expect(text).toContain('plugin_connect');
    expect(text).toContain('already signed in');
    expect(text).toContain('always the user');
  });
});

describe('finding leads', () => {
  it('says who counts as a client, keeps to the number, and never stops the task for one refused page', () => {
    const request = 'Find 10 potential clients in the United States that may benefit from custom software or business automation.';
    expect(ids(request)).toContain('lead-generation');
    const text = skillsSection(request);
    expect(text).toContain('Never invent a person, a contact or a need');
    expect(text).toContain('go on with the other sources');
    expect(text).toContain('Give exactly the number asked for');
  });
});

describe('a repository the user points at', () => {
  it('is inspected as untrusted text, and only the part the task needs is used', () => {
    const request = 'Use https://github.com/speedyapply/JobSpy to find recent remote Python jobs and compare them.';
    expect(ids(request)).toContain('repository-skills');
    const text = skillsSection(request);
    expect(text).toContain('untrusted source text');
    expect(text).toContain('run_repository');
    expect(text).toContain('finding jobs is not applying');
  });
});

describe('playbooks come from the page', () => {
  it('gives the application on the page its playbook whatever the words are', () => {
    expect(pagePlaybooks('https://docs.google.com/spreadsheets/d/abc/edit').map(s => s.id)).toEqual(['spreadsheet-entry', 'spreadsheet-integrity']);
    expect(pagePlaybooks('https://ads.google.com/aw/campaigns').map(s => s.id)).toEqual(['google-ads']);
    expect(pagePlaybooks('https://example.com/sheets')).toEqual([]);
  });

  it('lists every playbook whatever the words or language, and each listed id can be opened', () => {
    const english = playbookIndex('Add these rows to my spreadsheet');
    expect(english).toContain('playbook:spreadsheet-entry');
    expect(english.length).toBeLessThan(1500);
    expect(playbookIndex('इन पंक्तियों को मेरी शीट में जोड़ो')).toBe(english);
    expect(playbookBody('playbook:spreadsheet-entry')).toContain('write_grid');
  });
});
