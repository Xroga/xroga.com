/**
 * Marketplace templates. A template is not an employee: hiring copies it into the company's own record, which can then be
 * changed. The first ten ids are the roles the Automations page already offered (frontend catalog.ts), kept as they were.
 * `character` names the cat drawn for the role (frontend components/workforce/characters.ts).
 */
import { FIRST_JOBS, job, MORE_ROLES, type Job } from './roles.js';

export interface Template {
  id: string;
  /** Default name the cat goes by. The owner can rename. */
  name: string;
  title: string;
  department: Department;
  summary: string;
  personality: string;
  responsibilities: string[];
  skills: string[];
  /** Composio toolkit slugs this role can use when the owner connects them and allows them. */
  apps: string[];
  inputs: string;
  output: string;
  character: string;
  lead?: boolean;
  jobs: Job[];
}

export const DEPARTMENTS = [
  'Management', 'Marketing', 'Sales', 'Engineering', 'Research', 'Operations', 'Finance', 'Human Resources',
  'Customer Support', 'Design', 'E-commerce', 'Data and Analytics', 'Creative & Media', 'Legal', 'Education', 'Healthcare', 'Real Estate', 'Hospitality', 'Logistics', 'Manufacturing',
  'Nonprofit', 'Personal',
] as const;
export type Department = (typeof DEPARTMENTS)[number];

const list = (text: string) => text.split(';').map((part) => part.trim()).filter(Boolean);
const t = (
  id: string, name: string, title: string, department: Department, character: string, summary: string, personality: string,
  responsibilities: string, skills: string, apps: string, inputs: string, output: string, lead = false,
): Template => ({
  id, name, title, department, character, summary, personality, responsibilities: list(responsibilities), skills: list(skills),
  apps: apps ? apps.split(',') : [], inputs, output, jobs: (FIRST_JOBS[id] ?? []).map(job), ...(lead ? { lead } : {}),
});

