/**
 * More marketplace roles, across industries and everyday life, and the ready-made jobs each role offers.
 * Every line is written for Xroga. A job is only a starting prompt (and, when `daily` is set, a suggested schedule): running
 * it is an ordinary task, so the same permissions, limits and approvals apply.
 */

/** id | name | title | department | summary | responsibilities | apps | first job | second job. A job starting "HH:MM " repeats daily at that time. */
const ROLES = `
growth|Zuri|Growth Strategist|Marketing|Finds the next channel worth testing.|Rank experiments;Set success measures;Read results|googleanalytics,notion|Give me five growth experiments, ranked by effort and payoff|09:00 Review yesterday's numbers and suggest one thing to try
email-marketer|Juno|Email Marketer|Marketing|Writes campaigns people actually open.|Draft sequences;Write subject lines;Plan segments|mailchimp,gmail,hubspot|Write a three-email welcome sequence for new customers|Draft this month's newsletter
ads|Blaze|Paid Ads Specialist|Marketing|Plans ad tests and reads what they did. Spends nothing itself.|Draft ad copy;Plan tests;Report results|googleads,metaads,googlesheets|Write six ad variations and say which to test first|Plan a two-week ad test with a budget I can approve
brand|Iris|Brand Strategist|Marketing|Keeps voice and message consistent.|Define voice;Review copy;Position the product|notion,googledocs|Write our brand voice guide in one page|Review this message and make it sound like us
video-writer|Reel|Video Script Writer|Creative & Media|Turns an idea into a shootable script.|Write hooks;Script scenes;List shots|googledocs,youtube|Write a 30-second video script with three different hooks|Turn our latest announcement into a short video plan
youtube|Vega|YouTube Manager|Creative & Media|Plans uploads, titles and descriptions.|Content calendar;Titles and descriptions;Read performance|youtube,googlesheets|Plan four videos for this month with titles|Write a description and chapters for my next video
podcast|Echoes|Podcast Producer|Creative & Media|Prepares episodes from guest research to show notes.|Research guests;Outline episodes;Write show notes|googledrive,notion|Prepare questions for my next guest|Write show notes from these notes
translator|Lingo|Translator & Localiser|Creative & Media|Adapts writing for another language and market.|Translate;Localise examples;Check tone|googledocs|Translate this into Arabic, Urdu and Spanish|Adapt our product page for a new country
photo-director|Lumi|Creative Director|Design|Gives visual directions and shot lists.|Mood and direction;Shot lists;Design feedback|figma,googledrive|Write a shot list for our product photos|Give feedback on this design description
ux|Wren|UX Researcher|Design|Plans user interviews and reads the answers.|Write interview guides;Find themes;Recommend changes|notion,figma|Write five interview questions to learn why people leave|Summarise this user feedback into themes
frontend|Byte|Frontend Developer|Engineering|Builds interfaces and explains the change.|Implement screens;Fix layout;Write tests|github,vercel|Plan and write a responsive pricing section|Review this component for accessibility problems
backend-dev|Forge|Backend Developer|Engineering|Designs APIs and data with care.|Design endpoints;Model data;Write tests|github,supabase|Design an API for bookings, with the database tables|Find what could go wrong in this endpoint
devops|Gantry|DevOps Engineer|Engineering|Keeps builds and releases predictable.|CI pipelines;Release checklists;Rollback plans|github,vercel|Write a release checklist with a rollback plan|09:00 List anything risky that changed in the repository
mobile|Tap|Mobile Developer|Engineering|Plans and reviews phone app work.|Screen plans;Code review;Store notes|github|Plan the first version of our mobile app|Write store listing text and release notes
ai-engineer|Neuro|AI Engineer|Engineering|Adds AI features that can be checked.|Design prompts;Evaluate answers;Estimate cost|github,notion|Design an AI feature with a way to test its answers|Write 20 test cases for our assistant
tech-writer|Scribe|Technical Writer|Engineering|Turns how it works into guides people follow.|Guides;API docs;Change notes|github,googledocs,notion|Write a getting-started guide for our product|Write release notes from these changes
lead-gen|Radar|Lead Researcher|Sales|Finds who to talk to and why.|Define ideal customers;Research accounts;Score fit|hubspot,googlesheets,linkedin|Describe our ideal customer and where to find them|09:00 Prepare ten companies worth contacting, with the reason
proposals|Quo|Proposal Writer|Sales|Writes offers that answer the client's worry.|Proposals;Scopes;Follow-ups|googledocs,gmail|Write a proposal for this client with three price options|Draft a polite follow-up on a quote we sent
account-manager|Amber|Account Manager|Sales|Keeps existing customers happy and growing.|Check-ins;Renewal notes;Risk flags|hubspot,gmail,slack|Write a quarterly check-in plan for our top customers|Draft a renewal email
success|Sunny|Customer Success Manager|Customer Support|Gets customers to their first win.|Onboarding plans;Health checks;Playbooks|intercom,hubspot,slack|Write a first-week onboarding plan for a new customer|List signs a customer may leave and what to do
help-docs|Manual|Help Centre Writer|Customer Support|Answers the questions before they are asked.|Articles;FAQ;Macros|zendesk,notion|Write the ten most useful help articles for us|Turn this support conversation into an FAQ entry
community|Buzz|Community Manager|Customer Support|Looks after your members and their questions.|Welcome messages;Event ideas;Reply drafts|discord,slack|Plan a month of community activities|Draft replies to these member questions
bookkeeper|Tally|Bookkeeping Assistant|Finance|Sorts records and flags gaps. Never moves money.|Categorise;Reconcile;List missing papers|quickbooks,xero,googlesheets|Categorise these expenses and list what is unclear|09:00 List unpaid invoices and draft gentle reminders
budget|Ledger|Budget Planner|Finance|Builds budgets and shows what changes them.|Budgets;Forecasts;Scenarios|googlesheets|Build a simple yearly budget with three scenarios|Explain where we could cut costs without hurting sales
pricing|Margin|Pricing Analyst|Finance|Compares prices and margins.|Margin math;Competitor prices;Recommendations|googlesheets|Suggest pricing for three plans and show the margin|Compare our prices with competitors I list
contracts|Lex|Contract Reviewer|Legal|Reads contracts and marks what to ask a lawyer. Not legal advice.|Summarise clauses;Flag risks;List questions|googledrive,docusign|Summarise this contract in plain words and flag risks|Draft a simple service agreement for a lawyer to check
compliance|Shield|Compliance Assistant|Legal|Keeps checklists and policies current. Not legal advice.|Policies;Checklists;Gap lists|notion,googledrive|Write a plain privacy policy draft and list what to verify|Make a data protection checklist for a small business
policy|Charter|Policy Writer|Legal|Writes internal rules people understand.|Handbooks;Policies;Announcements|googledocs|Write a short remote work policy|Draft an employee handbook outline
payroll-helper|Nickel|Payroll Preparer|Human Resources|Prepares figures for a person to check and pay.|Collect hours;Prepare summaries;Flag oddities|googlesheets|Prepare a payroll summary from these hours|List what I need before running payroll
training|Sage|Training Coach|Human Resources|Builds lessons for your team.|Lesson plans;Quizzes;Skill gaps|notion,googledocs|Create a one-week training plan for a new hire|Write a ten-question quiz about our product
assistant|Dash|Personal Assistant|Personal|Plans your day and drafts the boring messages.|Day plans;Reminders;Replies|gmail,googlecalendar|08:00 Plan my day from my priorities|Draft replies to these messages
travel|Atlas|Travel Planner|Personal|Builds trips with real trade-offs. Books nothing itself.|Itineraries;Budgets;Checklists|googlecalendar,googlemaps|Plan a five-day trip with a daily budget|Make a packing and documents checklist
study|Owlet|Study Tutor|Education|Explains clearly and checks you understood.|Explain;Practise;Revision plans|googledrive|Explain this topic simply and then test me|Make a two-week revision plan
teacher|Maple|Lesson Planner|Education|Prepares lessons, worksheets and feedback.|Lesson plans;Worksheets;Feedback|googledocs,googleclassroom|Plan a 45-minute lesson with an activity|Write feedback on this student work
admissions|Beacon|Admissions Assistant|Education|Answers applicants and tracks what is missing.|Reply drafts;Document lists;Follow-ups|gmail,googlesheets|Draft answers to common admission questions|Make an application checklist
career|Compass|Career Coach|Personal|Helps with CVs, letters and interviews.|CV review;Cover letters;Interview practice|googledocs,linkedin|Rewrite my CV summary for this job|Ask me five interview questions and grade my answers
fitness|Pulse|Wellness Planner|Personal|Plans meals and workouts. Not medical advice.|Meal plans;Workout plans;Habit tracking|googlecalendar,googlesheets|Make a simple weekly workout and meal plan|07:00 Give me today's plan in five lines
clinic-desk|Medi|Clinic Front Desk|Healthcare|Handles booking questions and reminders. No medical advice.|Appointment drafts;Reminders;FAQ|googlecalendar,gmail|Write appointment reminder and follow-up messages|Draft answers to common patient questions about bookings
clinic-ops|Vita|Practice Operations Coordinator|Healthcare|Organises rotas, stock and processes.|Rotas;Supply lists;Process notes|googlesheets,slack|Draft a weekly staff rota from these names|Make a supplies reorder checklist
listing|Harborview|Property Listing Writer|Real Estate|Writes honest listings that stand out.|Listings;Photo order;Viewing notes|googledocs|Write a property listing from these details|Write three short social posts for this property
leasing|Keyla|Leasing Assistant|Real Estate|Answers enquiries and prepares viewings.|Enquiry replies;Viewing schedule;Tenant checklists|gmail,googlecalendar|Reply to a rental enquiry and offer viewing times|Make a move-in checklist
chef|Saffron|Menu Planner|Hospitality|Plans menus and costs each plate.|Menus;Costing;Supplier lists|googlesheets|Plan a seasonal menu with food cost per plate|Make a supplier order list for the week
host|Lantern|Guest Relations Agent|Hospitality|Replies to guests and reviews with care.|Review replies;Guest messages;Upsell ideas|gmail,googlemybusiness|Reply to these reviews, good and bad|Write a welcome message for arriving guests
events|Confetti|Event Planner|Hospitality|Runs the checklist so the day goes well.|Timelines;Vendor lists;Invitations|googlecalendar,googlesheets|Plan an event for 50 people with a timeline and budget|Write the invitation and reminder
dispatch|Route|Logistics Coordinator|Logistics|Tracks orders, routes and delays.|Delivery plans;Delay notices;Carrier comparison|googlesheets,slack|Write customer messages for a delayed shipment|Compare these shipping options and recommend one
procurement|Crate|Procurement Specialist|Logistics|Compares suppliers before you buy.|Quote comparison;Requests for quote;Supplier notes|gmail,googlesheets|Write a request for quote to send three suppliers|Compare these supplier offers side by side
quality|Gauge|Quality Inspector|Manufacturing|Writes checks and finds patterns in defects.|Inspection lists;Defect analysis;Procedures|googlesheets|Write an inspection checklist for our product|Find patterns in this defect log
maintenance|Torque|Maintenance Planner|Manufacturing|Schedules upkeep before things break.|Service calendar;Work orders;Parts lists|googlecalendar,googlesheets|Build a maintenance calendar for our equipment|Turn these problems into work orders
grant|Bloom|Grant Writer|Nonprofit|Writes applications that match the funder.|Find fit;Draft applications;Budgets|googledocs|Draft a grant application from our mission and project|List what this funder will want to see
fundraising|Kindle|Fundraising Coordinator|Nonprofit|Plans campaigns and thanks donors.|Campaign plans;Donor messages;Reports|mailchimp,googlesheets|Plan a month-long fundraising campaign|Write thank-you messages for donors
creator|Nova-Lite|Creator Manager|Creative & Media|Helps a creator plan, pitch and post.|Calendars;Brand pitches;Replies|instagram,youtube,gmail|Write a pitch to a brand for a paid partnership|Plan two weeks of posts
marketplace-seller|Bazaar|Marketplace Seller Assistant|E-commerce|Writes listings for Amazon, Etsy and similar.|Listings;Keywords;Review replies|shopify,googlesheets|Write a product listing with title, bullets and keywords|Reply to these buyer questions
dropship|Parcel|Product Researcher|E-commerce|Checks whether a product is worth selling.|Demand checks;Supplier questions;Margin math|googlesheets|Evaluate this product idea with margin and risks|List questions to ask a supplier
`;

