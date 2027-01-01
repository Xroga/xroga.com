import assert from 'node:assert/strict';
import { test } from 'node:test';
import { builderStepLimits, needsThought, builderStepMessages, builderStepSchema, lookInRepository, readBuilderStep } from './browserBuilderStep.js';
import { BUILDER_SKILLS, skillGuidance } from './builderSkills.js';

const attempt = '00000000-0000-4000-8000-000000000000';

test('a plan carries the fitting skills, or one question when the request cannot be built', () => {
  assert.deepEqual(readBuilderStep('plan', '{"steps":["a","b"],"skills":["interface-design"],"question":""}'), { plan: ['a', 'b'], skills: ['interface-design'] });
  assert.deepEqual(readBuilderStep('plan', '{"steps":[],"skills":[],"question":"What should it do?"}'), { plan: [], question: 'What should it do?' });
  assert.deepEqual(readBuilderStep('plan', '["a"]'), { plan: ['a'] });
});

test('a review is a list of unmet items', () => {
  assert.deepEqual(readBuilderStep('review', '[]'), { findings: [] });
  assert.deepEqual(readBuilderStep('review', 'Here:\n["Add the total."]'), { findings: ['Add the total.'] });
  assert.equal(readBuilderStep('review', 'looks fine'), undefined);
});

test('a request to see more is read only when no file was written', () => {
  const need = '```need\nweb: leaflet markers\nread: src/a.ts\nsearch: useCart\n```';
  assert.deepEqual(readBuilderStep('write', need), { need: { read: ['src/a.ts'], search: ['useCart'], web: ['leaflet markers'] } });
  assert.deepEqual(readBuilderStep('write', need + '\n```js path=a.js\n1\n```'), { files: { 'a.js': '1' } });
});

test('a reply with no code is passed on as a question', () => {
  assert.deepEqual(readBuilderStep('write', 'What should it do?'), { question: 'What should it do?' });
  assert.equal(readBuilderStep('write', '```js\nx\n```'), undefined);
});

test('files named without code fences are still read', () => {
  assert.deepEqual(readBuilderStep('write', 'html path=index.html\n<p>a</p>\njson path=package.json\n{}\n'), { files: { 'index.html': '<p>a</p>', 'package.json': '{}' } });
});

test('one whole page with no name is the home page', () => {
  assert.deepEqual(readBuilderStep('write', 'Here:\n```html\n<!doctype html><p>a</p>\n```'), { files: { 'index.html': '<!doctype html><p>a</p>' } });
});

test('a cut-off reply keeps only its complete files', () => {
  assert.deepEqual(readBuilderStep('write', '```js path=a.js\n1\n```\n```js path=b.js\nconst x ='), { files: { 'a.js': '1' } });
});

test('chosen skills, earlier requests and looked-up notes reach the model; unknown skills do not', () => {
  const name = Object.keys(BUILDER_SKILLS)[0]!;
  const step = builderStepSchema.parse({ step: 'write', attempt, request: 'add a total', plan: [], skills: [name, 'nope'], history: ['make a cart'], notes: 'docs here' });
  const asked = builderStepMessages(step)[1]!.content as string;
  assert.match(asked, /make a cart/);
  assert.match(asked, /docs here/);
  // After a look-up, more look-ups stay open for what is still missing.
  assert.match(asked, /If something you still need is not shown above[\s\S]*language is need/);
  const share = builderStepSchema.parse({ step: 'write', attempt, request: 'x', plan: [], notes: 'docs here', part: { files: ['a.js'], others: ['b.js'], agreement: 'x', first: false } });
  assert.doesNotMatch(builderStepMessages(share)[1]!.content as string, /language is need/);
  assert.equal(skillGuidance(['nope']), '');
  assert.equal(builderStepLimits(builderStepSchema.parse({ step: 'review', attempt, request: 'x', files: {} })).reasoningMode, 'none');
});

test('a repository lookup returns named and matching files, never secret files', () => {
  const snapshot = [{ path: 'a.ts', content: 'useCart()' }, { path: '.env', content: 'KEY=useCart' }, { path: 'b.ts', content: 'b' }];
  assert.deepEqual(Object.keys(lookInRepository(snapshot, ['b.ts', '.env'], ['usecart'])), ['b.ts', 'a.ts']);
});