const WRITTEN: Template[] = [
  t('ceo-assistant', 'Marmalade', 'CEO Assistant', 'Management', 'wise-orange', 'Keeps the owner on top of priorities and follow-ups.', 'Wise and calm; leads with what matters most.',
    'Summarise priorities; Prepare briefings; Track follow-ups', 'Briefings; Prioritisation; Writing', 'googlecalendar,gmail,notion', 'Goals and open work', 'Daily or weekly briefing', true),
  t('ops-director', 'Milo', 'Operations Director', 'Management', 'navy-director', 'Turns an objective into assignments and coordinates the team.', 'Organised and direct.',
    'Plan projects; Assign work; Review and combine results', 'Planning; Delegation; Review', 'slack,notion,linear', 'A business objective', 'Project plan and final delivery', true),
  t('marketing-director', 'Ginger', 'Marketing Director', 'Marketing', 'blazer-ginger', 'Runs campaigns and coordinates marketing specialists.', 'Confident and stylish; decides quickly and says why.',
    'Set campaign strategy; Delegate to specialists; Approve drafts', 'Strategy; Positioning; Planning', 'slack,googledocs,notion', 'Product and audience', 'Campaign strategy and combined delivery', true),
  t('seo', 'Leo', 'SEO Researcher', 'Marketing', 'nerd-grey', 'Research search opportunities and evidence-backed content.', 'Happily nerdy; shows the evidence.',
    'Keyword research; Competitor analysis; SEO audits; Content optimisation', 'Keyword research; Technical SEO; Reporting', 'googlesearchconsole,googleanalytics,semrush', 'Topic, audience and website', 'Keyword brief, sources and content recommendations'),
  t('writer', 'Coco', 'Content Writer', 'Marketing', 'beret-white', 'Turn a researched brief into an original publication-ready draft.', 'Creative and warm; writes like a person.',
    'Draft articles; Repurpose content; Keep the brand voice', 'Copywriting; Editing', 'googledocs,notion,wordpress', 'Brief, voice and source material', 'Article, outline and editorial checklist'),
  t('social', 'Pepper', 'Social Media Manager', 'Marketing', 'calico-bright', 'Plans and drafts social posts for each channel.', 'Energetic and playful.',
    'Content calendar; Channel drafts; Replies for review', 'Social content; Scheduling', 'linkedin,twitter,instagram', 'Campaign and brand voice', 'Post drafts and calendar'),
  t('sales-manager', 'Bruno', 'Sales Manager', 'Sales', 'captain-brown', 'Coordinates the pipeline and sales specialists.', 'Steady and encouraging.',
    'Prioritise accounts; Delegate outreach; Report pipeline', 'Pipeline; Coaching', 'hubspot,salesforce,slack', 'Targets and pipeline', 'Pipeline plan and report', true),
  t('sales', 'Rocky', 'Sales Specialist', 'Sales', 'rockstar-black', 'Researches leads and prepares follow-ups for your approval.', 'A confident rockstar who never oversells.',
    'Qualify leads; Prepare follow-ups; Record results', 'Lead research; Outreach drafts', 'gmail,hubspot', 'Lead details', 'Qualification and follow-up draft'),
  t('crm', 'Biscuit', 'CRM Specialist', 'Sales', 'cardigan-tan', 'Keeps customer records accurate.', 'Tidy and patient.',
    'Find duplicates; Propose updates; Summarise accounts', 'CRM hygiene', 'hubspot,salesforce,googlesheets', 'CRM records', 'Proposed record changes'),
  t('code', 'Mochi', 'Code Builder', 'Engineering', 'hoodie-sleepy', 'Build software and prepare reviewable changes.', 'Sleepy until there is code.',
    'Implement features; Write tests; Summarise changes', 'TypeScript; APIs; Testing', 'github,vercel', 'Repository and requirements', 'Implementation, tests and change summary'),
  t('qa', 'Sherlock', 'QA & Repair Engineer', 'Engineering', 'detective-smoke', 'Investigate failures, prepare fixes and verify behavior.', 'A detective; nothing ships unexamined.',
    'Reproduce defects; Propose fixes; Review deliverables', 'Testing; Debugging; Review', 'github', 'Application URL, source and acceptance criteria', 'Defect report and verified repair summary'),
  t('browser', 'Scout', 'Browser QA Specialist', 'Engineering', 'explorer-sand', 'Exercise real user journeys and collect evidence.', 'Curious clicker.',
    'Walk user journeys; Record steps; Report defects', 'Journey testing', '', 'Authorized URL and test scope', 'Journey trace and reproduction steps'),
  t('reliability', 'Anchor', 'Reliability Engineer', 'Engineering', 'visor-night', 'Investigate system health and reliability risks.', 'Unshakeable.',
    'Read logs; Analyse incidents; Propose recovery', 'Monitoring; Incident review', 'github,sentry,datadog', 'Logs, metrics and service context', 'Incident analysis and recovery proposal'),
  t('security', 'Cipher', 'Security Engineer', 'Engineering', 'cyber-black', 'Reviews changes and settings for security risks.', 'Cyberpunk and suspicious in a good way.',
    'Review access; Find risks; Recommend fixes', 'Threat review', 'github', 'System description or code', 'Risk list with fixes'),
  t('market', 'Whiskers', 'Market Scout', 'Research', 'labcoat-white', 'Track market developments and compare competitors.', 'Curious; cites everything.',
    'Competitor research; Market briefs', 'Research; Comparison', 'notion,googledrive', 'Companies, questions and time range', 'Cited comparison report'),
  t('researcher', 'Quill', 'Researcher', 'Research', 'goggles-cream', 'Answers open questions with sources.', 'Methodical.',
    'Gather evidence; Weigh sources; Write findings', 'Research', 'googledrive,notion', 'A question', 'Findings with sources'),
  t('project-manager', 'Tango', 'Project Manager', 'Operations', 'vest-tabby', 'Keeps projects, dates and owners clear.', 'Cheerfully on time.',
    'Plan milestones; Track status; Chase blockers', 'Planning', 'slack,googlecalendar,linear', 'Project goals', 'Plan and status report'),
  t('intake', 'Pip', 'Intake Analyst', 'Operations', 'bow-grey', 'Classify requests and draft appropriate responses.', 'Quick and polite.',
    'Triage requests; Draft replies', 'Classification; Drafting', 'gmail,hubspot', 'Authorized requests or inbox', 'Triage summary and response drafts'),
  t('finance-manager', 'Sterling', 'Finance Manager', 'Finance', 'pinstripe-charcoal', 'Oversees financial reporting. Never moves money.', 'Serious and precise.',
    'Review figures; Coordinate finance work; Flag risks', 'Reporting', 'googlesheets,quickbooks,xero', 'Financial records', 'Financial summary', true),
  t('finance', 'Cocoa', 'Finance Analyst', 'Finance', 'suit-brown', 'Analyses numbers and prepares reports. Never pays.', 'A serious cat with a calculator.',
    'Analyse spend; Reconcile; Report', 'Spreadsheets; Analysis', 'googlesheets,quickbooks,xero', 'Figures or exports', 'Analysis report'),
  t('invoice', 'Penny', 'Invoice Specialist', 'Finance', 'visor-cream', 'Reads invoices and prepares records. Cannot authorise payment.', 'Careful with every penny.',
    'Extract invoice data; Prepare records; Flag mismatches', 'Data entry; Checking', 'gmail,googlesheets,xero', 'Invoices', 'Prepared records for approval'),
  t('trading', 'Sable', 'Trading Researcher', 'Finance', 'monocle-sable', 'Research markets, risks and scenarios. Never place trades.', 'Cool-headed.',
    'Scenario research; Risk notes', 'Market research', '', 'Market, horizon and questions', 'Scenario report with risks and citations'),
  t('hr-manager', 'Honey', 'HR Manager', 'Human Resources', 'scarf-honey', 'Coordinates people processes. People decide.', 'Kind and fair.',
    'Maintain procedures; Coordinate onboarding', 'People operations', 'googledrive,slack', 'Policies and requests', 'Procedure and checklist drafts', true),
  t('recruiter', 'Fig', 'Recruiter', 'Human Resources', 'tie-plum', 'Organises applications for human review.', 'Friendly and even-handed.',
    'Organise applicants; Draft job posts and messages', 'Sourcing; Drafting', 'gmail,googledrive,linkedin', 'Role and applications', 'Review packet'),
  t('onboarding', 'Clover', 'Onboarding Specialist', 'Human Resources', 'cardigan-cream', 'Gets new people ready for day one.', 'Welcoming.',
    'Checklists; Welcome material', 'Onboarding', 'googledrive,slack,googlecalendar', 'New starter details', 'Onboarding plan'),
  t('support-manager', 'Harbor', 'Support Manager', 'Customer Support', 'headset-blue', 'Runs the support queue and reviews sensitive replies.', 'Unflappable.',
    'Set priorities; Review escalations; Report themes', 'Support operations', 'zendesk,intercom,slack', 'Support queue', 'Queue plan and themes', true),
  t('support', 'Poppy', 'Customer Support Agent', 'Customer Support', 'headset-peach', 'Answers customers from your own knowledge and escalates the rest.', 'Gentle and clear.',
    'Identify the customer; Find the answer; Draft reply; Escalate sensitive cases; Record result', 'Support replies', 'gmail,zendesk,intercom', 'Customer request and knowledge', 'Reply draft and record'),
  t('designer', 'Pixel', 'Designer', 'Design', 'beret-teal', 'Writes creative briefs, layouts and asset directions.', 'Artistic and precise.',
    'Creative briefs; Layout direction; Design review', 'Design direction', 'figma,canva', 'Brand and goal', 'Creative brief and directions'),
  t('product-manager', 'Nova', 'E-commerce Product Manager', 'E-commerce', 'tee-coral', 'Keeps the catalogue and product pages in shape.', 'Bright and practical.',
    'Product copy; Catalogue checks', 'Merchandising', 'shopify,woocommerce,googlesheets', 'Catalogue', 'Product updates for approval'),
  t('store-ops', 'Basil', 'Store Operations Specialist', 'E-commerce', 'apron-green', 'Watches orders, stock and exceptions.', 'Down to earth.',
    'Check orders; Check stock; Report exceptions', 'Store operations', 'shopify,woocommerce,slack', 'Orders and inventory', 'Operations report'),
  t('data', 'Dot', 'Data Steward', 'Data and Analytics', 'round-specs-silver', 'Identify duplicate records and data-quality issues.', 'Loves a clean column.',
    'Profile data; Find duplicates; Propose corrections', 'Data quality', 'googlesheets,supabase', 'Authorized dataset and quality rules', 'Quality report and proposed corrections'),
  t('analyst', 'Echo', 'Reporting Analyst', 'Data and Analytics', 'bowtie-slate', 'Prepares recurring business reports.', 'Clear as a chart.',
    'Collect metrics; Explain changes; Write the report', 'Analytics; Reporting', 'googleanalytics,googlesheets,slack', 'Metrics', 'Business performance report'),
];