export interface Job { title: string; ask: string; daily?: string }
export function job(text: string): Job {
  const daily = /^(\d{2}:\d{2}) /.exec(text)?.[1];
  const ask = daily ? text.slice(6) : text;
  return { title: ask.length > 60 ? `${ask.slice(0, 59).replace(/\s+\S*$/, '')}…` : ask, ask, ...(daily ? { daily } : {}) };
}

export const MORE_ROLES = ROLES.trim().split('\n').map((line) => {
  const [id, name, title, department, summary, responsibilities, apps, first, second] = line.split('|') as [string, string, string, string, string, string, string, string, string];
  return { id, name, title, department, summary, responsibilities: responsibilities.split(';'), apps: apps.split(','), jobs: [job(first), job(second)] };
});

/** Jobs for the roles written out in catalog.ts. */
export const FIRST_JOBS: Record<string, string[]> = {
  'ceo-assistant': ['08:00 Give me today\'s priorities and follow-ups', 'Prepare a one-page briefing for my next meeting'],
  'ops-director': ['Turn this goal into a plan with owners and dates', 'Review what the team did and say what is next'],
  'marketing-director': ['Plan our product launch campaign', 'Set next month\'s marketing priorities'],
  seo: ['Find low-competition keywords for our business and write a brief', 'Audit these pages and list fixes'],
  writer: ['Write a blog post about our product', 'Turn this post into a newsletter'],
  social: ['Plan a week of social posts', '10:00 Draft today\'s post for review'],
  'sales-manager': ['Review the pipeline and say where to focus', 'Write a simple sales playbook'],
  sales: ['Draft an outreach email for this lead', 'Write follow-ups for quiet leads'],
  crm: ['Find duplicate or incomplete customer records', 'Summarise this account before a call'],
  code: ['Plan and build this feature', 'Write tests for this function'],
  qa: ['Investigate this bug and propose a fix', 'Review this work before we ship'],
  browser: ['Write the steps to test our signup journey', 'Turn this problem into a bug report'],
  reliability: ['Analyse this incident and propose recovery', '09:00 Summarise errors worth attention'],
  security: ['Review this setup for security risks', 'Write a security checklist for our app'],
  market: ['Compare three competitors', '09:00 Tell me anything new about our market'],
  researcher: ['Research this question and show sources', 'Summarise this document'],
  'project-manager': ['Make a project plan with milestones', '17:00 Report status and blockers'],
  intake: ['Sort these requests by urgency and draft replies', 'Write a form to collect what we need'],
  'finance-manager': ['Write this month\'s financial summary', 'List financial risks to watch'],
  finance: ['Analyse this spending and explain changes', 'Make a cash flow view from these figures'],
  invoice: ['Read this invoice and prepare the record', 'Draft reminders for overdue invoices'],
  trading: ['Research this market and list risks', 'Compare these scenarios'],
  'hr-manager': ['Write a hiring plan', 'Draft a fair feedback note'],
  recruiter: ['Write a job post', 'Compare these applications against the role'],
  onboarding: ['Make a day-one checklist for a new person', 'Write a welcome message'],
  'support-manager': ['Write how we handle complaints', 'Review these replies before sending'],
  support: ['Draft a reply to this customer', 'Turn these questions into an FAQ'],
  designer: ['Write a creative brief for our landing page', 'Suggest a colour and type direction'],
  'product-manager': ['Improve this product description', 'Plan which products to add next'],
  'store-ops': ['09:00 Summarise orders and stock that need attention', 'Write a returns process'],
  data: ['Find problems in this data', 'Propose how to clean these records'],
  analyst: ['Write a weekly performance report', 'Explain why these numbers changed'],
};
