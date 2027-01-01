import { describe, expect, it } from 'vitest';
import { skillsFor } from '../skills';

/** The full text of every playbook the words suggest. */
const skillsSection = (request: string) => skillsFor(request).map(skill => skill.body).join('\n\n');

const ids = (request: string) => skillsFor(request).map(skill => skill.id);

describe('skillsFor', () => {
  it('gives a short read-only request no playbook', () => {
    expect(ids('Go to xroga.com and tell me the page heading and the URL. Do not click or type anything.')).toEqual([]);
    expect(skillsSection('Open example.com in a new tab and read the heading')).toBe('');
  });

  it('gives a long or multi-step request the long-task playbook', () => {
    expect(ids('First open the site, then find the pricing page, next copy the plan names and finally list them.')).toContain('long-task');
    expect(ids('x'.repeat(450))).toContain('long-task');
  });

  it('picks the advertising playbooks by platform and keeps them as drafts', () => {
    expect(ids('Analyze my Google Ads account and create a Search campaign')).toContain('google-ads');
    const google = skillsSection('Create a Google Ads Search campaign for my car recovery business');
    expect(google).toContain('Pick the campaign type from the business model');
    expect(google).toContain('15 headlines');
    expect(google).toContain('paused');
    expect(ids('Build a Meta Ads campaign for my store in Ads Manager')).toContain('meta-ads');
    const meta = skillsSection('Build a Meta Ads campaign');
    expect(meta).toContain('Events Manager');
    expect(meta).toContain('draft or paused');
  });

  it('picks cloud, database, shell, code and debugging playbooks', () => {
    expect(skillsSection('Open Cloud Shell and run the gcloud describe command')).toContain('one command');
    expect(ids('Open Google Cloud and check the Cloud Run revision logs')).toContain('cloud');
    expect(skillsSection('Look at the Supabase table list')).toContain('read-only select that has a limit');
    expect(ids('Fix the bug in the checkout code on GitHub')).toEqual(expect.arrayContaining(['code', 'debugging']));
    expect(skillsSection('Debug why the contact form is not working')).toContain('Reproduce the problem first');
  });

  it('points the SEO playbook at audit_page', () => {
    expect(skillsSection('Do an SEO audit of these agencies')).toContain('audit_page');
  });

  it('picks the site QA method for a bug hunt or audit of a site', () => {
    expect(ids('Please test my website and find the bugs')).toContain('site-qa');
    expect(ids('Do an exploratory test of this web app')).toContain('site-qa');
    expect(ids('Run a site audit on example.com')).toContain('site-qa');
    expect(skillsSection('QA the checkout of my store')).toContain('Confirm every finding');
    expect(ids('Compare the pricing of three competitors')).not.toContain('site-qa');
  });

  it('picks research for multi-site work and forms for data entry', () => {
    expect(ids('Compare the pricing of three competitors and give me the top 3')).toContain('research');
    expect(ids('Fill in the contact form on example.com and submit it')).toContain('forms');
  });

  it('routes outside effects through the approval card and logins to the user', () => {
    expect(ids('Publish the post and send the email')).toContain('consequential');
    expect(skillsSection('Log in to my account and open the dashboard')).toContain('ask_user');
  });

  it('never gives more than eight playbooks and always keeps long-task when it fits', () => {
    const everything =
      'First research and compare competitors, then fill the form, then open the Google Ads dashboard report, then fix the code bug on GitHub, then check the Supabase database, then deploy and publish, log in to my account';
    const picked = ids(everything);
    expect(picked.length).toBeLessThanOrEqual(8);
    expect(picked).toContain('long-task');
    for (const skill of skillsFor(everything)) expect(skill.body.length).toBeLessThan(3_200);
  });

  it('is the same text every time for the same request, so it can be cached', () => {
    const request = 'Compare three sites then fill the form';
    expect(skillsSection(request)).toBe(skillsSection(request));
  });
});