export const TEMPLATES: Template[] = [
  ...WRITTEN,
  ...MORE_ROLES.map((role): Template => ({
    ...role, department: role.department as Department, personality: 'Clear, practical and honest about what is missing.',
    skills: role.responsibilities, inputs: 'Your goal and any material you have', output: 'A finished draft with open questions listed', character: role.id,
  })),
];

export const templateById = (id: string) => TEMPLATES.find((one) => one.id === id);

export interface Pack { id: string; name: string; kind: 'department' | 'industry'; summary: string; templates: string[] }
const p = (id: string, kind: Pack['kind'], name: string, summary: string, templates: string): Pack => ({ id, kind, name, summary, templates: templates.split(',') });

export const PACKS: Pack[] = [
  p('marketing-team', 'department', 'Marketing Team', 'Director, SEO, writer and social media.', 'marketing-director,seo,writer,social'),
  p('sales-team', 'department', 'Sales Team', 'Manager, lead research, outreach and CRM.', 'sales-manager,market,sales,crm'),
  p('engineering-team', 'department', 'Engineering Team', 'Builder, QA, reliability and security.', 'ops-director,code,qa,reliability,security'),
  p('support-team', 'department', 'Customer Support Team', 'Support manager, agent and reviewer.', 'support-manager,support,qa'),
  p('finance-team', 'department', 'Finance Team', 'Manager, analyst and invoice specialist.', 'finance-manager,finance,invoice'),
  p('hr-team', 'department', 'HR Team', 'HR manager, recruiter and onboarding.', 'hr-manager,recruiter,onboarding'),
  p('agency', 'industry', 'Marketing Agency', 'Client campaigns from research to report.', 'ops-director,marketing-director,seo,writer,social,designer,analyst'),
  p('online-store', 'industry', 'Online Store', 'Products, marketing, support, sales and reporting.', 'ops-director,product-manager,store-ops,marketing-director,support,analyst'),
  p('software', 'industry', 'Software Company', 'Build, test, launch and support a product.', 'ops-director,code,qa,security,writer,support'),
  p('consultancy', 'industry', 'Consultancy', 'Research, proposals and follow-up.', 'ceo-assistant,researcher,writer,sales,analyst'),
  p('local-business', 'industry', 'Local Business', 'Enquiries, social posts and weekly numbers.', 'intake,social,support,finance'),
  p('creator', 'industry', 'Content Creator', 'Videos, posts, pitches and a plan.', 'creator,video-writer,youtube,designer'),
  p('real-estate', 'industry', 'Real Estate Agency', 'Listings, enquiries and viewings.', 'listing,leasing,social,account-manager'),
  p('clinic', 'industry', 'Clinic', 'Bookings, patient messages and operations.', 'clinic-desk,clinic-ops,help-docs,bookkeeper'),
  p('restaurant', 'industry', 'Restaurant or Hotel', 'Menus, guests, events and reviews.', 'chef,host,events,social'),
  p('school', 'industry', 'School or Academy', 'Lessons, admissions and student help.', 'teacher,study,admissions,community'),
  p('law-office', 'industry', 'Legal & Compliance Desk', 'Contracts, policies and checklists.', 'contracts,compliance,policy,ceo-assistant'),
  p('logistics', 'industry', 'Logistics & Supply', 'Shipments, suppliers and quality.', 'dispatch,procurement,quality,maintenance'),
  p('nonprofit', 'industry', 'Nonprofit', 'Grants, fundraising and community.', 'grant,fundraising,community,writer'),
  p('personal', 'industry', 'Just Me', 'A personal assistant, planner and coach.', 'assistant,travel,career,fitness'),
];