test('attached pictures and text reach the model, and only data is accepted as a file', () => {
  const step = builderStepSchema.parse({ step: 'write', attempt, request: 'make this', plan: [], material: 'Earlier: tea 2' });
  const content = builderStepMessages(step, { text: 'FILE menu.txt', images: ['data:image/png;base64,AA=='] })[1]!.content as Array<{ type: string; text?: string }>;
  assert.equal(content[1]!.type, 'image_url');
  assert.match(content[0]!.text!, /tea 2[\s\S]*menu\.txt/);
  assert.equal(builderStepSchema.safeParse({ step: 'plan', attempt, request: 'x', attachments: [{ url: 'https://x.test/a' }] }).success, false);
});

test('a review is given the picture of the page, and only a real small JPEG is accepted', () => {
  const base = { step: 'review', attempt: '00000000-0000-4000-8000-000000000000', request: 'a page', files: { 'index.html': '<p>x</p>' } };
  const good = 'data:image/jpeg;base64,/9j/4AAQ';
  const step = builderStepSchema.parse({ ...base, picture: good });
  const messages = builderStepMessages(step, { screenshot: good });
  assert.match(messages[0]!.content as string, /art director/);
  assert.match(JSON.stringify(messages[1]!.content), /image_url/);
  assert.equal(builderStepSchema.safeParse({ ...base, picture: 'data:text/html;base64,AAAA' }).success, false);
  assert.equal(builderStepSchema.safeParse({ ...base, picture: 'https://example.test/a.jpg' }).success, false);
});

test('what the model writes before its files is the report the person reads', () => {
  const reply = 'You now have a page.\n\n### What it does\n- Shows a headline\n\n```html path=index.html\n<h1>Hi</h1>\n```';
  const read = readBuilderStep('write', reply) as { report?: string; files: Record<string, string> };
  assert.equal(read.report, 'You now have a page.\n\n### What it does\n- Shows a headline');
  assert.deepEqual(read.files, { 'index.html': '<h1>Hi</h1>' });
  const bare = readBuilderStep('write', '### index.html\n```html\n<h1>Hi</h1>\n```') as { report?: string };
  assert.equal(bare.report, undefined);
});

test('a long brief and a long plan are taken whole, not refused', () => {
  const request = 'build this. '.repeat(4_000).trim();
  assert.equal(builderStepSchema.parse({ step: 'plan', attempt: '11111111-1111-4111-8111-111111111111', request }).request, request);
  const read = readBuilderStep('plan', JSON.stringify({ steps: Array.from({ length: 34 }, (_, i) => `step ${i}`) }));
  assert.equal(read && 'plan' in read ? read.plan.length : 0, 34);
});

test('a reply with no file names keeps the page with its stylesheet, script and checks, or nothing', () => {
  const page = '```html\n<!DOCTYPE html>\n<link rel="stylesheet" href="app.css"><script src="./app.js"></script>\n```\n';
  const rest = '```css\nbody{}\n```\n```javascript\nstart();\n```\n```js\ncheck("works", async () => {});\n```';
  const read = readBuilderStep('write', page + rest) as { files: Record<string, string> };
  assert.deepEqual(Object.keys(read.files), ['index.html', 'app.css', 'app.js', 'xroga.test.js']);
  assert.equal(readBuilderStep('write', page + rest + '\n```json\n{"name":"x"}\n```'), undefined);
  assert.equal(readBuilderStep('write', page), undefined);
});

test('the plan keeps parts only when no file is in two of them', () => {
  const plan = (parts: unknown) => readBuilderStep('plan', JSON.stringify({ steps: ['Build'], parts, agreement: 'ids' })) as { parts?: string[][] };
  assert.deepEqual(plan([{ files: ['a.js'] }, { files: ['b.js'] }]).parts, [['a.js'], ['b.js']]);
  assert.equal(plan([{ files: ['a.js'] }, { files: ['a.js'] }]).parts, undefined);
  assert.equal(plan([]).parts, undefined);
});

test('a file named on the line above its block is kept', () => {
  const read = readBuilderStep('write', 'path=src/pages/Dashboard.tsx\n```tsx\nexport default 1;\n```\n\npath=src/pages/Orders.tsx\n```tsx\nexport default 2;\n```') as { files: Record<string, string> };
  assert.deepEqual(read.files, { 'src/pages/Dashboard.tsx': 'export default 1;', 'src/pages/Orders.tsx': 'export default 2;' });
});

test('a plan with its steps as one text and the agreement inside each share is read', () => {
  const read = readBuilderStep('plan', JSON.stringify({ steps: 'Build the shell. Add the pages.', parts: [{ files: ['a.ts'], agreement: 'a exports x' }, { files: ['b.ts'], agreement: 'b uses x' }] }));
  assert.deepEqual(read, { plan: ['Build the shell.', 'Add the pages.'], parts: [['a.ts'], ['b.ts']], agreement: 'a exports x\nb uses x' });
});