describe('connected apps and SEO', () => {
  it('points the agent at plugin_search when the task names an app or a tool category', () => {
    expect(ids('Pull my keyword rankings from Ahrefs and update the Notion page')).toContain('connected-apps');
    expect(skillsSection('Use my connected apps to find the lead list')).toContain('plugin_search');
    expect(skillsSection('Use my connected apps to find the lead list')).toContain('whatever the app is');
  });

  it('gives SEO work an audit-first playbook that keeps publishing behind approval', () => {
    const seo = skillsSection('Run an SEO audit of my site and plan AEO content');
    expect(seo).toContain('Audit before you advise');
    expect(seo).toContain('approval');
    expect(ids('Do a site audit')).toContain('seo');
  });

  it('does not add either to a simple read task', () => {
    expect(ids('Go to example.com and tell me the heading')).toEqual([]);
  });
});

describe('exact-count playbook', () => {
  it('is chosen for requests that name an exact number, and not for plain ones', () => {
    expect(ids('Add three todo items and make sure the list has exactly three')).toContain('exact-count');
    expect(ids('Open example.com and tell me the heading')).not.toContain('exact-count');
  });
});

describe('isCompanyPage', () => {
  it('is true for ordinary web pages and false for APIs, data files and docs hosts', async () => {
    const { isCompanyPage } = await import('../loop');
    expect(isCompanyPage('https://brightpath.co.uk/')).toBe(true);
    expect(isCompanyPage('https://brightpath.co.uk/seo-leeds/')).toBe(true);
    expect(isCompanyPage('https://brightpath.co.uk/about.html')).toBe(true);
    expect(isCompanyPage('https://brightpath.co.uk/robots.txt')).toBe(false);
    expect(isCompanyPage('https://brightpath.co.uk/sitemap.xml')).toBe(false);
    expect(isCompanyPage('https://api.llama.fi/tvl/aave')).toBe(false);
    expect(isCompanyPage('https://x.test/api/v1/users')).toBe(false);
    expect(isCompanyPage('https://www.googleapis.com/pagespeedonline/v5/runPagespeed')).toBe(false);
    expect(isCompanyPage('http://brightpath.co.uk/')).toBe(false);
    expect(isCompanyPage(undefined)).toBe(false);
  });
});

describe('the research prompt is recognised as an audit task', () => {
  it('matches the SEO playbook even when other playbooks fill the prompt', async () => {
    const { SKILLS } = await import('../skills');
    const task = 'Find 5 SEO agencies in Leeds, UK. For each one give the website, a contact email or phone number from its own site, and the two most serious SEO problems of its website. Put the result in a table.';
    const ids = SKILLS.filter(k => k.when(task)).map(k => k.id);
    expect(ids).toContain('seo');
    expect(ids.length).toBeGreaterThanOrEqual(4);
  });
});

describe('batch 2 skills', () => {
  it('picks the accessibility, speed and cookie playbooks from what the person asks', () => {
    expect(ids('check this page for accessibility problems and keyboard navigation')).toContain('a11y-audit');
    expect(ids('why is my site slow? check the LCP and core web vitals')).toContain('speed-debug');
    expect(ids('I keep getting logged out, check the cookies and samesite')).toContain('cookie-debug');
    expect(ids('find 5 plumbers in Leeds')).not.toContain('cookie-debug');
  });
});

it('a question about a large code base brings the code mapping method, an ordinary one does not', () => {
  const ids = (request: string) => skillsFor(request).map(skill => skill.id);
  expect(ids('Explain how this large repository handles sign-in and who calls it')).toContain('code-mapping');
  expect(ids('find me three flights to Dubai')).not.toContain('code-mapping');
});

describe('email, data collection, help desk and social posting methods', () => {
  const ids = (request: string) => skillsFor(request).map(skill => skill.id);
  it('fit the requests that call for them', () => {
    expect(ids('reply to the unread emails from Sara in Gmail')).toContain('email');
    expect(ids('scrape all product prices from this shop into a sheet')).toContain('web-extraction');
    expect(ids('answer the open support tickets in Zendesk')).toContain('support-desk');
    expect(ids('post this announcement on LinkedIn')).toContain('social-posting');
  });
  it('stay out of other work', () => {
    expect(ids('fill in this form')).not.toContain('email');
    expect(ids('open the settings page')).not.toContain('social-posting');
  });
});
