/**
 * The builder's own skills, written for Xroga. Following the Agent Skills pattern (progressive disclosure), the
 * planning step sees only each name and description and picks the ones that fit; only those are then read.
 */
export interface BuilderSkill { name: string; description: string; body: string }

export const BUILDER_SKILLS: readonly BuilderSkill[] = [
  { name: 'interface-design', description: 'Anything a person looks at: a website, landing page, app screen or dashboard that should look finished and distinctive.',
    body: 'Make it look designed for this one subject, not like a template. First pick a direction: three to five colours that belong to the subject plus neutrals, a display face paired with a plain reading face from Google Fonts, and spacing in multiples of 4px. Open with a full-height first screen that says what this is and offers the main action, then give each following section its own layout; avoid plain text-beside-image blocks and rows of identical cards. Make it feel alive when the request is for a website or landing page: sections that reveal as they scroll into view (IntersectionObserver), a first screen that animates in, depth from layered gradients, shapes or gentle parallax, and a clear response on hover, press and focus. Animate only transform and opacity, and show everything at once under prefers-reduced-motion; content must be visible even if a script fails. Draw imagery with CSS or inline SVG unless the request or the attachments give real picture addresses; never invent one. Design for a 360px screen first, with navigation that works by touch, and keep text contrast at least 4.5:1. No filler text.' },
  { name: 'forms-and-input', description: 'Forms, sign-up, checkout, booking, search boxes or any typed input.',
    body: 'Label every field and use the matching input type and autocomplete. Check input when the person leaves a field and again on submit; say next to the field what is wrong and how to fix it. Keep what was typed after an error. Disable the submit button only while sending. Never say something was sent or booked unless it really was.' },
  { name: 'saved-data', description: 'Lists, notes, trackers, carts or settings that must still be there after reloading.',
    body: 'Keep one state object and render from it. Save it to localStorage under one versioned key, read it inside try/catch and fall back to an empty state if it is missing or damaged. Give every item a stable id. Provide edit, delete with undo, and an empty state that says what to do first.' },
  { name: 'calculations-and-money', description: 'Calculators, prices, totals, invoices, conversions, finance or measurements.',
    body: 'Do money arithmetic in whole minor units and round only for display. Format with Intl.NumberFormat. Handle empty, zero, negative and very large input without showing NaN or Infinity. Show the unit beside every number. Do not invent rates or prices: let the person enter them, with the field clearly labelled.' },
  { name: 'charts-and-reports', description: 'Charts, graphs, statistics, analytics views or data tables.',
    body: 'Pick the chart from the question: bars to compare, a line for change over time, a table for exact values. Label axes and units, start bar axes at zero, and give a text summary. Draw with inline SVG for a plain page, or the recharts package in React. Show an empty state when there is no data, and never invent figures.' },
  { name: 'games-and-animation', description: 'Games, simulations, interactive animation or canvas drawing.',
    body: 'Run one requestAnimationFrame loop and move things by elapsed time, not by frame. Keep game state apart from drawing. Support keyboard and touch. Provide start, pause, restart and a visible score or state. Resize the canvas for the device pixel ratio.' },
  { name: 'accounts-and-database', description: 'Sign-in, accounts, or data shared between people, using Supabase.',
    body: 'Create tables with a user_id referencing auth.users, enable row level security on every table, and write one policy per operation limited to (select auth.uid()) = user_id unless the data is meant to be public. Grant the table to the roles that use it as well as writing policies, index every column a policy filters on, give an UPDATE both USING and WITH CHECK, never decide permission from user_metadata (the person can edit it), and keep each storage file under a folder named for its owner. Use only the public key in the app. Show loading, signed-out, empty and error states.' },
  { name: 'public-apis', description: 'Showing live data from an outside web service.',
    body: 'Use only services that allow browser requests without a secret key. Show loading, error and retry states, set a timeout with AbortController, and say where the data comes from and when it was fetched. Never fall back to made-up values.' },
  { name: 'three-d', description: '3D scenes, product viewers, configurators or immersive pages.',
    body: 'Use the three package (with @react-three/fiber in React). Light the scene with one key and one ambient light, cap the pixel ratio at 2, handle resize, dispose of what is removed, and allow drag to rotate by mouse and touch. Show a plain fallback when WebGL is missing.' },
  { name: 'records-and-admin', description: 'Admin panels, internal tools, CRM, inventory, orders or any screen that manages many records.',
    body: 'Define each kind of record once, with its fields and their types, and build the table, form and filters from that definition. Give the table search, sorting by column, filters for choice and date fields, paging past 25 rows and a row count. Edit in a side panel or dialog with the same checks as creating. Confirm before deleting and offer undo. Offer CSV import with a preview of what will be added, and CSV export of what is filtered. On a phone, show each row as a labelled block.' },
  { name: 'server-and-api', description: 'A backend, REST or webhook API, or server-rendered app in any language or framework.',
    body: 'Separate routes, logic and data. Check every input on the server and answer each failure with the right status and a short safe message. Read secrets and settings from environment variables with an example file, never from the code. Include a health route, a way to run it, and sample data so it shows something at once. Say which parts need a real database or service to keep data.' },
  { name: 'command-line-and-automation', description: 'A script, command line tool, bot, scraper or scheduled job.',
    body: 'Take inputs as arguments with a --help that shows an example, run once end to end with sample values, print results a person can read, exit non-zero on failure, ask before deleting or sending anything, and list what to install.' },
  { name: 'security-review', description: 'The request asks to check or improve security, privacy or safety of an app or its code.',
    body: 'Look for what could expose or change other people’s data: secrets in code the browser gets, access checks done only in the browser, missing ownership checks on the server or in row level security, typed text run as markup, SQL, shell or HTML, and responses that return more than the screen needs. Fix what is found in the files. Report each finding in order of severity (critical, high, medium, low) with what could happen in plain words and where it is, then what each fix protects and what could not be checked from these files.' },
  { name: 'debugging', description: 'The request reports something broken, an error message, or behaviour that is wrong.',
    body: 'Find the cause before changing anything: follow the value that is wrong back to where it is made. Change the cause, not the symptom. Check the nearby cases that share it. Do not remove a feature or hide an error to make it pass.' },
];

export const skillCatalog = () => BUILDER_SKILLS.map((skill) => `- ${skill.name}: ${skill.description}`).join('\n');

export const skillGuidance = (names: readonly string[] = []) =>
  BUILDER_SKILLS.filter((skill) => names.includes(skill.name)).map((skill) => `## ${skill.name}\n${skill.body}`).join('\n\n');