test('a plan with shares and no steps is read, one step for each share', () => {
  const read = readBuilderStep('plan', JSON.stringify({ steps: [], parts: [{ files: ['a.ts'] }, { files: ['b.ts', 'c.ts'] }], agreement: 'a exports x' })) as { plan: string[] };
  assert.deepEqual(read.plan, ['Write a.ts', 'Write b.ts, c.ts']);
});

test('a build can ask to read the person’s own connected app', () => {
  assert.deepEqual(readBuilderStep('write', '```need\napp: list my products from Google Sheets\n```'), { need: { read: [], search: [], web: [], app: ['list my products from Google Sheets'] } });
});

test('every new build gets the design and motion skills; a change to one does not', () => {
  const base = { step: 'write' as const, request: 'make me a todo list app', plan: ['Write the code'], effort: 'none' as const };
  const text = (step: object) => String(builderStepMessages(step as never).at(-1)!.content);
  assert.match(text(base), /## interface-design[\s\S]*## animated-sites/);
  assert.doesNotMatch(text({ ...base, files: { 'index.html': '<p></p>' } }), /## animated-sites/);
});

test('the first write of a new build asks for the page alone, and a whole project keeps its checks and report', () => {
  const base = { step: 'write', attempt: '3f2b8c1e-9d4a-4e6b-8a1c-5d7e9f0a1b2c', request: 'Build a timer', plan: ['Write the code'] };
  const shell = builderStepSchema.parse({ ...base, shell: true });
  const text = String(builderStepMessages(shell)[1]!.content);
  assert.match(text, /Write the page the person opens first, as index\.html/);
  assert.match(text, /other writers produce every linked file at the same time/);
  // The checks and the report are asked for only when the build is written whole.
  assert.ok(text.indexOf('write every file of it instead') < text.indexOf('xroga.test.js'));
  const ordinary = String(builderStepMessages(builderStepSchema.parse(base))[1]!.content);
  assert.doesNotMatch(ordinary, /Write the page the person opens first/);
  // The page-first write is not also told to write every file the page points to.
  assert.doesNotMatch(text, /Write every file a page points to/);
  assert.match(ordinary, /Write every file a page points to/);
  assert.equal(builderStepSchema.safeParse({ ...base, shell: 'yes' }).success, false);
});

test('a repair is given the web services the page could not reach, never an inner address', async () => {
  const { failedServices } = await import('../routes/browserBuilder.js');
  assert.deepEqual(failedServices([
    'The preview raised this while it was being used: A request this page makes failed: https://restcountries.com/v3.1/name/japan (Failed to fetch). The service may have moved.',
    'The preview raised this while it was being used: The service answered a request this page makes with a failure: https://restcountries.com/v3.1/all said: deprecated. If it says',
    'A request this page makes failed: http://localhost:8080/x (Failed to fetch).',
    'A button does nothing',
  ]), ['restcountries.com']);
});

test('a write reply carries its own plan, and the plan is not repeated in the answer', () => {
  const text = 'PLAN:\n- Bill field and tip slider\n- Total that follows both\n\nHere is your calculator.\n\n## index.html\n```html\n<p>hi</p>\n```\n';
  const read = readBuilderStep('write', text);
  assert.ok(read && 'files' in read);
  assert.deepEqual(read.buildPlan, ['Bill field and tip slider', 'Total that follows both']);
  assert.equal(read.report, 'Here is your calculator.');
  assert.deepEqual(Object.keys(read.files), ['index.html']);
});

test('a write with no planned skills sees every skill and may read any of them, whatever its words', () => {
  const step = builderStepSchema.parse({ step: 'write', attempt, request: 'make it', plan: [] });
  const asked = builderStepMessages(step)[1]!.content as string;
  for (const skill of BUILDER_SKILLS) assert.ok(asked.includes(`- ${skill.name}: `), skill.name);
  assert.match(asked, /"skill: <name>"/);
  assert.deepEqual(readBuilderStep('write', '```need\nskill: online-store\nskill: three-d\n```'), { need: { read: [], search: [], web: [], skill: ['online-store', 'three-d'] } });
  const planned = builderStepSchema.parse({ step: 'write', attempt, request: 'make it', plan: [], skills: [BUILDER_SKILLS[0]!.name] });
  assert.match(builderStepMessages(planned)[1]!.content as string, /"skill: <name>"/, 'a plan that names skills leaves the others open');
});

test('a change may answer that the request is for another project, and only a writing step may', () => {
  const block = (body: string) => '```project\n' + body + '\n```';
  assert.deepEqual(readBuilderStep('write', block('new')), { project: 'new' });
  assert.deepEqual(readBuilderStep('write', block('2')), { project: 2 });
  assert.deepEqual(readBuilderStep('write', 'It is the game.\n' + block('use 1')), { project: 1, use: true });
  assert.deepEqual(readBuilderStep('write', block('new') + '\n```js path=a.js\n1\n```'), { files: { 'a.js': '1' } }, 'files that were written are kept');
  assert.equal(readBuilderStep('repair', block('new')), undefined);
});

test('the builder can ask what the connected database holds', () => {
  assert.deepEqual(readBuilderStep('write', '```need\ndatabase: tables\n```'), { need: { read: [], search: [], web: [], database: ['tables'] } });
});

test('which project is asked only for a change that may be about another one', () => {
  const ask = (more: object) => builderStepMessages(builderStepSchema.parse({ step: 'write', attempt, request: 'x', plan: [], ...more }))[1]!.content as string;
  assert.match(ask({ files: { 'a.html': '1' }, projects: ['A game (files: game.js)'] }), /1\. A game \(files: game\.js\)/);
  assert.match(ask({ files: { 'a.html': '1' }, projects: [] }), /language is project/);
  for (const more of [{ files: { 'a.html': '1' } }, { projects: [] }, { files: { 'a.html': '1' }, projects: [], repository: true }]) assert.doesNotMatch(ask(more), /language is project/);
});

test('a plan is always made with thinking, for something new and for a large change', () => {
  const limits = (step: object) => builderStepLimits(builderStepSchema.parse({ attempt, ...step })).reasoningMode;
  assert.equal(limits({ step: 'plan', request: 'make me a shop' }), 'high');
  assert.equal(limits({ step: 'plan', request: 'use maximum thinking, make me a shop' }), 'max');
  assert.equal(limits({ step: 'plan', request: 'split this into modules', files: { 'a.js': '1' }, outline: 'b.js' }), 'high');
  assert.equal(limits({ step: 'write', request: 'make the title blue', plan: [], files: { 'a.js': '1' } }), 'none');
});

test('a large change to a project is planned from its files, and only a writer that may ask is told so', () => {
  const plan = builderStepMessages(builderStepSchema.parse({ step: 'plan', attempt, request: 'rebuild the login', files: { 'login.ts': 'export const login = 1' }, outline: 'server/session.ts', notes: 'looked up' }))[1]!.content as string;
  for (const part of [/already exists/, /export const login = 1/, /server\/session\.ts/, /looked up/]) assert.match(plan, part);
  const write = (more: object) => builderStepMessages(builderStepSchema.parse({ step: 'write', attempt, request: 'x', plan: [], files: { 'a.js': '1' }, ...more }))[1]!.content as string;
  assert.match(write({ mayPlan: true }), /language is plan/);
  assert.doesNotMatch(write({}), /language is plan/);
  assert.deepEqual(readBuilderStep('write', '```plan\nfirst\n```', { 'a.js': '1' }), { planFirst: true });
});

test('no count limits the skills, the shares or the files of a share', () => {
  const names = BUILDER_SKILLS.slice(0, 30).map((skill) => skill.name), parts = Array.from({ length: 14 }, (_, at) => ({ files: Array.from({ length: at ? 1 : 60 }, (_x, n) => `s${at}/f${n}.js`) }));
  const read = readBuilderStep('plan', JSON.stringify({ steps: ['One'], skills: names, parts, agreement: 'names' })) as { skills?: string[]; parts?: string[][] };
  assert.deepEqual(read.skills, names);
  assert.equal(read.parts?.length, 14);
  // Naming skills in the plan leaves the published ones open to the writer.
  assert.match(builderStepMessages(builderStepSchema.parse({ step: 'write', attempt, request: 'x', plan: [], skills: names }))[1]!.content as string, /"skill: <name>"/);
});

test('the writer who reports beside others is asked to describe the whole build, and the others only write', () => {
  const asked = (first: boolean) => JSON.stringify(builderStepMessages(builderStepSchema.parse({ step: 'write', attempt: '11111111-1111-4111-8111-111111111111', request: 'a to-do board', plan: [], files: { 'index.html': '<main></main>' }, written: ['index.html'], part: { files: ['a.js'], others: ['b.js'], agreement: 'x', first } })));
  assert.match(asked(true), /describe the whole finished result/);
  assert.doesNotMatch(asked(true), /say in plain words what you changed/);
  assert.doesNotMatch(asked(false), /describe the whole finished result/);
});

test('a later pass of work already begun is asked to describe the whole result', () => {
  const asked = JSON.stringify(builderStepMessages(builderStepSchema.parse({ step: 'write', attempt: '11111111-1111-4111-8111-111111111111', request: 'a tea shop page', plan: [], files: { 'styles.css': 'a{}' }, written: ['styles.css'] })));
  assert.match(asked, /describe the whole result they now have/);
  assert.doesNotMatch(asked, /say in plain words what you changed/);
});

test('writers sharing one new build think at high even when its plan judged it max, unless the person asked for max', () => {
  // A website is written at once (owner 2026-12-31: builds were far too slow), so sharing is shown with a game.
  assert.equal(builderStepLimits(builderStepSchema.parse({ step: 'write', attempt: '11111111-1111-4111-8111-111111111111', request: 'a luxury car showroom website', plan: [], effort: 'high' })).reasoningMode, 'none');
  const write = (request: string, part?: object) => builderStepLimits(builderStepSchema.parse({ step: 'write', attempt: '11111111-1111-4111-8111-111111111111', request, plan: [], effort: 'max', ...(part ? { part } : {}) })).reasoningMode;
  const part = { files: ['index.html'], others: ['styles.css'], agreement: 'one page', first: true };
  assert.equal(write('a multiplayer chess game', part), 'high');
  assert.equal(write('a multiplayer chess game', undefined), 'max');
  assert.equal(write('a multiplayer chess game, use max effort', part), 'max');
});

test('a plan with no files is asked again, not put to the person', () => {
  assert.equal(readBuilderStep('write', 'PLAN:\n- Build the hero\n\nI built the page from the video, a'), undefined);
});

test('a website’s look is thought about: the files beside the page, a video to rebuild, and what was seen on screen', () => {
  const attempt = '11111111-1111-4111-8111-111111111111';
  const effort = (step: object) => builderStepLimits(builderStepSchema.parse({ attempt, request: 'a luxury car showroom website', ...step })).reasoningMode;
  const share = (first: boolean) => ({ files: ['styles.css'], others: ['index.html'], agreement: 'one page', first });
  assert.equal(effort({ step: 'write', plan: [] }), 'none');
  assert.equal(effort({ step: 'write', plan: [], part: share(true) }), 'none');
  assert.equal(effort({ step: 'write', plan: [], part: share(false) }), 'high');
  assert.equal(effort({ step: 'write', plan: [], attachments: [{ url: 'data:text/plain;base64,eA==', name: 'xroga-video-index.txt' }] }), 'high');
  assert.equal(effort({ step: 'repair', files: {}, failures: ['How it looks on screen: the hero is blank'], effort: 'none' }), 'high');
  assert.equal(effort({ step: 'repair', files: {}, failures: ['boom'], effort: 'none' }), 'none');
});

test('a website is planned and written with real photographs or 3D, never drawn product pictures', () => {
  const attempt = '11111111-1111-4111-8111-111111111111';
  const text = (step: object) => builderStepMessages(builderStepSchema.parse({ attempt, ...step }))[1]!.content as string;
  assert.match(text({ step: 'plan', request: 'Make a website for my sneaker brand' }), /real photographs/);
  assert.match(text({ step: 'write', request: 'Make a website for my sneaker brand', plan: [] }), /they look real/);
  assert.doesNotMatch(text({ step: 'plan', request: 'Make a chess game' }), /they look real/);
});

test('a change to a website keeps its standard and may hunt for what is missing', () => {
  const said = (extra: Record<string, unknown>) => builderStepMessages({ step: 'write', request: 'make the motion better', plan: [], history: [], failures: [], ...extra } as never)[1]!.content as string;
  const change = said({ files: { 'index.html': '<h1>Shop</h1>' }, history: ['a website for my shoe shop'] });
  assert.match(change, /never weaker/);
  assert.match(change, /real-world-motion/);
  assert.doesNotMatch(said({ files: { 'index.html': '<h1>Sum</h1>' }, history: ['a tip calculator'] }), /never weaker/);
  assert.match(said({ request: 'a website for my shoe shop' }), /hunt for it/);
});

test('a detailed or unhappy request is thought about before it is written, a short one is not', () => {
  assert.equal(needsThought('a luxury car showroom website', false), false);
  assert.equal(needsThought('x'.repeat(700), false), true);
  assert.equal(needsThought('a shop\n- cart\n- search\n- login\n- dark mode\n- map', false), true);
  assert.equal(needsThought('change the title to Hello', true), false);
  assert.equal(needsThought('the car still looks fake', true), true);
  assert.equal(needsThought('ये अभी भी घटिया है', true), true);
});
